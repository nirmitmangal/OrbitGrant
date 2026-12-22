# ORBITGRANT — STAGE 3 SECURITY COVERAGE

## Phase 1 Architectural Security Verification

### A. Owner Signature Authentication
- **Relayer Validation (`backend/src/relayer-security.ts`):** `validateRelayerOperation()` parses `HostFunction` and `SorobanAuthorizationEntry` XDR via `@x402/stellar`'s bundled `@stellar/stellar-sdk@17.5.0`. It verifies:
  1. At least one `SorobanAuthorizationEntry` exists.
  2. For `InvokeContract`, an entry matches `targetContract` (`C...`) and `functionName`, has a non-void signature (`signature !== "scvVoid"`), and `signatureExpirationLedger` is within `(currentLedger, currentLedger + 1200]`.
  3. **Cryptographic Signature & Payload Digest Verification:** The relayer never signs as an account owner; it only fee-sponsors. Full WebAuthn P-256 signature verification against the Soroban authorization digest (which binds `networkPassphrase`, `contractAddress`, `functionName`, `args`, `nonce`, and `signatureExpirationLedger`) is enforced by the Smart Account contract's `__check_auth` + `WebAuthnVerifier` during `rpcServer.prepareTransaction()` simulation and on-chain execution. Altering any parameter after signing causes `HostError: Error(Auth, InvalidAction)` on-chain.

### B. Smart Account Identity
- `CreateContract` / `CreateContractV2` is restricted exclusively to `TESTNET_DEFAULTS.accountWasmHash` (`1b5f4534a76322da2ad7c745f6900857a6802b0ca79850c35a03561df997785a`).
- `InvokeContract` is restricted to `C...` addresses, explicitly rejects shared contracts (`usdcContractId`, `spendingLimitPolicyAddress`, `ed25519VerifierAddress`, `webauthnVerifierAddress`), and allows only `ALLOWED_ADMIN_FUNCTIONS` (`add_context_rule`, `remove_context_rule`, `update_context_rule_valid_until`, `add_signer`, `remove_signer`).

### C. Replay and Idempotency
- **In-Memory Layer (`RelayerIdempotencyStore`):** Deduplicates identical `operationDigest` retries (returning the cached tx hash) and rejects `(wallet, nonce)` reuse with altered payloads during a single process lifetime.
- **Durable On-Chain Layer:** Across process restarts or memory resets, Stellar Soroban's per-address `(nonce, signatureExpirationLedger)` storage in the ledger prevents any `SorobanAuthorizationEntry` from being replayed on-chain.

### D. Sponsor Budget
- `LayeredRateLimiter` caps single-instance sponsor expenditure at `100_000_000n` stroops (`10 XLM`) and per-tx fees at `5_000_000` stroops (`0.50 XLM`).
- **Restart Backstop:** Because the in-memory counter resets on restart, the Testnet sponsor account itself must be funded with a strictly bounded Testnet XLM balance (e.g., `<= 100 XLM`) and never auto-refilled from a high-balance treasury.

### E. Rate Limiting & Proxy Trust
- `app.set("trust proxy", process.env.TRUST_PROXY === "1" ? 1 : false)` ensures `req.ip` ignores spoofed `X-Forwarded-For` headers by default and only trusts 1 hop when explicitly configured behind a reverse proxy.

---

## Stage 2 Adversarial Test Matrix (26 Scenarios)

| # | Scenario | Test Location | Classification |
| :--- | :--- | :--- | :--- |
| 1 | Unauthorized relayer request (raw `xdr` / empty `auth`) | `security-adversarial.test.ts` #1 | **PASS** |
| 2 | Expired request authorization | `security-adversarial.test.ts` #2 & #19 | **PASS** |
| 3 | Replayed request (`operationDigest` & `(wallet, nonce)`) | `security-adversarial.test.ts` #3 | **PASS** |
| 4 | Altered transaction / function mismatch after signing | `security-adversarial.test.ts` #4 | **PASS** |
| 5 | Wrong network (`stellar:pubnet` / `stellar:futurenet`) | `security-adversarial.test.ts` #5 + `run-poc.ts` D3 | **PASS** |
| 6 | Wrong account (`C...` address mismatch) | `security-adversarial.test.ts` #6 | **PASS** |
| 7 | Unapproved operation (`transfer`, `upgrade_wasm`, `set_admin`, `burn`) | `security-adversarial.test.ts` #7 & #17 | **PASS** |
| 8 | Wrong contract (shared USDC/policy/verifier or rogue WASM hash) | `security-adversarial.test.ts` #8 | **PASS** |
| 9 | Excessive transaction fee (`> maxTransactionFeeStroops`) | `facilitator.test.ts` + `security-adversarial.test.ts` #9 | **PASS** |
| 10 | Malformed transaction XDR (`400 INVALID_XDR`) | `security-adversarial.test.ts` #10 | **PASS** |
| 11 | Oversized payload (`>256kb` -> `413`) | `security-adversarial.test.ts` #11 | **PASS** |
| 12 | Rate-limit exhaustion (per-client / per-wallet) | `security-adversarial.test.ts` #12 | **PASS** |
| 13 | Concurrent duplicate requests & `maxConcurrent` | `security-adversarial.test.ts` #13 | **PASS** |
| 14 | Sponsor balance budget protection | `security-adversarial.test.ts` #9 & #14 | **PASS** |
| 15 | Missing owner signature (`scvVoid`) | `security-adversarial.test.ts` #15 & #16 | **PASS** |
| 16 | Invalid owner / agent signature | `run-poc.ts` D2 (live `HostError: Error(Auth, InvalidAction)`) | **PASS** |
| 17 | Agent attempting admin action | `run-poc.ts` 4b + `security-adversarial.test.ts` #7 | **PASS** |
| 18 | Revoked agent | `e2e-stage1.mjs` + `run-poc.ts` Experiment C | **PASS** |
| 19 | Expired agent grant | `security-adversarial.test.ts` #2 + `run-poc.ts` D1 | **PASS** |
| 20 | Over-limit payment | `e2e-stage1.mjs` + `run-poc.ts` Experiment B | **PASS** |
| 21 | Wrong asset transfer | `facilitator.test.ts` + `security-adversarial.test.ts` #21 | **PASS** |
| 22 | Wrong payee | `facilitator.test.ts` + `security-adversarial.test.ts` #22 | **PASS** |
| 23 | Wrong amount | `facilitator.test.ts` + `security-adversarial.test.ts` #23 | **PASS** |
| 24 | Duplicate transfer event | `facilitator.test.ts` + `security-adversarial.test.ts` #24 | **PASS** |
| 25 | RPC timeout after successful submission | `security-adversarial.test.ts` #25 (`RPC_POLL_TIMEOUT`) | **PASS** |
| 26 | Ambiguous Friendbot funding result | `security-adversarial.test.ts` #26 (Horizon `404` pre-check) | **PASS** |
