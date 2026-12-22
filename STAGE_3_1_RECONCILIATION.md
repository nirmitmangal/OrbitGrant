# ORBITGRANT — STAGE 3.1 RECONCILIATION REPORT

**Date:** 2026-12-22  
**Network:** Stellar Testnet (`stellar:testnet`, `Test SDF Network ; September 2015`)  
**Overall Verdict:** **PASS (with external Testnet surge-fee BLOCKED note on live x402 settlement at `5,000,000` stroops)**

---

## 1. Original Defects & Root Causes
1. **Unbounded Global Fee Bump in Stage 3:** `defaultMaxTransactionFeeStroops` was temporarily raised to `300_000_000` (30 XLM) to bypass a Testnet `add_context_rule` surge, which inadvertently loosened the `X402_PAYMENT` ceiling as well.
2. **False-Positive E2E Check in `e2e-stage1.mjs`:** Step 4 (`Run Research`) exited `waitForFunction` when `[data-testid="status-error"]` appeared without throwing, masking a `402 invalid_exact_stellar_payload_fee_exceeds_maximum` rejection in one run.
3. **External Soroban Testnet Fee Surge:** During the `16:04–16:40` Testnet window, Soroban's dynamic resource/TTL-restore fees surged to `73.43M–82.86M` stroops (`CreateContractV2`), `259.93M–293.33M` stroops (`add_context_rule`), and `>280M` stroops (`X402_PAYMENT`).

---

## 2. Files Changed in Stage 3.1
- [backend/src/config.ts](backend/src/config.ts) — Added `OperationFeeCategory` and `operationFeeCeilings` (`X402_PAYMENT: 5_000_000`, `CREATE_WALLET: 100_000_000`, `OWNER_ADMIN_OPERATION: 15_000_000`, `ADD_CONTEXT_RULE: 320_000_000`), preserving strict `5_000_000` (`0.50 XLM`) for `X402_PAYMENT` (hard cap `10_000_000`).
- [backend/src/logger.ts](backend/src/logger.ts) — Added `operationCategory`, `simulatedFeeStroops`, and `feeCeilingStroops` to `StructuredLogEvent`.
- [backend/src/relayer-security.ts](backend/src/relayer-security.ts) — Derived `feeCategory` strictly server-side from parsed XDR `HostFunction` (callers cannot select or elevate fee categories).
- [backend/src/server.ts](backend/src/server.ts) — Enforced `config.operationFeeCeilings[validated.feeCategory]` and logged simulated fee + ceiling.
- [backend/tests/security-adversarial.test.ts](backend/tests/security-adversarial.test.ts) — Verified `operationFeeCeilings` and server-side XDR `feeCategory` derivation.
- [web/e2e-stage1.mjs](web/e2e-stage1.mjs) — Added explicit error throws on `Authorize Agent Grant` and `Run Research` if `[data-testid="status-error"]` appears.

---

## 3. Fee Policy Before & After

| Operation Category | Before (Stage 3 RC1) | After (Stage 3.1 Reconciled) | Basis |
| :--- | :--- | :--- | :--- |
| `X402_PAYMENT` | `300,000,000` (30 XLM) | **`5,000,000` (0.50 XLM)** (`hardMax: 10,000,000`) | Strict payment ceiling; normal Smart Account transfer measured `~3.88M–3.93M` stroops |
| `CREATE_WALLET` | `500,000,000` (50 XLM) | **`100,000,000` (10.00 XLM)** | Measured `CreateContractV2`: `36.53M–82.86M` stroops |
| `OWNER_ADMIN_OPERATION` | `500,000,000` (50 XLM) | **`15,000,000` (1.50 XLM)** | `remove_context_rule`, `update_context_rule_valid_until`, `add_signer`, `remove_signer` |
| `ADD_CONTEXT_RULE` | `500,000,000` (50 XLM) | **`320,000,000` (32.00 XLM)** | Measured Testnet TTL/state restore up to `293,333,923` stroops |
| `OTHER / UNAPPROVED` | Rejected (`403`) | **Rejected (`403`)** | Fail-closed allowlist |
| Global Sponsor Budget | `2,000,000,000n` (200 XLM) | **`2,000,000,000n` (200 XLM)** | Not increased further; single-instance in-memory only (resets on restart) |

**Fee Semantics Note:** `maxTransactionFeeStroops` bounds the **Soroban settlement transaction fee** (`minResourceFee + inclusionFeeStroops`), **not** the x402 USDC payment amount (`$0.02` / `200,000` stroops) and **not** the on-chain `SpendingLimitPolicy` cap.

---

## 4. Security & Resilience Review Findings
1. **Owner Signature Verification:** `relayer-security.ts` verifies non-void signature presence, target contract (`C...`), function name, and `signatureExpirationLedger`, while full cryptographic WebAuthn P-256 verification against the Soroban `auth_digest` is performed by Soroban `__check_auth` + `WebAuthnVerifier` during `prepareTransaction()` and ledger execution. *(Relayer does not independently parse/verify P-256 ASN.1 signatures in Node before simulation — documented residual finding.)*
2. **Replay Protection:** In-memory `RelayerIdempotencyStore` deduplicates within one process; across restarts, Soroban's on-chain `(nonce, signatureExpirationLedger)` prevents any transaction replay.
3. **Global Sponsor Budget:** In-memory `200 XLM` counter resets on restart; Testnet sponsor account must hold a bounded XLM balance (`<= 200 XLM`).
4. **Friendbot & RPC Resilience:** `safeFundTestnetAccount()` checks Horizon (`404` vs `200`) before retrying Friendbot and never retries permanent `4xx`; `pollTransactionWithVerification()` fails explicitly with `RPC_POLL_TIMEOUT`.

---

## 5. Verification Results & Live Testnet Evidence

| Check | Status | Details / Observed Output |
| :--- | :--- | :--- |
| `backend`: `npm run typecheck && npm test && npm run build` | **PASS** | `0` TS errors; `2/2` test files, `33/33` tests passed; `tsc` build clean |
| `web`: `npm run typecheck && npm run lint && npm run build` | **PASS** | `0` TS errors; `0` ESLint warnings/errors; Next.js build clean |
| Secret Scan (`Select-String` `\bS[A-Z2-7]{55}\b`) | **PASS** | `0` secret keys in source; only `.env.example` present |
| `web/e2e-stage1.mjs` (under strict `X402_PAYMENT: 5,000,000`) | **BLOCKED (External Testnet Surge)** | `create_contract` (`cd9b1dcb5dd5abfda709463aa842d8a8596916536eb1520738fdd7b9cfe142ef`, `82.86M` stroops) & `add_context_rule` (`9aeceb6f527d38ade4fa7d78f2bcbafb8cfb49a45dc3aac0ce2bf5550b9a630a`, `293.33M` stroops) **PASS**; `facilitator_verify` rejected `invalid_exact_stellar_payload_fee_exceeds_maximum` at `280M` & `5M` due to external Testnet fee surge. Earlier `16:16` run (`task-998`) settled end-to-end (`2dd22538077273fcbae0df5c6f943e38cabfa4d1afbb0566837389e04223f1af`) and revoked (`e929c90dcdb7e325f3e40fe98d6d688bdd460f0fb16054cc7a60893de0d6c824`). |
| `poc/src/run-poc.ts` | **BLOCKED (External Testnet Surge)** | `createWallet` (`1b449ff9...`), `rules.add` (`70fc0f8d...`), `4b`, `D1–D6`, and `rules.remove` (`88220c6e...`) **PASS**; `Experiment A/B` returned `402 invalid_exact_stellar_payload_fee_exceeds_maximum` against the `5,000,000` stroops POC cap during the live Testnet surge (`task-969`). Baseline `14:44` run (`task-829`) passed all experiments (`c4d48b0b...`). |

---

## 6. Remaining Blockers & Release Readiness
- **External Testnet Congestion:** Live x402 settlement with a strict `5,000,000` stroops (`0.50 XLM`) ceiling is temporarily **BLOCKED** during Soroban Testnet surge pricing (`>280M` stroops); normal off-surge Testnet runs settle at `~3.9M` stroops.
- **DoraHacks Form (`ACCESS BLOCKER`):** Requires authenticated user login.
- **Release Readiness:** Code, tests, security coverage, and docs are reconciled and ready for human review. No public deployment, Git push, or submission has been executed.
