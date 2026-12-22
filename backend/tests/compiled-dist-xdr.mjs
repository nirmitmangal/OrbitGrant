import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import path from "node:path";

const distDir = path.resolve("D:/ORBITGRANT/backend/dist/src");
const { sdk17, sdk17Pkg } = await import(
  pathToFileURL(path.join(distDir, "stellar-sdk-v17.js")).href
);
const { parseRelayerXdr, validateRelayerOperation, RelayerValidationError } =
  await import(
    pathToFileURL(path.join(distDir, "relayer-security.js")).href
  );
const { TESTNET_DEFAULTS } = await import(
  pathToFileURL(path.join(distDir, "config.js")).href
);
const { createBackendServer } = await import(
  pathToFileURL(path.join(distDir, "server.js")).href
);

// Also verify smart-account-kit's nested SDK / sdk17 produces identical v17 XDR
const req = createRequire(import.meta.url);
const x402Sdk = req(
  req.resolve("@stellar/stellar-sdk", {
    paths: [path.dirname(req.resolve("@x402/stellar"))],
  })
);

console.log("Compiled dist/src resolved SDK:", `${sdk17Pkg.name}@${sdk17Pkg.version}`);
assert.ok(
  sdk17Pkg.version.startsWith("17."),
  `Expected 17.x in compiled dist/src, got ${sdk17Pkg.version}`
);
assert.equal(sdk17Pkg.version, "17.5.0");

const TEST_WALLET = "CATVJ2OVNHHD7FPTUC72RQIWR7BWDW3A2NOADIYWTJHDA2DJ3Z3QEYKU";
const PAYEE = "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5";

// Build canonical SDK 17.5.0 HostFunction (add_context_rule)
const addFunc = x402Sdk.xdr.HostFunction.hostFunctionTypeInvokeContract(
  new x402Sdk.xdr.InvokeContractArgs({
    contractAddress: x402Sdk.Address.fromString(TEST_WALLET).toScAddress(),
    functionName: "add_context_rule",
    args: [],
  })
);
const funcB64 = addFunc.toXDR("base64");

// Build canonical SDK 17.5.0 SorobanAuthorizationEntry
const authEntry = new x402Sdk.xdr.SorobanAuthorizationEntry({
  credentials: x402Sdk.xdr.SorobanCredentials.sorobanCredentialsAddress(
    new x402Sdk.xdr.SorobanAddressCredentials({
      address: x402Sdk.Address.fromString(TEST_WALLET).toScAddress(),
      nonce: x402Sdk.xdr.Int64.fromString("987654"),
      signatureExpirationLedger: 5000,
      signature: x402Sdk.xdr.ScVal.scvBytes(Buffer.from("cafebabe", "hex")),
    })
  ),
  rootInvocation: new x402Sdk.xdr.SorobanAuthorizedInvocation({
    function:
      x402Sdk.xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(
        new x402Sdk.xdr.InvokeContractArgs({
          contractAddress:
            x402Sdk.Address.fromString(TEST_WALLET).toScAddress(),
          functionName: "add_context_rule",
          args: [],
        })
      ),
    subInvocations: [],
  }),
});
const authB64 = authEntry.toXDR("base64");

// 1. Parse via compiled dist/src/relayer-security.js
const parsed = parseRelayerXdr(funcB64, [authB64]);
assert.equal(parsed.decoderSdk, "@stellar/stellar-sdk@17.5.0");
assert.equal(parsed.authEntries.length, 1);

const cfg = {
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
  facilitatorSecretKey: sdk17.Keypair.random().secret(),
  payeePublicKey: PAYEE,
};

const validated = validateRelayerOperation(funcB64, [authB64], cfg, 4500);
assert.equal(validated.feeCategory, "ADD_CONTEXT_RULE");
assert.equal(validated.functionName, "add_context_rule");
assert.equal(validated.walletAddress, TEST_WALLET);

// 2. Verify invalid func vs invalid auth[0] diagnostics separately
assert.throws(
  () => parseRelayerXdr("invalid-func", [authB64]),
  (err) =>
    err instanceof RelayerValidationError &&
    err.code === "INVALID_XDR" &&
    err.diagnostics?.field === "func" &&
    err.diagnostics?.decoderSdk === "@stellar/stellar-sdk@17.5.0"
);

assert.throws(
  () => parseRelayerXdr(funcB64, ["invalid-auth-0"]),
  (err) =>
    err instanceof RelayerValidationError &&
    err.code === "INVALID_XDR" &&
    err.diagnostics?.field === "auth[0]" &&
    err.diagnostics?.decoderSdk === "@stellar/stellar-sdk@17.5.0"
);

// 3. Test compiled dist/src/server.js /api/testnet/relayer endpoint
const serverHandle = await createBackendServer(cfg, { port: 0 });
try {
  const badAuthRes = await fetch(`${serverHandle.url}/api/testnet/relayer`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ func: funcB64, auth: ["bad-auth"] }),
  });
  assert.equal(badAuthRes.status, 400);
  const badBody = await badAuthRes.json();
  assert.equal(badBody.errorCode, "INVALID_XDR");
  assert.equal(badBody.diagnostics?.field, "auth[0]");
  assert.equal(badBody.diagnostics?.decoderSdk, "@stellar/stellar-sdk@17.5.0");

  // Valid canonical base64 XDR passes XDR decoding & validation (no INVALID_XDR)
  const validXdrRes = await fetch(`${serverHandle.url}/api/testnet/relayer`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ func: funcB64, auth: [authB64] }),
  });
  const validBody = await validXdrRes.json();
  assert.notEqual(validBody.errorCode, "INVALID_XDR");
} finally {
  await serverHandle.close();
}

console.log("COMPILED_DIST_XDR_REGRESSION_PASS");
