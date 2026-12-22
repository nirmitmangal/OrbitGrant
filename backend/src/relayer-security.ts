import crypto from "node:crypto";
import type { BackendConfig, OperationFeeCategory } from "./config.js";
import type { PreparedFeeDiagnostics } from "./logger.js";
import { sdk17, sdk17Pkg } from "./stellar-sdk-v17.js";

export const ALLOWED_ADMIN_FUNCTIONS = new Set([
  "add_context_rule",
  "remove_context_rule",
  "update_context_rule_valid_until",
  "add_signer",
  "remove_signer",
]);

export type RelayerOpKind = "create_wallet" | "admin_op";

export interface ValidatedRelayerRequest {
  kind: RelayerOpKind;
  feeCategory: Exclude<OperationFeeCategory, "X402_PAYMENT">;
  functionName: string;
  walletAddress: string;
  operationDigest: string;
  authNonceKey?: string;
  expirationLedger: number;
}

export interface XdrDiagnostics {
  decoderSdk: string;
  field: "func" | `auth[${number}]`;
  inputLength: number;
  errorCategory: string;
}

export class RelayerValidationError extends Error {
  readonly code: string;
  readonly statusCode: number;
  readonly diagnostics?: XdrDiagnostics;
  constructor(
    message: string,
    code: string,
    statusCode = 400,
    diagnostics?: XdrDiagnostics
  ) {
    super(message);
    this.name = "RelayerValidationError";
    this.code = code;
    this.statusCode = statusCode;
    this.diagnostics = diagnostics;
  }
}

export function parseRelayerXdr(
  funcB64: string,
  authB64List: string[]
): { hostFunction: unknown; authEntries: unknown[]; decoderSdk: string } {
  const decoderSdk = `${sdk17Pkg.name}@${sdk17Pkg.version}`;
  let hostFunction: unknown;
  try {
    hostFunction = sdk17.xdr.HostFunction.fromXDR(funcB64, "base64");
  } catch (err) {
    const errorCategory =
      err instanceof Error && err.name ? err.name : "XdrParseError";
    throw new RelayerValidationError(
      "Malformed Soroban XDR in relayer payload (func)",
      "INVALID_XDR",
      400,
      {
        decoderSdk,
        field: "func",
        inputLength: funcB64.length,
        errorCategory,
      }
    );
  }

  const authEntries: unknown[] = [];
  for (let i = 0; i < authB64List.length; i++) {
    const b64 = authB64List[i];
    try {
      authEntries.push(sdk17.xdr.SorobanAuthorizationEntry.fromXDR(b64, "base64"));
    } catch (err) {
      const errorCategory =
        err instanceof Error && err.name ? err.name : "XdrParseError";
      throw new RelayerValidationError(
        `Malformed Soroban XDR in relayer payload (auth[${i}])`,
        "INVALID_XDR",
        400,
        {
          decoderSdk,
          field: `auth[${i}]`,
          inputLength: b64.length,
          errorCategory,
        }
      );
    }
  }

  return { hostFunction, authEntries, decoderSdk };
}

export function computeOperationDigest(
  networkPassphrase: string,
  funcB64: string,
  authB64List: string[]
): string {
  return crypto
    .createHash("sha256")
    .update(networkPassphrase)
    .update("|")
    .update(funcB64)
    .update("|")
    .update(authB64List.join(","))
    .digest("hex");
}

function xdrType(unionObj: unknown): string {
  const obj = unionObj as {
    type?: string | { name?: string };
    switch?: () => { name: string };
  };
  if (typeof obj?.type === "string") return obj.type;
  if (obj?.type && typeof obj.type === "object" && typeof obj.type.name === "string") {
    return obj.type.name;
  }
  if (typeof obj?.switch === "function") return obj.switch().name;
  return "";
}

function xdrProp<T = unknown>(obj: unknown, key: string): T {
  const rec = obj as Record<string, unknown> | null | undefined;
  const val = rec?.[key];
  if (typeof val === "function") {
    return (val as () => T).call(obj);
  }
  return val as T;
}

function getAddressCreds(entry: unknown): unknown {
  const creds = xdrProp(entry, "credentials");
  const typeName = xdrType(creds);
  if (typeName === "sorobanCredentialsAddress") {
    return xdrProp(creds, "address");
  }
  if (typeName === "sorobanCredentialsAddressV2") {
    return xdrProp(creds, "addressV2");
  }
  return null;
}

export function validateRelayerOperation(
  funcB64: string,
  authB64List: string[],
  config: BackendConfig,
  currentLedger: number
): ValidatedRelayerRequest {
  const { hostFunction, authEntries } = parseRelayerXdr(funcB64, authB64List);

  if (authEntries.length === 0) {
    throw new RelayerValidationError(
      "At least one SorobanAuthorizationEntry is required",
      "MISSING_AUTH",
      401
    );
  }

  const funcType = xdrType(hostFunction);
  const operationDigest = computeOperationDigest(
    config.networkPassphrase,
    funcB64,
    authB64List
  );

  if (
    funcType === "hostFunctionTypeCreateContract" ||
    funcType === "hostFunctionTypeCreateContractV2"
  ) {
    const createArgs =
      funcType === "hostFunctionTypeCreateContract"
        ? xdrProp(hostFunction, "createContract")
        : xdrProp(hostFunction, "createContractV2");
    const executable = xdrProp(createArgs, "executable");
    if (xdrType(executable) !== "contractExecutableWasm") {
      throw new RelayerValidationError(
        "CreateContract must use contractExecutableWasm",
        "UNAPPROVED_CONTRACT_EXEC",
        403
      );
    }
    const rawWasm =
      xdrProp<{ value?: Uint8Array; bytes?: Uint8Array } | Uint8Array>(
        executable,
        "wasmHash"
      ) ??
      xdrProp<{ value?: Uint8Array; bytes?: Uint8Array } | Uint8Array>(
        executable,
        "wasm"
      );
    const wasmBytes =
      rawWasm instanceof Uint8Array
        ? rawWasm
        : (rawWasm?.value ?? rawWasm?.bytes);
    const wasmHex = wasmBytes
      ? Buffer.from(wasmBytes).toString("hex").toLowerCase()
      : "";
    if (wasmHex !== config.accountWasmHash.toLowerCase()) {
      throw new RelayerValidationError(
        "Unapproved Smart Account WASM hash",
        "UNAPPROVED_WASM_HASH",
        403
      );
    }

    const firstCreds = getAddressCreds(authEntries[0]);
    if (!firstCreds) {
      throw new RelayerValidationError(
        "Unsupported credential type for deployment",
        "UNSUPPORTED_CREDENTIALS",
        400
      );
    }
    const exp = Number(xdrProp<number>(firstCreds, "signatureExpirationLedger"));
    if (exp <= currentLedger) {
      throw new RelayerValidationError(
        "Deployment authorization has expired",
        "EXPIRED_AUTH",
        401
      );
    }
    const scAddr = xdrProp<import("@stellar/stellar-sdk").xdr.ScAddress>(firstCreds, "address");
    const deployerAddr = sdk17.Address.fromScAddress(scAddr).toString();
    const nonce = String(xdrProp(firstCreds, "nonce"));

    return {
      kind: "create_wallet",
      feeCategory: "CREATE_WALLET",
      functionName: "create_contract",
      walletAddress: deployerAddr,
      operationDigest,
      authNonceKey: `deploy:${deployerAddr}:${nonce}`,
      expirationLedger: exp,
    };
  }

  if (funcType !== "hostFunctionTypeInvokeContract") {
    throw new RelayerValidationError(
      `Unapproved HostFunction type: ${funcType}`,
      "UNAPPROVED_HOST_FUNCTION",
      403
    );
  }

  const invokeArgs = xdrProp(hostFunction, "invokeContract");
  const targetScAddr = xdrProp<import("@stellar/stellar-sdk").xdr.ScAddress>(
    invokeArgs,
    "contractAddress"
  );
  const targetContract = sdk17.Address.fromScAddress(targetScAddr).toString();
  const rawFnName = xdrProp<{ bytes?: Uint8Array } | string>(invokeArgs, "functionName");
  const functionName =
    typeof rawFnName === "string"
      ? rawFnName
      : rawFnName?.bytes
        ? Buffer.from(rawFnName.bytes).toString("utf8")
        : String(rawFnName);

  if (!targetContract.startsWith("C")) {
    throw new RelayerValidationError(
      "Target contract must be a C-address Smart Account",
      "INVALID_TARGET_CONTRACT",
      403
    );
  }

  if (
    targetContract === config.usdcContractId ||
    targetContract === config.spendingLimitPolicyAddress ||
    targetContract === config.ed25519VerifierAddress ||
    targetContract === config.webauthnVerifierAddress
  ) {
    throw new RelayerValidationError(
      "Direct invocation of shared token/policy/verifier contracts is forbidden",
      "FORBIDDEN_TARGET_CONTRACT",
      403
    );
  }

  if (!ALLOWED_ADMIN_FUNCTIONS.has(functionName)) {
    throw new RelayerValidationError(
      `Operation '${functionName}' is not in the relayer allowlist`,
      "UNAPPROVED_OPERATION",
      403
    );
  }

  // Verify embedded owner authorization entry for targetContract
  let matchedCreds: unknown = null;
  for (const entry of authEntries) {
    const creds = getAddressCreds(entry);
    if (!creds) continue;
    const credsScAddr = xdrProp<import("@stellar/stellar-sdk").xdr.ScAddress>(creds, "address");
    const authAddr = sdk17.Address.fromScAddress(credsScAddr).toString();
    if (authAddr !== targetContract) continue;

    const rootInv = xdrProp(entry, "rootInvocation");
    const rootFn = xdrProp(rootInv, "function");
    if (xdrType(rootFn) !== "sorobanAuthorizedFunctionTypeContractFn") {
      continue;
    }
    const contractFn = xdrProp(rootFn, "contractFn");
    const rootScAddr = xdrProp<import("@stellar/stellar-sdk").xdr.ScAddress>(
      contractFn,
      "contractAddress"
    );
    const rootContract = sdk17.Address.fromScAddress(rootScAddr).toString();
    const rawRootFn = xdrProp<{ bytes?: Uint8Array } | string>(contractFn, "functionName");
    const rootFnName =
      typeof rawRootFn === "string"
        ? rawRootFn
        : rawRootFn?.bytes
          ? Buffer.from(rawRootFn.bytes).toString("utf8")
          : String(rawRootFn);
    if (rootContract === targetContract && rootFnName === functionName) {
      matchedCreds = creds;
      break;
    }
  }

  if (!matchedCreds) {
    throw new RelayerValidationError(
      "Missing matching Smart Account authorization entry",
      "MISSING_OWNER_AUTH",
      401
    );
  }

  const sig = xdrProp(matchedCreds, "signature");
  if (!sig || xdrType(sig) === "scvVoid") {
    throw new RelayerValidationError(
      "Unsigned authorization entry rejected",
      "MISSING_OWNER_SIGNATURE",
      401
    );
  }

  const exp = Number(xdrProp<number>(matchedCreds, "signatureExpirationLedger"));
  if (exp <= currentLedger) {
    throw new RelayerValidationError(
      "Authorization signature has expired",
      "EXPIRED_AUTH",
      401
    );
  }
  if (exp > currentLedger + 1200) {
    throw new RelayerValidationError(
      "Authorization expiration exceeds maximum allowed window",
      "EXPIRATION_TOO_FAR",
      400
    );
  }

  const nonce = String(xdrProp(matchedCreds, "nonce"));

  return {
    kind: "admin_op",
    feeCategory:
      functionName === "add_context_rule"
        ? "ADD_CONTEXT_RULE"
        : "OWNER_ADMIN_OPERATION",
    functionName,
    walletAddress: targetContract,
    operationDigest,
    authNonceKey: `${targetContract}:${nonce}`,
    expirationLedger: exp,
  };
}

export interface IdempotencyRecord {
  status: "pending" | "confirmed" | "failed";
  hash?: string;
  error?: string;
  createdAt: number;
}

export function extractPreparedFeeDiagnostics(
  preparedTx: unknown,
  feeCeilingStroops: number
): PreparedFeeDiagnostics {
  const txObj = preparedTx as {
    fee?: string | number;
    toXDR?: () => string;
    toEnvelope?: () => unknown;
  };
  const totalFeeStroops = Number(txObj?.fee ?? 0);

  let envelopeBytes: number | null = null;
  let resourceFeeStroops: number | null = null;
  let inclusionFeeStroops: number | null = null;
  let cpuInstructions: number | null = null;
  let readBytes: number | null = null;
  let writeBytes: number | null = null;
  let readOnlyEntries: number | null = null;
  let readWriteEntries: number | null = null;

  try {
    if (typeof txObj?.toXDR === "function") {
      envelopeBytes = Buffer.from(txObj.toXDR(), "base64").length;
    }
    const env =
      typeof txObj?.toEnvelope === "function" ? txObj.toEnvelope() : null;
    const v1 = xdrProp(env, "v1");
    const tx = xdrProp(v1, "tx");
    const ext = xdrProp(tx, "ext");
    const sorobanData = xdrProp(ext, "sorobanData");
    if (sorobanData) {
      const rawResFee = xdrProp(sorobanData, "resourceFee");
      if (rawResFee !== undefined && rawResFee !== null) {
        resourceFeeStroops = Number(String(rawResFee));
        inclusionFeeStroops = totalFeeStroops - resourceFeeStroops;
      }
      const resources = xdrProp(sorobanData, "resources");
      if (resources) {
        const insns = xdrProp<number>(resources, "instructions");
        const rb =
          xdrProp<number>(resources, "diskReadBytes") ??
          xdrProp<number>(resources, "readBytes");
        const wb = xdrProp<number>(resources, "writeBytes");
        const footprint = xdrProp(resources, "footprint");
        const ro = xdrProp<unknown[]>(footprint, "readOnly");
        const rw = xdrProp<unknown[]>(footprint, "readWrite");
        cpuInstructions = insns !== undefined ? Number(insns) : null;
        readBytes = rb !== undefined ? Number(rb) : null;
        writeBytes = wb !== undefined ? Number(wb) : null;
        readOnlyEntries = Array.isArray(ro) ? ro.length : null;
        readWriteEntries = Array.isArray(rw) ? rw.length : null;
      }
    }
  } catch {
    // Keep partial diagnostics safely if envelope shape differs
  }

  return {
    totalFeeStroops,
    resourceFeeStroops,
    inclusionFeeStroops,
    feeCeilingStroops,
    cpuInstructions,
    readBytes,
    writeBytes,
    readOnlyEntries,
    readWriteEntries,
    envelopeBytes,
  };
}

export function assertFeeWithinPolicy(
  txFee: number,
  feeCategory: OperationFeeCategory,
  config: BackendConfig
): number {
  const opFeeCeiling = config.operationFeeCeilings[feeCategory];
  if (txFee > opFeeCeiling) {
    throw new RelayerValidationError(
      `Transaction fee ${txFee} exceeds ${feeCategory} ceiling ${opFeeCeiling}`,
      "FEE_LIMIT_EXCEEDED",
      400
    );
  }
  return opFeeCeiling;
}

export class RelayerIdempotencyStore {
  private readonly records = new Map<string, IdempotencyRecord>();
  private readonly seenNonces = new Map<string, string>();
  private readonly maxEntries: number;

  constructor(maxEntries = 1000) {
    this.maxEntries = maxEntries;
  }

  begin(
    digest: string,
    nonceKey?: string
  ):
    | { action: "proceed" }
    | { action: "return_confirmed"; hash: string }
    | { action: "reject_in_flight" }
    | { action: "reject_replay" } {
    const existing = this.records.get(digest);
    if (existing) {
      if (existing.status === "confirmed" && existing.hash) {
        return { action: "return_confirmed", hash: existing.hash };
      }
      if (existing.status === "pending") {
        return { action: "reject_in_flight" };
      }
    }

    if (nonceKey) {
      const priorDigest = this.seenNonces.get(nonceKey);
      if (priorDigest && priorDigest !== digest) {
        return { action: "reject_replay" };
      }
      this.seenNonces.set(nonceKey, digest);
    }

    if (this.records.size >= this.maxEntries) {
      const oldestKey = this.records.keys().next().value;
      if (oldestKey) this.records.delete(oldestKey);
    }

    this.records.set(digest, { status: "pending", createdAt: Date.now() });
    return { action: "proceed" };
  }

  markConfirmed(digest: string, hash: string): void {
    this.records.set(digest, {
      status: "confirmed",
      hash,
      createdAt: Date.now(),
    });
  }

  markFailed(digest: string, error: string, nonceKey?: string): void {
    this.records.set(digest, {
      status: "failed",
      error,
      createdAt: Date.now(),
    });
    // Allow fresh retry only if transaction never reached chain; keep nonce if failed after submission
    if (nonceKey && error === "SIMULATION_FAILED") {
      this.seenNonces.delete(nonceKey);
    }
  }
}

export interface FinalChargedFeeResolution {
  chargedFeeStroops: bigint;
  source: "inspect_charged_fees" | "fallback_prepared_fee";
}

/**
 * Resolves the actual net fee charged on-chain for a landed Soroban transaction
 * (SUCCESS or FAILED) via SDK 17's `rpc.inspectChargedFees`.
 * Falls back conservatively to `fallbackPreparedFeeStroops` when finality details
 * are unavailable or malformed so uncertain transactions are never treated as free.
 */
export function resolveFinalChargedFeeStroops(
  finalizedTx: unknown,
  fallbackPreparedFeeStroops: bigint
): FinalChargedFeeResolution {
  try {
    const rpc17 = sdk17.rpc as unknown as {
      inspectChargedFees: (tx: unknown) => { charged?: { total?: string } };
    };
    const inspected = rpc17.inspectChargedFees(finalizedTx);
    const totalRaw = inspected?.charged?.total;
    if (typeof totalRaw === "string" && /^\d+$/.test(totalRaw)) {
      return {
        chargedFeeStroops: BigInt(totalRaw),
        source: "inspect_charged_fees",
      };
    }
  } catch {
    // Fail closed: fall back to the conservative declared prepared fee
  }
  return {
    chargedFeeStroops: fallbackPreparedFeeStroops,
    source: "fallback_prepared_fee",
  };
}
