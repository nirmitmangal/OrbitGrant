# ORBITGRANT — API CONTRACTS (STAGE 1)

Base URL: `http://127.0.0.1:4000`  
CORS: Restricted to `ALLOWED_ORIGIN` (default `http://localhost:3000`).  
Request Body Limit: `256kb` (`413 Payload Too Large` above limit). Request Timeout: `30_000ms`.  
Secrets: Facilitator/sponsor secret key (`FACILITATOR_SECRET_KEY`) is server-side only, never returned, and scrubbed from structured logs (`[REDACTED_STELLAR_SECRET]`).

## 1. `GET /api/health`
Returns service liveness and Testnet configuration status.
- **Response `200`:**
  ```json
  {
    "ok": true,
    "network": "stellar:testnet",
    "facilitatorReady": true,
    "timestamp": "2026-12-21T13:20:00.000Z"
  }
  ```

## 2. `GET /api/network`
Returns public Stellar Testnet contract addresses and fee ceiling configuration (no secrets).
- **Response `200`:**
  ```json
  {
    "network": "stellar:testnet",
    "networkPassphrase": "Test SDF Network ; September 2015",
    "rpcUrl": "https://soroban-testnet.stellar.org",
    "usdcContractId": "CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA",
    "spendingLimitPolicyAddress": "CABXBYJNZ7IUW4G3D6BND5YCAQF3ASSDMDAOKQQ63UYFSO7WUU2TIP5G",
    "ed25519VerifierAddress": "CAAVTMCBXEIBPR64EAASKFXERVPYFZA2JYP5A3BG6PESWEFUJX5IHKN4",
    "webauthnVerifierAddress": "CC7EKIHQP3TN4CARQDND6CEOY2UXLWWC2X5GHTD5NLAT7BG5GPZIOM3F",
    "accountWasmHash": "1b5f4534a76322da2ad7c745f6900857a6802b0ca79850c35a03561df997785a",
    "maxTransactionFeeStroops": 5000000,
    "areFeesSponsored": true
  }
  ```

## 3. `GET /api/facilitator/supported`
Delegates to `x402Facilitator.getSupported()`.
- **Response `200`:** `{ "kinds": [...], "extensions": [...], "signers": { "stellar:*": ["G..."] } }`

## 4. `POST /api/facilitator/verify`
Validates an x402 `paymentPayload` + `paymentRequirements` using `PolicyAwareStellarScheme`.
- **Request Body:** `{ "paymentPayload": PaymentPayload, "paymentRequirements": PaymentRequirements }`
- **Response `200`:** `{ "isValid": true, "payer": "C..." }` or `{ "isValid": false, "invalidReason": "...", "payer": "..." }`
- **Response `400`:** `{ "error": "Invalid verify request body" }`

## 5. `POST /api/facilitator/settle`
Independently re-verifies and submits the sponsored Soroban transaction to Stellar Testnet.
- **Request Body:** `{ "paymentPayload": PaymentPayload, "paymentRequirements": PaymentRequirements }`
- **Response `200`:** `{ "success": true, "payer": "C...", "transaction": "<64-hex-hash>", "network": "stellar:testnet" }` (or `{ "success": false, "errorReason": "..." }`)

## 6. `GET /api/research/report?query=...`
Protected by `@x402/express` `paymentMiddleware` (`scheme: "exact"`, `price: "$0.02"`, `network: "stellar:testnet"`).
- **Unpaid Response `402`:** `PAYMENT-REQUIRED` header with x402 v2 requirements.
- **Paid Response `200`:** `PAYMENT-RESPONSE` header (base64 settlement receipt) + JSON body:
  ```json
  {
    "ok": true,
    "dataSource": "LIVE",
    "reportId": "ORBIT-RES-...",
    "query": "...",
    "summary": "...",
    "findings": ["..."],
    "priceUsdc": "0.02",
    "settledAt": "2026-12-21T13:20:00.000Z"
  }
  ```

## 7. `POST /api/testnet/relayer` (Stage 2 Hardened)
Sponsors Stellar Testnet fees for Smart Account wallet deployment and owner-authorized administrative operations.
- **Authorization & XDR Validation (`validateRelayerOperation`):**
  - Raw `{ "xdr": "..." }` fee-bump mode is **disabled** (`403 UNAPPROVED_MODE`).
  - Accepts only `{ "func": "<base64 HostFunction>", "auth": ["<base64 SorobanAuthorizationEntry>", ...] }`.
  - Allows only `CreateContract`/`CreateContractV2` matching `TESTNET_DEFAULTS.accountWasmHash` OR `InvokeContract` on a `C...` Smart Account for `ALLOWED_ADMIN_FUNCTIONS` (`add_context_rule`, `remove_context_rule`, `update_context_rule_valid_until`, `add_signer`, `remove_signer`).
  - Rejects direct calls to shared USDC, `SpendingLimitPolicy`, `Ed25519Verifier`, or `WebAuthnVerifier` contracts (`403 FORBIDDEN_TARGET_CONTRACT`).
  - Requires a non-void owner signature, matching target contract + function name, and valid `signatureExpirationLedger` within `[currentLedger + 1, currentLedger + 1200]`.
  - Simulates via Soroban RPC `prepareTransaction` before sponsor signing and enforces server-derived operation-specific Testnet fee ceilings (`CREATE_WALLET`: `100,000,000` stroops, `OWNER_ADMIN_OPERATION`: `15,000,000` stroops, `ADD_CONTEXT_RULE`: `320,000,000` stroops; x402 payments remain strictly capped at `5,000,000` stroops).
- **Rate Limiting & Idempotency:**
  - `LayeredRateLimiter`: per-client (`30/min`), per-wallet (`12/min`), per-operation (`create_wallet: 6/min`, `admin_op: 10/min`), `maxConcurrent: 4`, `maxGlobalSponsorStroops: 2_000_000_000n` (200 XLM single-instance in-memory budget).
  - `RelayerIdempotencyStore`: deduplicates identical `operationDigest` retries (returning cached confirmed hash) and rejects `(wallet, nonce)` replay with altered payload (`409`).
- **Errors:** Consistent JSON `{ "success": false, "error": "...", "errorCode": "..." }` with status `400`, `401`, `403`, `409`, `413`, `429`, or `502`.
