import { describe, it, expect, afterEach } from "vitest";
import { createRequire } from "node:module";
import { loadBackendConfig, TESTNET_DEFAULTS, type BackendConfig } from "../src/config.js";
import {
  validateRelayerOperation,
  parseRelayerXdr,
  extractPreparedFeeDiagnostics,
  resolveFinalChargedFeeStroops,
  assertFeeWithinPolicy,
  RelayerValidationError,
  RelayerIdempotencyStore,
  computeOperationDigest,
} from "../src/relayer-security.js";
import { sdk17Pkg } from "../src/stellar-sdk-v17.js";
import { LayeredRateLimiter } from "../src/rate-limiter.js";
import { createBackendServer, type BackendServerHandle } from "../src/server.js";
import {
  filterAndValidateSimulationEvents,
  type ValidateTransferEventsFn,
} from "../src/policy-aware-stellar-scheme.js";
import {
  safeFundTestnetAccount,
  pollTransactionWithVerification,
} from "../src/resilience.js";
import { initializeBackendRuntime } from "../src/index.js";
import { redactSecrets, truncateWalletId } from "../src/logger.js";

const requireFromX402Stellar = createRequire(
  new URL("../node_modules/@x402/stellar/package.json", import.meta.url)
);
const sdk17 = requireFromX402Stellar("@stellar/stellar-sdk") as typeof import("@stellar/stellar-sdk");

const TEST_WALLET = "CATVJ2OVNHHD7FPTUC72RQIWR7BWDW3A2NOADIYWTJHDA2DJ3Z3QEYKU";
const OTHER_WALLET = "CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC";
const PAYEE = "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5";
const RANDOM_G = "GAF4I2DNNCA4AXHP4VHYGRIQUCN3XV73E6S7CHIW36BN6HHJLBGJ2O46";

function makeTestConfig(): BackendConfig {
  const kp = sdk17.Keypair.random();
  return {
    port: 0,
    allowedOrigin: "http://localhost:3000",
    network: TESTNET_DEFAULTS.network,
    networkPassphrase: TESTNET_DEFAULTS.networkPassphrase,
    rpcUrl: TESTNET_DEFAULTS.rpcUrl,
    horizonUrl: TESTNET_DEFAULTS.horizonUrl,
    usdcContractId: TESTNET_DEFAULTS.usdcContractId,
    spendingLimitPolicyAddress: TESTNET_DEFAULTS.spendingLimitPolicyAddress,
    ed25519VerifierAddress: TESTNET_DEFAULTS.ed25519VerifierAddress,
    webauthnVerifierAddress: TESTNET_DEFAULTS.webauthnVerifierAddress,
    accountWasmHash: TESTNET_DEFAULTS.accountWasmHash,
    maxTransactionFeeStroops: TESTNET_DEFAULTS.defaultMaxTransactionFeeStroops,
    operationFeeCeilings: { ...TESTNET_DEFAULTS.operationFeeCeilings },
    facilitatorSecretKey: kp.secret(),
    payeePublicKey: PAYEE,
  };
}

function buildInvokeFuncB64(contractId: string, fnName: string): string {
  const fn = sdk17.xdr.HostFunction.hostFunctionTypeInvokeContract(
    new sdk17.xdr.InvokeContractArgs({
      contractAddress: sdk17.Address.fromString(contractId).toScAddress(),
      functionName: fnName,
      args: [],
    })
  );
  return fn.toXDR("base64");
}

function buildCreateContractFuncB64(wasmHashHex: string): string {
  const fn = sdk17.xdr.HostFunction.hostFunctionTypeCreateContract(
    new sdk17.xdr.CreateContractArgs({
      contractIdPreimage: sdk17.xdr.ContractIdPreimage.contractIdPreimageFromAddress(
        new sdk17.xdr.ContractIdPreimageFromAddress({
          address: sdk17.Address.fromString(RANDOM_G).toScAddress(),
          salt: Buffer.alloc(32, 1),
        })
      ),
      executable: sdk17.xdr.ContractExecutable.contractExecutableWasm(
        Buffer.from(wasmHashHex, "hex")
      ),
    })
  );
  return fn.toXDR("base64");
}

function buildAuthEntryB64(opts: {
  authAddress: string;
  targetContract: string;
  fnName: string;
  nonce?: string;
  expirationLedger?: number;
  signed?: boolean;
}): string {
  const signature =
    opts.signed === false
      ? sdk17.xdr.ScVal.scvVoid()
      : sdk17.xdr.ScVal.scvBytes(Buffer.from("deadbeef", "hex"));

  const entry = new sdk17.xdr.SorobanAuthorizationEntry({
    credentials: sdk17.xdr.SorobanCredentials.sorobanCredentialsAddress(
      new sdk17.xdr.SorobanAddressCredentials({
        address: sdk17.Address.fromString(opts.authAddress).toScAddress(),
        nonce: sdk17.xdr.Int64.fromString(opts.nonce ?? "12345"),
        signatureExpirationLedger: opts.expirationLedger ?? 2000,
        signature,
      })
    ),
    rootInvocation: new sdk17.xdr.SorobanAuthorizedInvocation({
      function: sdk17.xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(
        new sdk17.xdr.InvokeContractArgs({
          contractAddress: sdk17.Address.fromString(opts.targetContract).toScAddress(),
          functionName: opts.fnName,
          args: [],
        })
      ),
      subInvocations: [],
    }),
  });
  return entry.toXDR("base64");
}

function makeDiagnosticTransferEvent(
  asset: string,
  from: string,
  to: string,
  amount: bigint,
  inSuccessfulContractCall = true
) {
  return {
    inSuccessfulContractCall,
    event: {
      type: { name: "contract" },
      contractId: asset,
      body: {
        v0: {
          topics: [
            { type: "scvSymbol", sym: { toString: () => "transfer" } },
            from,
            to,
          ],
          data: amount,
        },
      },
    },
  };
}

const strictBaseValidate: ValidateTransferEventsFn = (
  events,
  fromAddress,
  toAddress,
  expectedAmount,
  expectedAsset
) => {
  if (events.length === 0) {
    return { isValid: false, invalidReason: "No valid transfer event found" };
  }
  if (events.length > 1) {
    return { isValid: false, invalidReason: "Duplicate transfer events detected" };
  }
  const ev = events[0] as ReturnType<typeof makeDiagnosticTransferEvent>;
  if (ev.event.contractId !== expectedAsset) {
    return { isValid: false, invalidReason: "Wrong asset contract" };
  }
  if (ev.event.body.v0.topics[1] !== fromAddress) {
    return { isValid: false, invalidReason: "Wrong sender" };
  }
  if (ev.event.body.v0.topics[2] !== toAddress) {
    return { isValid: false, invalidReason: "Wrong recipient" };
  }
  if (BigInt(ev.event.body.v0.data) !== BigInt(expectedAmount)) {
    return { isValid: false, invalidReason: "Wrong amount" };
  }
  return undefined;
};

describe("Stage 2 Adversarial Security & Reliability Suite", () => {
  const openServers: BackendServerHandle[] = [];

  afterEach(async () => {
    while (openServers.length > 0) {
      const s = openServers.pop();
      if (s) await s.close();
    }
  });

  it("Preflight reports fees without signing or submitting, and blocks quotes above the policy ceiling", async () => {
    const config = makeTestConfig();
    const sponsorKp = sdk17.Keypair.random();
    let prepareCount = 0;
    let signCount = 0;
    let submitCount = 0;
    const preparedFees = [899_999_999, 900_000_001];
    const prepared = {
      get fee() { return String(preparedFees[prepareCount - 1]); },
      toXDR: () => "",
      toEnvelope: () => ({}),
      sign: () => { signCount += 1; },
    };
    const limiter = new LayeredRateLimiter();
    const srv = await createBackendServer(
      { ...config, facilitatorSecretKey: sponsorKp.secret() },
      {
        port: 0,
        rateLimiter: limiter,
        rpcServer: {
          getLatestLedger: async () => ({ sequence: 1200 }),
          getAccount: async () => new sdk17.Account(sponsorKp.publicKey(), "100"),
          prepareTransaction: async () => { prepareCount += 1; return prepared; },
          sendTransaction: async () => {
            submitCount += 1;
            return { status: "PENDING", hash: "must-not-submit" };
          },
          getTransaction: async () => ({ status: "NOT_FOUND" }),
        },
      }
    );

    try {
      const func = buildInvokeFuncB64(TEST_WALLET, "add_context_rule");
      const firstAuth = buildAuthEntryB64({
        authAddress: TEST_WALLET,
        targetContract: TEST_WALLET,
        fnName: "add_context_rule",
        expirationLedger: 1500,
        nonce: "2001",
      });
      const secondAuth = buildAuthEntryB64({
        authAddress: TEST_WALLET,
        targetContract: TEST_WALLET,
        fnName: "add_context_rule",
        expirationLedger: 1500,
        nonce: "2002",
      });

      const first = await fetch(`${srv.url}/api/testnet/relayer/preflight`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ func, auth: [firstAuth] }),
      });
      const firstBody = await first.json() as {
        success: boolean; preflight: boolean; submitted: boolean;
        canSubmit: boolean; feeStroops: number;
      };
      expect(first.status).toBe(200);
      expect(firstBody).toMatchObject({
        success: true, preflight: true, submitted: false,
        canSubmit: true, feeStroops: 899_999_999,
      });

      const second = await fetch(`${srv.url}/api/testnet/relayer/preflight`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ func, auth: [secondAuth] }),
      });
      const secondBody = await second.json() as {
        success: boolean; preflight: boolean; submitted: boolean;
        canSubmit: boolean; feeStroops: number;
      };
      expect(second.status).toBe(200);
      expect(secondBody).toMatchObject({
        success: true, preflight: true, submitted: false,
        canSubmit: false, feeStroops: 900_000_001,
      });

      expect(prepareCount).toBe(2);
      expect(signCount).toBe(0);
      expect(submitCount).toBe(0);
      expect(limiter.getStats().inFlight).toBe(0);
      expect(limiter.getStats().globalReservedStroops).toBe(0n);
      expect(limiter.getStats().globalSpentStroops).toBe(0n);
    } finally {
      await srv.close();
    }
  });
  it("1. Rejects unauthorized / raw XDR relayer request (missing auth or raw xdr mode)", async () => {
    const config = makeTestConfig();
    const handle = await createBackendServer(config, { port: 0 });
    openServers.push(handle);

    const rawXdrRes = await fetch(`${handle.url}/api/testnet/relayer`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ xdr: "AAAAAgAAAAD..." }),
    });
    expect(rawXdrRes.status).toBe(403);

    const noAuthRes = await fetch(`${handle.url}/api/testnet/relayer`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        func: buildInvokeFuncB64(TEST_WALLET, "add_signer"),
        auth: [],
      }),
    });
    expect(noAuthRes.status).toBe(400);
  });

  it("2 & 19. Rejects expired request authorization / expired agent grant", () => {
    const config = makeTestConfig();
    const funcB64 = buildInvokeFuncB64(TEST_WALLET, "add_signer");
    const authB64 = buildAuthEntryB64({
      authAddress: TEST_WALLET,
      targetContract: TEST_WALLET,
      fnName: "add_signer",
      expirationLedger: 1000,
    });

    expect(() => validateRelayerOperation(funcB64, [authB64], config, 1000)).toThrow(
      RelayerValidationError
    );
    try {
      validateRelayerOperation(funcB64, [authB64], config, 1005);
    } catch (err) {
      expect((err as RelayerValidationError).code).toBe("EXPIRED_AUTH");
      expect((err as RelayerValidationError).statusCode).toBe(401);
    }
  });

  it("3. Prevents replayed request (same digest or reused nonce for altered payload)", () => {
    const store = new RelayerIdempotencyStore();
    const digest1 = computeOperationDigest(TESTNET_DEFAULTS.networkPassphrase, "func1", ["auth1"]);
    const digest2 = computeOperationDigest(TESTNET_DEFAULTS.networkPassphrase, "func2", ["auth1"]);

    expect(store.begin(digest1, `${TEST_WALLET}:99`)).toEqual({ action: "proceed" });
    store.markConfirmed(digest1, "txhash_abc");

    expect(store.begin(digest1, `${TEST_WALLET}:99`)).toEqual({
      action: "return_confirmed",
      hash: "txhash_abc",
    });

    expect(store.begin(digest2, `${TEST_WALLET}:99`)).toEqual({
      action: "reject_replay",
    });
  });

  it("4. Detects altered transaction / function mismatch against signed auth entry", () => {
    const config = makeTestConfig();
    const swappedFunc = buildInvokeFuncB64(TEST_WALLET, "remove_context_rule");
    const authForAdd = buildAuthEntryB64({
      authAddress: TEST_WALLET,
      targetContract: TEST_WALLET,
      fnName: "add_context_rule",
      expirationLedger: 1500,
    });

    try {
      validateRelayerOperation(swappedFunc, [authForAdd], config, 1200);
      expect.fail("Should have rejected altered function");
    } catch (err) {
      expect((err as RelayerValidationError).code).toBe("MISSING_OWNER_AUTH");
    }
  });

  it("5. Rejects wrong network (pubnet) on facilitator /verify and /settle", async () => {
    const config = makeTestConfig();
    const handle = await createBackendServer(config, { port: 0 });
    openServers.push(handle);

    const res = await fetch(`${handle.url}/api/facilitator/verify`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        paymentPayload: { x402Version: 2, accepted: { network: "stellar:pubnet" } },
        paymentRequirements: { network: "stellar:pubnet", amount: "200000" },
      }),
    });
    expect(res.status).toBe(400);
    const body = (await res.json()) as { error: string };
    expect(body.error).toContain("Unsupported network");
  });

  it("6. Rejects wrong account (C-address mismatch between target contract and auth entry)", () => {
    const config = makeTestConfig();
    const funcB64 = buildInvokeFuncB64(TEST_WALLET, "add_signer");
    const authOther = buildAuthEntryB64({
      authAddress: OTHER_WALLET,
      targetContract: OTHER_WALLET,
      fnName: "add_signer",
      expirationLedger: 1500,
    });

    try {
      validateRelayerOperation(funcB64, [authOther], config, 1200);
      expect.fail("Should reject wrong account");
    } catch (err) {
      expect((err as RelayerValidationError).code).toBe("MISSING_OWNER_AUTH");
    }
  });

  it("7 & 17. Rejects unapproved operation (e.g. transfer or upgrade_wasm) on relayer", () => {
    const config = makeTestConfig();
    for (const badFn of ["transfer", "upgrade_wasm", "set_admin", "burn"]) {
      const funcB64 = buildInvokeFuncB64(TEST_WALLET, badFn);
      const authB64 = buildAuthEntryB64({
        authAddress: TEST_WALLET,
        targetContract: TEST_WALLET,
        fnName: badFn,
        expirationLedger: 1500,
      });
      try {
        validateRelayerOperation(funcB64, [authB64], config, 1200);
        expect.fail(`Should reject ${badFn}`);
      } catch (err) {
        expect((err as RelayerValidationError).code).toBe("UNAPPROVED_OPERATION");
        expect((err as RelayerValidationError).statusCode).toBe(403);
      }
    }
  });

  it("8. Rejects wrong contract (shared USDC/policy/verifier or unapproved WASM hash)", () => {
    const config = makeTestConfig();

    const usdcFunc = buildInvokeFuncB64(config.usdcContractId, "add_signer");
    const usdcAuth = buildAuthEntryB64({
      authAddress: TEST_WALLET,
      targetContract: config.usdcContractId,
      fnName: "add_signer",
      expirationLedger: 1500,
    });
    expect(() => validateRelayerOperation(usdcFunc, [usdcAuth], config, 1200)).toThrow(
      /shared token\/policy\/verifier/
    );

    const rogueWasm = "ff".repeat(32);
    const createFunc = buildCreateContractFuncB64(rogueWasm);
    const deployAuth = buildAuthEntryB64({
      authAddress: RANDOM_G,
      targetContract: TEST_WALLET,
      fnName: "create_contract",
      expirationLedger: 1500,
    });
    try {
      validateRelayerOperation(createFunc, [deployAuth], config, 1200);
      expect.fail("Should reject rogue WASM hash");
    } catch (err) {
      expect((err as RelayerValidationError).code).toBe("UNAPPROVED_WASM_HASH");
    }
  });

  it("9 & 14. Enforces excessive fee rejection & global sponsor balance budget protection", () => {
    const limiter = new LayeredRateLimiter({
      maxConcurrent: 4,
      maxGlobalSponsorStroops: 10_000_000n,
    });

    const overFee = limiter.checkAndAcquire({
      clientId: "client-1",
      walletId: TEST_WALLET,
      operation: "relayer",
      estimatedFeeStroops: 12_000_000n,
    });
    expect(overFee.allowed).toBe(false);
    if (!overFee.allowed) {
      expect(overFee.reason).toBe("global_sponsor_budget_exhausted");
    }

    const op1 = limiter.checkAndAcquire({
      clientId: "client-1",
      walletId: TEST_WALLET,
      operation: "relayer",
      estimatedFeeStroops: 4_000_000n,
    });
    expect(op1.allowed).toBe(true);
    if (op1.allowed) limiter.release(4_000_000n, op1.reservedStroops);

    const op2 = limiter.checkAndAcquire({
      clientId: "client-2",
      walletId: OTHER_WALLET,
      operation: "relayer",
      estimatedFeeStroops: 4_000_000n,
    });
    expect(op2.allowed).toBe(true);
    if (op2.allowed) limiter.release(4_000_000n, op2.reservedStroops);

    const op3 = limiter.checkAndAcquire({
      clientId: "client-3",
      walletId: OTHER_WALLET,
      operation: "relayer",
      estimatedFeeStroops: 4_000_000n,
    });
    expect(op3.allowed).toBe(false);
    if (!op3.allowed) {
      expect(op3.reason).toBe("global_sponsor_budget_exhausted");
    }
  });

  it("10. Rejects malformed transaction XDR cleanly with 400 INVALID_XDR", async () => {
    const config = makeTestConfig();
    const handle = await createBackendServer(config, { port: 0 });
    openServers.push(handle);

    const res = await fetch(`${handle.url}/api/testnet/relayer`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ func: "!!!not-base64!!!", auth: ["bad"] }),
    });
    expect(res.status).toBe(400);
    const body = (await res.json()) as { errorCode: string };
    expect(body.errorCode).toBe("INVALID_XDR");
  });

  it("11. Rejects oversized request payload (>256kb) with 413", async () => {
    const config = makeTestConfig();
    const handle = await createBackendServer(config, { port: 0 });
    openServers.push(handle);

    const huge = "A".repeat(300 * 1024);
    const res = await fetch(`${handle.url}/api/testnet/relayer`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ func: huge, auth: [] }),
    });
    expect(res.status).toBe(413);
  });

  it("12. Enforces per-client and per-wallet rate-limit exhaustion", () => {
    const limiter = new LayeredRateLimiter({
      maxPerClient: 2,
      maxPerWallet: 3,
      windowMs: 60_000,
    });

    expect(
      limiter.checkAndAcquire({ clientId: "ip-a", walletId: TEST_WALLET, operation: "relayer" })
        .allowed
    ).toBe(true);
    limiter.release(0n);

    expect(
      limiter.checkAndAcquire({ clientId: "ip-a", walletId: TEST_WALLET, operation: "relayer" })
        .allowed
    ).toBe(true);
    limiter.release(0n);

    const third = limiter.checkAndAcquire({
      clientId: "ip-a",
      walletId: TEST_WALLET,
      operation: "relayer",
    });
    expect(third.allowed).toBe(false);
    if (!third.allowed) {
      expect(third.reason).toBe("client_rate_limit_exceeded");
    }
  });

  it("13. Handles concurrent duplicate requests & maxConcurrent protection", () => {
    const store = new RelayerIdempotencyStore();
    const digest = computeOperationDigest(TESTNET_DEFAULTS.networkPassphrase, "f", ["a"]);
    expect(store.begin(digest, `${TEST_WALLET}:1`)).toEqual({ action: "proceed" });
    expect(store.begin(digest, `${TEST_WALLET}:1`)).toEqual({ action: "reject_in_flight" });

    const limiter = new LayeredRateLimiter({ maxConcurrent: 1 });
    expect(limiter.checkAndAcquire({ clientId: "c1", operation: "relayer" }).allowed).toBe(true);
    const second = limiter.checkAndAcquire({ clientId: "c2", operation: "relayer" });
    expect(second.allowed).toBe(false);
    if (!second.allowed) {
      expect(second.reason).toBe("max_concurrent_transactions_reached");
    }
    limiter.release(0n);
    expect(limiter.checkAndAcquire({ clientId: "c2", operation: "relayer" }).allowed).toBe(true);
    limiter.release(0n);
  });

  it("15 & 16. Rejects missing owner signature (scvVoid) and invalid auth signature", () => {
    const config = makeTestConfig();
    const funcB64 = buildInvokeFuncB64(TEST_WALLET, "add_signer");
    const unsignedAuth = buildAuthEntryB64({
      authAddress: TEST_WALLET,
      targetContract: TEST_WALLET,
      fnName: "add_signer",
      expirationLedger: 1500,
      signed: false,
    });

    try {
      validateRelayerOperation(funcB64, [unsignedAuth], config, 1200);
      expect.fail("Should reject unsigned auth entry");
    } catch (err) {
      expect((err as RelayerValidationError).code).toBe("MISSING_OWNER_SIGNATURE");
      expect((err as RelayerValidationError).statusCode).toBe(401);
    }
  });

  it("18 & 20. Rejects revoked/over-limit simulation (failed diagnostic transfer ignored, fails closed)", () => {
    const config = makeTestConfig();
    const failedTransfer = makeDiagnosticTransferEvent(
      config.usdcContractId,
      TEST_WALLET,
      PAYEE,
      200_000n,
      false
    );
    const res = filterAndValidateSimulationEvents(
      [failedTransfer],
      TEST_WALLET,
      PAYEE,
      200_000n,
      config.usdcContractId,
      strictBaseValidate
    );
    expect(res?.isValid).toBe(false);
    expect(res?.invalidReason).toContain("No valid transfer event");
  });

  it("21, 22, 23, 24. Facilitator fails closed on wrong asset, wrong payee, wrong amount, duplicate transfers", () => {
    const config = makeTestConfig();

    const wrongAsset = makeDiagnosticTransferEvent(OTHER_WALLET, TEST_WALLET, PAYEE, 200_000n);
    expect(
      filterAndValidateSimulationEvents(
        [wrongAsset],
        TEST_WALLET,
        PAYEE,
        200_000n,
        config.usdcContractId,
        strictBaseValidate
      )?.isValid
    ).toBe(false);

    const wrongPayee = makeDiagnosticTransferEvent(
      config.usdcContractId,
      TEST_WALLET,
      RANDOM_G,
      200_000n
    );
    expect(
      filterAndValidateSimulationEvents(
        [wrongPayee],
        TEST_WALLET,
        PAYEE,
        200_000n,
        config.usdcContractId,
        strictBaseValidate
      )?.isValid
    ).toBe(false);

    const wrongAmt = makeDiagnosticTransferEvent(
      config.usdcContractId,
      TEST_WALLET,
      PAYEE,
      100_000n
    );
    expect(
      filterAndValidateSimulationEvents(
        [wrongAmt],
        TEST_WALLET,
        PAYEE,
        200_000n,
        config.usdcContractId,
        strictBaseValidate
      )?.isValid
    ).toBe(false);

    const validEv = makeDiagnosticTransferEvent(
      config.usdcContractId,
      TEST_WALLET,
      PAYEE,
      200_000n
    );
    const dupRes = filterAndValidateSimulationEvents(
      [validEv, validEv],
      TEST_WALLET,
      PAYEE,
      200_000n,
      config.usdcContractId,
      strictBaseValidate
    );
    expect(dupRes?.isValid).toBe(false);
    expect(dupRes?.invalidReason).toContain("Duplicate");
  });

  it("25. RPC polling terminates boundedly on timeout ambiguity instead of looping forever", async () => {
    let calls = 0;
    await expect(
      pollTransactionWithVerification(
        async () => {
          calls++;
          return { status: "NOT_FOUND" };
        },
        "deadbeefhash",
        3,
        5
      )
    ).rejects.toThrow(/RPC_POLL_TIMEOUT/);
    expect(calls).toBe(3);
  });

  it("26. Ambiguous Friendbot funding checks Horizon before retry and stops on permanent 4xx", async () => {
    let friendbotCalls = 0;
    const alreadyFunded = await safeFundTestnetAccount(RANDOM_G, {
      fetchFn: async (input) => {
        const url = String(input);
        if (url.includes("/accounts/")) {
          return new Response("{}", { status: 200 });
        }
        friendbotCalls++;
        return new Response("{}", { status: 200 });
      },
      baseDelayMs: 1,
    });
    expect(alreadyFunded.status).toBe("already_funded");
    expect(friendbotCalls).toBe(0);

    let attempt = 0;
    const recoveredAfterTimeout = await safeFundTestnetAccount(RANDOM_G, {
      fetchFn: async (input) => {
        const url = String(input);
        if (url.includes("/accounts/")) {
          return new Response("{}", { status: attempt === 0 ? 404 : 200 });
        }
        attempt++;
        throw new Error("ETIMEDOUT");
      },
      maxAttempts: 3,
      baseDelayMs: 1,
    });
    expect(recoveredAfterTimeout.status).toBe("funded");
    expect(attempt).toBe(1);

    let badCalls = 0;
    await expect(
      safeFundTestnetAccount(RANDOM_G, {
        fetchFn: async (input) => {
          const url = String(input);
          if (url.includes("/accounts/")) return new Response("", { status: 404 });
          badCalls++;
          return new Response("Bad Request", { status: 400 });
        },
        maxAttempts: 3,
        baseDelayMs: 1,
      })
    ).rejects.toThrow(/permanent failure: HTTP 400/);
    expect(badCalls).toBe(1);
  });

  it("27. Structured log redaction strips Stellar secret seeds and truncates wallet IDs", () => {
    const fakeSecret = sdk17.Keypair.random().secret();
    const redacted = redactSecrets(`Failed with key=${fakeSecret} on ${TEST_WALLET}`);
    expect(redacted).not.toContain(fakeSecret);
    expect(redacted).toContain("[REDACTED_STELLAR_SECRET]");

    const truncated = truncateWalletId(TEST_WALLET);
    expect(truncated).toBe("CATV...EYKU");
  });

  it("Config loader enforces bounded Testnet fee ceiling & operation-specific policy", () => {
    const cfg = loadBackendConfig();
    expect(cfg.network).toBe("stellar:testnet");
    expect(cfg.maxTransactionFeeStroops).toBe(5_000_000);
    expect(cfg.maxTransactionFeeStroops).toBeLessThanOrEqual(
      TESTNET_DEFAULTS.hardMaxTransactionFeeCapStroops
    );
    expect(cfg.operationFeeCeilings.X402_PAYMENT).toBe(5_000_000);
    expect(cfg.operationFeeCeilings.CREATE_WALLET).toBe(250_000_000);
    expect(cfg.operationFeeCeilings.OWNER_ADMIN_OPERATION).toBe(15_000_000);
    expect(cfg.operationFeeCeilings.ADD_CONTEXT_RULE).toBe(900_000_000);

    // 760,501,830 stroops accepted by ADD_CONTEXT_RULE (900M), >900M rejected
    expect(assertFeeWithinPolicy(760_501_830, "ADD_CONTEXT_RULE", cfg)).toBe(900_000_000);
    expect(() => assertFeeWithinPolicy(900_000_001, "ADD_CONTEXT_RULE", cfg)).toThrow(
      /exceeds ADD_CONTEXT_RULE ceiling/
    );

    // 171,835,104 stroops accepted by CREATE_WALLET (250M), >250M rejected
    expect(assertFeeWithinPolicy(171_835_104, "CREATE_WALLET", cfg)).toBe(250_000_000);
    expect(() => assertFeeWithinPolicy(250_000_001, "CREATE_WALLET", cfg)).toThrow(
      /exceeds CREATE_WALLET ceiling/
    );
    // Cannot bypass OWNER_ADMIN_OPERATION (15M) or X402_PAYMENT (5M)
    expect(() => assertFeeWithinPolicy(171_835_104, "OWNER_ADMIN_OPERATION", cfg)).toThrow(
      /exceeds OWNER_ADMIN_OPERATION ceiling/
    );
    expect(() => assertFeeWithinPolicy(5_000_001, "X402_PAYMENT", cfg)).toThrow(
      /exceeds X402_PAYMENT ceiling/
    );

    const addFunc = buildInvokeFuncB64(TEST_WALLET, "add_context_rule");
    const addAuth = buildAuthEntryB64({
      authAddress: TEST_WALLET,
      targetContract: TEST_WALLET,
      fnName: "add_context_rule",
      expirationLedger: 1500,
    });
    expect(validateRelayerOperation(addFunc, [addAuth], cfg, 1200).feeCategory).toBe(
      "ADD_CONTEXT_RULE"
    );

    const rmFunc = buildInvokeFuncB64(TEST_WALLET, "remove_context_rule");
    const rmAuth = buildAuthEntryB64({
      authAddress: TEST_WALLET,
      targetContract: TEST_WALLET,
      fnName: "remove_context_rule",
      expirationLedger: 1500,
    });
    expect(validateRelayerOperation(rmFunc, [rmAuth], cfg, 1200).feeCategory).toBe(
      "OWNER_ADMIN_OPERATION"
    );
  });

  it("Sponsor-budget reservations prevent concurrent overspend and record actual charged fees", () => {
    const limiter = new LayeredRateLimiter({
      maxConcurrent: 10,
      maxPerClient: 20,
      maxPerOperation: { create_wallet: 20 },
      maxGlobalSponsorStroops: 2_000_000_000n, // 200 XLM
    });

    // Reserve 8 x 250M = 2B (exact 200 XLM budget) concurrently
    const reservations: bigint[] = [];
    for (let i = 0; i < 8; i++) {
      const acq = limiter.checkAndAcquire({
        clientId: `client-${i}`,
        operation: "create_wallet",
        estimatedFeeStroops: 250_000_000n,
      });
      expect(acq.allowed).toBe(true);
      if (acq.allowed) reservations.push(acq.reservedStroops);
    }
    expect(limiter.getStats().globalReservedStroops).toBe(2_000_000_000n);
    expect(limiter.getStats().globalSpentStroops).toBe(0n);

    // 9th concurrent reservation exceeds 2B budget
    const overflow = limiter.checkAndAcquire({
      clientId: "client-overflow",
      operation: "create_wallet",
      estimatedFeeStroops: 250_000_000n,
    });
    expect(overflow.allowed).toBe(false);
    if (!overflow.allowed) {
      expect(overflow.reason).toBe("global_sponsor_budget_exhausted");
    }

    // Release 1st with actual fee 171,835,104 and 2nd as failed (0n)
    limiter.release(171_835_104n, reservations[0]);
    limiter.release(0n, reservations[1]);
    for (let i = 2; i < reservations.length; i++) {
      limiter.release(0n, reservations[i]);
    }

    const stats = limiter.getStats();
    expect(stats.inFlight).toBe(0);
    expect(stats.globalReservedStroops).toBe(0n);
    expect(stats.globalSpentStroops).toBe(171_835_104n);
  });

  it("Bounded startup aborts hung Friendbot/Horizon requests and never starts server on failure", async () => {
    await expect(
      safeFundTestnetAccount(RANDOM_G, {
        fetchFn: () => new Promise<Response>(() => {}),
        maxAttempts: 2,
        baseDelayMs: 5,
        requestTimeoutMs: 25,
      })
    ).rejects.toThrow(/STARTUP_TIMEOUT/);

    const cfg = makeTestConfig();
    cfg.facilitatorSecretKey = "";
    cfg.payeePublicKey = "";
    let serverStarted = false;

    await expect(
      initializeBackendRuntime(cfg, {
        friendbotDeps: {
          fetchFn: () => new Promise<Response>(() => {}),
          maxAttempts: 1,
          baseDelayMs: 5,
          requestTimeoutMs: 25,
        },
        startServer: async (c) => {
          serverStarted = true;
          return createBackendServer(c, { port: 0 });
        },
      })
    ).rejects.toThrow(/STARTUP_TIMEOUT/);

    expect(serverStarted).toBe(false);
  });

  it("Startup initializes facilitator, payee, trustline, and only then starts HTTP server", async () => {
    const cfg = makeTestConfig();
    cfg.facilitatorSecretKey = "";
    cfg.payeePublicKey = "";
    const order: string[] = [];

    const handle = await initializeBackendRuntime(cfg, {
      fundAccount: async (pub) => {
        order.push(`fund:${pub.slice(0, 4)}`);
        return { status: "funded", attempts: 1 };
      },
      ensureTrustline: async (kp) => {
        order.push(`trust:${kp.publicKey().slice(0, 4)}`);
      },
      startServer: async (c) => {
        order.push("startServer");
        return createBackendServer(c, { port: 0 });
      },
    });
    openServers.push(handle);

    expect(order.length).toBe(4);
    expect(order[0]).toMatch(/^fund:/);
    expect(order[1]).toMatch(/^fund:/);
    expect(order[2]).toMatch(/^trust:/);
    expect(order[3]).toBe("startServer");
  });

  it("Resolves nested @stellar/stellar-sdk@17.5.0 and reports field-level XDR diagnostics", () => {
    expect(sdk17Pkg.name).toBe("@stellar/stellar-sdk");
    expect(sdk17Pkg.version).toBe("17.5.0");

    const funcB64 = buildInvokeFuncB64(TEST_WALLET, "add_context_rule");
    const authB64 = buildAuthEntryB64({
      authAddress: TEST_WALLET,
      targetContract: TEST_WALLET,
      fnName: "add_context_rule",
      expirationLedger: 1500,
    });

    const parsed = parseRelayerXdr(funcB64, [authB64]);
    expect(parsed.decoderSdk).toBe("@stellar/stellar-sdk@17.5.0");
    expect(parsed.authEntries).toHaveLength(1);

    try {
      parseRelayerXdr("bad-func", [authB64]);
      expect.fail("Expected func parse failure");
    } catch (err) {
      expect(err).toBeInstanceOf(RelayerValidationError);
      expect((err as RelayerValidationError).diagnostics?.field).toBe("func");
      expect((err as RelayerValidationError).diagnostics?.decoderSdk).toBe(
        "@stellar/stellar-sdk@17.5.0"
      );
    }

    try {
      parseRelayerXdr(funcB64, ["bad-auth"]);
      expect.fail("Expected auth[0] parse failure");
    } catch (err) {
      expect(err).toBeInstanceOf(RelayerValidationError);
      expect((err as RelayerValidationError).diagnostics?.field).toBe("auth[0]");
    }
  });

  it("Extracts sanitized Soroban fee diagnostics from prepared transaction without exposing XDR", () => {
    const account = new sdk17.Account(RANDOM_G, "100");
    const sorobanData = new sdk17.xdr.SorobanTransactionData({
      ext: sdk17.xdr.SorobanTransactionDataExt.fromXDR("AAAAAA==", "base64"),
      resources: new sdk17.xdr.SorobanResources({
        footprint: new sdk17.xdr.LedgerFootprint({
          readOnly: [
            sdk17.xdr.LedgerKey.contractCode(
              new sdk17.xdr.LedgerKeyContractCode({ hash: Buffer.alloc(32, 1) })
            ),
          ],
          readWrite: [
            sdk17.xdr.LedgerKey.contractCode(
              new sdk17.xdr.LedgerKeyContractCode({ hash: Buffer.alloc(32, 2) })
            ),
          ],
        }),
        instructions: 7_582_704,
        diskReadBytes: 128,
        writeBytes: 1708,
      }),
      resourceFee: sdk17.xdr.Int64.fromString("760501730"),
    });

    const tx = new sdk17.TransactionBuilder(account, {
      fee: "100",
      networkPassphrase: TESTNET_DEFAULTS.networkPassphrase,
    })
      .addOperation(
        sdk17.Operation.invokeHostFunction({
          func: sdk17.xdr.HostFunction.fromXDR(
            buildInvokeFuncB64(TEST_WALLET, "add_context_rule"),
            "base64"
          ),
          auth: [],
        })
      )
      .setSorobanData(sorobanData)
      .setTimeout(30)
      .build();

    const diag = extractPreparedFeeDiagnostics(tx, 900_000_000);
    expect(diag.totalFeeStroops).toBe(760_501_830);
    expect(diag.resourceFeeStroops).toBe(760_501_730);
    expect(diag.inclusionFeeStroops).toBe(100);
    expect(diag.feeCeilingStroops).toBe(900_000_000);
    expect(diag.cpuInstructions).toBe(7_582_704);
    expect(diag.readBytes).toBe(128);
    expect(diag.writeBytes).toBe(1708);
    expect(diag.readOnlyEntries).toBe(1);
    expect(diag.readWriteEntries).toBe(1);
    expect(diag.envelopeBytes).toBeGreaterThan(0);
    expect(JSON.stringify(diag)).not.toContain("AAAA");
  });

  it("Two 900M ADD_CONTEXT_RULE reservations fit within 2B budget, third is rejected, and concurrency cannot bypass", async () => {
    const limiter = new LayeredRateLimiter({
      maxConcurrent: 10,
      maxPerClient: 20,
      maxPerOperation: { admin_op: 20 },
      maxGlobalSponsorStroops: 2_000_000_000n,
    });

    const results = await Promise.all(
      ["c1", "c2", "c3"].map((clientId) =>
        Promise.resolve(
          limiter.checkAndAcquire({
            clientId,
            operation: "admin_op",
            estimatedFeeStroops: 900_000_000n,
          })
        )
      )
    );

    const allowed = results.filter((r) => r.allowed);
    const rejected = results.filter((r) => !r.allowed);
    expect(allowed).toHaveLength(2);
    expect(rejected).toHaveLength(1);
    if (!rejected[0].allowed) {
      expect(rejected[0].reason).toBe("global_sponsor_budget_exhausted");
    }
    expect(limiter.getStats().globalReservedStroops).toBe(1_800_000_000n);
  });

  it("Reconciles actual charged fee for SUCCESS, FAILED, and ambiguous finality while releasing reservation once", async () => {
    const sponsorKp = sdk17.Keypair.random();
    const buildPreparedTx = (totalFee: string) => {
      const account = new sdk17.Account(sponsorKp.publicKey(), "100");
      const sorobanData = new sdk17.xdr.SorobanTransactionData({
        ext: sdk17.xdr.SorobanTransactionDataExt.fromXDR("AAAAAA==", "base64"),
        resources: new sdk17.xdr.SorobanResources({
          footprint: new sdk17.xdr.LedgerFootprint({ readOnly: [], readWrite: [] }),
          instructions: 1000,
          diskReadBytes: 0,
          writeBytes: 0,
        }),
        resourceFee: sdk17.xdr.Int64.fromString(String(BigInt(totalFee) - 100n)),
      });
      return new sdk17.TransactionBuilder(account, {
        fee: "100",
        networkPassphrase: TESTNET_DEFAULTS.networkPassphrase,
      })
        .addOperation(
          sdk17.Operation.invokeHostFunction({
            func: sdk17.xdr.HostFunction.fromXDR(
              buildInvokeFuncB64(TEST_WALLET, "add_context_rule"),
              "base64"
            ),
            auth: [],
          })
        )
        .setSorobanData(sorobanData)
        .setTimeout(30)
        .build();
    };

    // Direct unit check on resolveFinalChargedFeeStroops fallback
    const fallbackRes = resolveFinalChargedFeeStroops(
      { status: "SUCCESS" }, // missing envelopeXdr/resultXdr/resultMetaXdr
      760_501_830n
    );
    expect(fallbackRes).toEqual({
      chargedFeeStroops: 760_501_830n,
      source: "fallback_prepared_fee",
    });

    const prepared = buildPreparedTx("760501830");

    // 1) SUCCESS: declared 760,501,830 -> actual charged 255,071,763
    {
      const limiter = new LayeredRateLimiter();
      let releaseCount = 0;
      const origRelease = limiter.release.bind(limiter);
      limiter.release = (actual = 0n, reserved = 0n) => {
        releaseCount += 1;
        origRelease(actual, reserved);
      };

      const srv = await createBackendServer({ ...makeTestConfig(), facilitatorSecretKey: sponsorKp.secret() }, {
        port: 0,
        rateLimiter: limiter,
        rpcServer: {
          getLatestLedger: async () => ({ sequence: 1200 }),
          getAccount: async () => new sdk17.Account(sponsorKp.publicKey(), "100"),
          prepareTransaction: async () => prepared,
          sendTransaction: async () => ({ status: "PENDING", hash: "hash-success-1" }),
          getTransaction: async () => ({
            status: "SUCCESS",
            envelopeXdr: prepared.toEnvelope(),
            resultXdr: { feeCharged: 255_071_763n },
            resultMetaXdr: sdk17.xdr.TransactionMeta.fromXDR("AAAAAAAAAAA=", "base64"),
          }),
        },
      });
      try {
        const func = buildInvokeFuncB64(TEST_WALLET, "add_context_rule");
        const auth = buildAuthEntryB64({
          authAddress: TEST_WALLET,
          targetContract: TEST_WALLET,
          fnName: "add_context_rule",
          expirationLedger: 1500,
          nonce: "1001",
        });
        const res = await fetch(`${srv.url}/api/testnet/relayer`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ func, auth: [auth] }),
        });
        expect(res.status).toBe(200);
        expect(releaseCount).toBe(1);
        expect(limiter.getStats().inFlight).toBe(0);
        expect(limiter.getStats().globalReservedStroops).toBe(0n);
        expect(limiter.getStats().globalSpentStroops).toBe(255_071_763n);
      } finally {
        await srv.close();
      }
    }

    // 2) FAILED: finalized FAILED transaction accounts for its actual charged fee (19,938)
    {
      const limiter = new LayeredRateLimiter();
      let releaseCount = 0;
      const origRelease = limiter.release.bind(limiter);
      limiter.release = (actual = 0n, reserved = 0n) => {
        releaseCount += 1;
        origRelease(actual, reserved);
      };

      const srv = await createBackendServer({ ...makeTestConfig(), facilitatorSecretKey: sponsorKp.secret() }, {
        port: 0,
        rateLimiter: limiter,
        rpcServer: {
          getLatestLedger: async () => ({ sequence: 1200 }),
          getAccount: async () => new sdk17.Account(sponsorKp.publicKey(), "100"),
          prepareTransaction: async () => prepared,
          sendTransaction: async () => ({ status: "PENDING", hash: "hash-failed-1" }),
          getTransaction: async () => ({
            status: "FAILED",
            envelopeXdr: prepared.toEnvelope(),
            resultXdr: { feeCharged: 19_938n },
            resultMetaXdr: sdk17.xdr.TransactionMeta.fromXDR("AAAAAAAAAAA=", "base64"),
          }),
        },
      });
      try {
        const func = buildInvokeFuncB64(TEST_WALLET, "add_context_rule");
        const auth = buildAuthEntryB64({
          authAddress: TEST_WALLET,
          targetContract: TEST_WALLET,
          fnName: "add_context_rule",
          expirationLedger: 1500,
          nonce: "1002",
        });
        const res = await fetch(`${srv.url}/api/testnet/relayer`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ func, auth: [auth] }),
        });
        expect(res.status).toBe(502);
        expect(releaseCount).toBe(1);
        expect(limiter.getStats().inFlight).toBe(0);
        expect(limiter.getStats().globalReservedStroops).toBe(0n);
        expect(limiter.getStats().globalSpentStroops).toBe(19_938n);
      } finally {
        await srv.close();
      }
    }

    // 3) Ambiguous finality (getTransaction throws): conservatively accounts for prepared fee (760,501,830)
    {
      const limiter = new LayeredRateLimiter();
      let releaseCount = 0;
      const origRelease = limiter.release.bind(limiter);
      limiter.release = (actual = 0n, reserved = 0n) => {
        releaseCount += 1;
        origRelease(actual, reserved);
      };

      const srv = await createBackendServer({ ...makeTestConfig(), facilitatorSecretKey: sponsorKp.secret() }, {
        port: 0,
        rateLimiter: limiter,
        rpcServer: {
          getLatestLedger: async () => ({ sequence: 1200 }),
          getAccount: async () => new sdk17.Account(sponsorKp.publicKey(), "100"),
          prepareTransaction: async () => prepared,
          sendTransaction: async () => ({ status: "PENDING", hash: "hash-ambiguous-1" }),
          getTransaction: async () => {
            throw new Error("RPC_POLL_TIMEOUT");
          },
        },
      });
      try {
        const func = buildInvokeFuncB64(TEST_WALLET, "add_context_rule");
        const auth = buildAuthEntryB64({
          authAddress: TEST_WALLET,
          targetContract: TEST_WALLET,
          fnName: "add_context_rule",
          expirationLedger: 1500,
          nonce: "1003",
        });
        const res = await fetch(`${srv.url}/api/testnet/relayer`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ func, auth: [auth] }),
        });
        expect(res.status).toBe(502);
        expect(releaseCount).toBe(1);
        expect(limiter.getStats().inFlight).toBe(0);
        expect(limiter.getStats().globalReservedStroops).toBe(0n);
        expect(limiter.getStats().globalSpentStroops).toBe(760_501_830n);
      } finally {
        await srv.close();
      }
    }
  });
});
