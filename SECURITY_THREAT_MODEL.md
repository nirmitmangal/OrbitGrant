# ORBITGRANT — SECURITY THREAT MODEL (STAGE 2)

**Scope:** OrbitGrant Stage 2 (Stellar Testnet only — Next.js frontend, Express backend/relayer/facilitator, Stellar Smart Account Protocol 27 contracts, `@x402/stellar@2.34.0`).

---

## A. Relayer Abuse (`POST /api/testnet/relayer`)

| Threat | Attack Surface | Impact | Mitigation | Verification Test | Residual Risk |
|---|---|---|---|---|---|
| Unauthorized transaction sponsorship | Unauthenticated `POST /api/testnet/relayer` | Sponsor XLM drained | Validate embedded Soroban `auth` signatures & simulate on Soroban RPC before sponsor signing | Adversarial #1, #15, #16 | Low (Testnet-only; shared rate limit needed for multi-instance) |
| Arbitrary contract invocation | Relayer `{ func, auth }` | Sponsor executes arbitrary Soroban calls | Strict `HostFunction` allowlist: `CreateContract` (`accountWasmHash` only) or `InvokeContract` (`add_context_rule`, `remove_context_rule`, `update_context_rule_valid_until`, `add_signer`, `remove_signer` on `C...` account only); reject `xdr` fee-bump mode | Adversarial #7, #8 | Low |
| Excessive fee sponsorship | High-resource Soroban tx | Sponsor XLM exhaustion | Enforce `maxTransactionFeeStroops` ceiling pre-signing + global sponsor spend cap | Adversarial #9, #14 | Low |
| Repeated / flooded submissions | HTTP flood on relayer | DoS & sponsor drain | Layered in-memory rate limiter (per-IP, per-wallet, per-op, max concurrent) | Adversarial #12 | Medium (single-instance in-memory) |
| Transaction replay | Re-submitting signed `{ func, auth }` | Duplicate state mutation or error noise | Canonical SHA-256 operation digest idempotency cache + `(account, nonce)` replay tracker | Adversarial #3, #13 | Low |
| Expired / altered XDR | Stale `signatureExpirationLedger` or tampered `func` | Replay of old auth or signature mismatch | Enforce `expiration > latestLedger` & `<= latestLedger + 1000` + pre-sign RPC simulation | Adversarial #2, #4, #10 | Low |
| Cross-origin abuse | Browser CSRF / CORS | Unauthorized cross-site requests | Narrow CORS origin allowlist (`localhost:3000`, `127.0.0.1:3000`) + `1mb` body limit + 30s timeout | Adversarial #11 | Low |

## B. Smart Account & Authorization

| Threat | Attack Surface | Impact | Mitigation | Verification Test | Residual Risk |
|---|---|---|---|---|---|
| Agent performing admin action | `signAuthEntryWithSigners` on `rules.remove` | Agent escalates or revokes owner | `SmartAccountKit` refuses wallet mutations on generic path; relayer & on-chain `__check_auth` require Owner Passkey Rule `#0` | Adversarial #17 | Low |
| Spending-limit / expiry bypass | Over-limit or expired x402 payment | Unauthorized USDC drain | On-chain `SpendingLimitPolicy` & `valid_until` enforced in `__check_auth` | Adversarial #18, #19, #20 | Low |
| Owner recovery lockout | Removing last owner rule | Permanent account brick | UI & `rules.remove` guard verify Owner Rule `#0` exists before removal | Stage 1/2 E2E | Low |
| Recipient allowlist expectation | `SpendingLimitPolicy` | Agent pays arbitrary recipient within USDC cap | **Documented Limitation:** Installed `SpendingLimitPolicy` caps USDC volume only, not `to` address | Adversarial #20, Docs | Known Limitation |

## C. x402 Facilitator (`PolicyAwareStellarScheme`)

| Threat | Attack Surface | Impact | Mitigation | Verification Test | Residual Risk |
|---|---|---|---|---|---|
| Wrong USDC asset / payer / payee / amount | Manipulated `transfer` event or requirements | Spoofed payment | `filterAndValidateSimulationEvents` fails closed on wrong asset, from, to, amount, duplicates, or missing transfer | Adversarial #21–24 | Low |
| Unsuccessful diagnostic event | Failed inner contract call | False positive settlement | Ignore `inSuccessfulContractCall === false`; require 1 successful USDC `transfer` | Adversarial #4 (Stage 1) | Low |
| Malformed XDR / wrong network | Crafted `PAYMENT-SIGNATURE` | Parser crash or wrong-chain settle | `zod` schema validation + `stellar:testnet` network lock | Adversarial #5, #10 | Low |

## D. Application, Secrets & Resilience

| Threat | Attack Surface | Impact | Mitigation | Verification Test | Residual Risk |
|---|---|---|---|---|---|
| Private key / secret leakage | Logs, `localStorage`, `sessionStorage`, API responses | Key compromise | Agent Ed25519 key in React memory only; sponsor key backend-only; structured log redaction | Secret scan + E2E storage check | Low |
| Ambiguous Friendbot / RPC timeout | Network blip during `fundTestnetAccountIfNeeded` or `pollTransaction` | Duplicate funding or false failure | Check Horizon account state before Friendbot retry; bounded attempts + backoff | Adversarial #25, #26 | Low |
