# ORBITGRANT — STAGE 2 SECURITY AUDIT & RELIABILITY REPORT

**Network:** Stellar Testnet (`stellar:testnet`, `Test SDF Network ; September 2015`)  
**Status:** PASS (within documented local single-instance & Testnet scope)

---

## 1. Security Hardening Implemented

1. **Testnet Relayer Cryptographic & XDR Validation (`backend/src/relayer-security.ts`, `backend/src/server.ts`):**
   - Disabled raw `{ "xdr": "..." }` fee-bump mode (`403 UNAPPROVED_MODE`).
   - Enforced strict `{ "func": "<base64>", "auth": ["<base64>", ...] }` Soroban payload parsing via `@x402/stellar`'s bundled `@stellar/stellar-sdk@17.5.0` (with `xdrType()` / `xdrProp()` handling both v14 and v17 XDR representations).
   - Restricted `CreateContract` / `CreateContractV2` exclusively to `TESTNET_DEFAULTS.accountWasmHash` (`1b5f4534a76322da2ad7c745f6900857a6802b0ca79850c35a03561df997785a`).
   - Restricted `InvokeContract` exclusively to `C...` Smart Account contracts for `ALLOWED_ADMIN_FUNCTIONS` (`add_context_rule`, `remove_context_rule`, `update_context_rule_valid_until`, `add_signer`, `remove_signer`).
   - Blocked direct calls to shared USDC SAC, `SpendingLimitPolicy`, `Ed25519Verifier`, and `WebAuthnVerifier` contracts (`403 FORBIDDEN_TARGET_CONTRACT`).
   - Required non-void owner signature, matching target contract + function name, and bounded `signatureExpirationLedger` within `(currentLedger, currentLedger + 1200]`.
   - Enforced pre-signing Soroban RPC `prepareTransaction` simulation and rejected fee estimates above `maxTransactionFeeStroops` (`5,000,000` stroops).

2. **Layered Rate Limiting & Global Sponsor Budget (`backend/src/rate-limiter.ts`):**
   - `LayeredRateLimiter`: per-client (`30/min`), per-wallet (`12/min`), per-operation (`create_wallet: 6/min`, `admin_op: 10/min`, `facilitator_verify: 30/min`, `facilitator_settle: 15/min`), `maxConcurrent: 4`, and `maxGlobalSponsorStroops: 100_000_000n` (10 XLM Testnet sponsor ceiling).
   - Express JSON body limit reduced to `256kb` (`413` above limit) and `30,000ms` server timeout.

3. **Idempotency & Replay Protection (`backend/src/relayer-security.ts`):**
   - `RelayerIdempotencyStore` computes SHA-256 `operationDigest` over `networkPassphrase | func | auth`.
   - Identical confirmed retries return the cached `hash` without duplicate on-chain submission.
   - Concurrent in-flight duplicates return `409`; `(wallet, nonce)` reuse with an altered payload returns `409` (`reject_replay`).

4. **Facilitator & Network Guardrails (`backend/src/policy-aware-stellar-scheme.ts`, `backend/src/server.ts`):**
   - Preserved `filterAndValidateSimulationEvents()` fail-closed invariants (skips unsuccessful diagnostics and non-`transfer` policy events while rejecting wrong asset, wrong sender, wrong recipient, wrong amount, missing transfer, or duplicate transfers).
   - Added explicit `stellar:testnet` network check on `/api/facilitator/verify` and `/api/facilitator/settle` (`400` on `stellar:pubnet` or mismatched network).

5. **Friendbot & RPC Resilience (`backend/src/resilience.ts`, `backend/src/index.ts`):**
   - `safeFundTestnetAccount()` checks Horizon `/accounts/{publicKey}` (`404` vs `200`) before every Friendbot retry so ambiguous timeouts never double-fund, and fails fast without retry on permanent `4xx` responses.
   - `pollTransactionWithVerification()` enforces bounded polling and throws explicit `RPC_POLL_TIMEOUT` instead of returning fake success.

6. **Structured Redacted Logging (`backend/src/logger.ts`):**
   - `redactSecrets()` scrubs `S[A-Z2-7]{55}` patterns -> `[REDACTED_STELLAR_SECRET]`.
   - `truncateWalletId()` masks addresses (`CATV...EYKU`).

---

## 2. Integration Evidence Ledger (L0–L5)

| Capability | Evidence Level | Test / Verification | Result | Known Limitation | Next Action |
| :--- | :--- | :--- | :--- | :--- | :--- |
| Relayer XDR allowlist & auth validation | **L3** (Unit + Live E2E) | `security-adversarial.test.ts` + `e2e-stage1.mjs` | PASS (`33/33` backend tests; live `create_contract`, `add_context_rule`, `remove_context_rule`) | Validates embedded Soroban auth presence/expiry/target, relies on Soroban `__check_auth` for full WebAuthn P-256 sig check | Keep Testnet-only until external contract audit |
| Layered rate limiter & sponsor budget | **L2** (Unit + HTTP Integration) | `security-adversarial.test.ts` (#9, #11–#14) | PASS | In-memory single-instance store; does not share state across horizontal replicas | Replace with Redis/shared store before multi-instance deploy |
| Idempotency & nonce replay protection | **L2** (Unit) | `security-adversarial.test.ts` (#3, #13) | PASS | Bounded LRU (`1000` entries) in-memory | Persist in shared store for production |
| Policy-aware x402 facilitator (`@x402/stellar@2.34.0`) | **L4** (Live Testnet + Adversarial) | `facilitator.test.ts` (13) + `security-adversarial.test.ts` + `e2e-stage1.mjs` + `run-poc.ts` | PASS | Custom wrapper over `ExactStellarScheme` (`x402#4788`) | Track upstream `@x402/stellar` fix |
| Smart Account + `SpendingLimitPolicy` | **L4** (Live Testnet) | `e2e-stage1.mjs` + `run-poc.ts` | PASS | `SpendingLimitPolicy` enforces cumulative USDC cap per 720-ledger window, **not** recipient allowlisting | Documented honestly; do not claim payee allowlist |
| Friendbot & RPC resilience | **L2** (Mocked HTTP/RPC Unit) | `security-adversarial.test.ts` (#25, #26) | PASS | Tested with injected `fetchFn` & mock RPC poller | Monitor live Testnet Friendbot rate limits |
| Browser WebAuthn + Ephemeral Agent Key | **L4** (Live Chromium Virtual Authenticator) | `e2e-stage1.mjs` (`Storage keys: {"ls":["orbitgrant-theme"],"ss":[]}`) | PASS | Agent key is memory-only (cleared on reload by design) | Optional encrypted session key in future stage |
| Secret hygiene & log redaction | **L3** (Unit + Repo Scan) | `security-adversarial.test.ts` (#27) + PowerShell regex scan | PASS (`0` `S...` keys in `src/`, only `.env.example`) | Local scan only (external CI scanner e.g. Gitleaks not installed) | Add Gitleaks in GitHub Actions CI |

---

## 3. Observed Verification Outputs

- **Backend (`d:\ORBITGRANT\backend`):**
  - `npm run typecheck`: PASS (`0` errors)
  - `npm test`: PASS (`Test Files 2 passed (2)`, `Tests 33 passed (33)` — `tests/facilitator.test.ts` 13, `tests/security-adversarial.test.ts` 20)
  - `npm run build`: PASS
- **Frontend (`d:\ORBITGRANT\web`):**
  - `npm run typecheck`: PASS (`0` errors)
  - `npm run lint`: PASS (`No ESLint warnings or errors`)
  - `npm run build`: PASS (Route `/` 698 kB / 800 kB First Load JS)
- **Live Browser E2E (`d:\ORBITGRANT\web\e2e-stage1.mjs`):**
  - PASS (`ALL STAGE 1.8 DARK MODE & E2E CHECKS PASSED!`)
  - Smart Account: `CADPUQMJZYQZ6M6XHHLQEZB54PXM25P6HP4B3JH5ELIFIOJWHTGNCRV2`
  - `create_contract` tx: `333fec347fd32dfa896367f8ff5c4323b28a950ee47edca3752f7c5e9dcc3b08`
  - `add_context_rule` tx: `bbb223f73bd4a59066f5924ee0d3b2ef863351776a3321b1eeaf53774f65ee7b`
  - `facilitator_settle` tx: `4c63f6db9516e7008e25b9b484eba42f164875b1394806efb3cd95e182cb59e8`
  - `remove_context_rule` tx: `de9d8ea64d6b8b569022f332621d64bb522ea43ad9ce900c36a65197aeed8821`
- **Stage 0 POC Regression (`d:\ORBITGRANT\poc\src\run-poc.ts`):**
  - PASS (Smart Account `CDLCXYUUZD5EYV2SQRWH7SQCNW25HCK5S2IKRTLAZJH7ERA7KIGC5ITL`, settlement `c4d48b0b6ca0e511d03a08da9434d36bd8fd506d5f14236ff790c0ed6322ed50`, revocation `465a42914b39ae6eeefb6720860c16b2b65f68c56173259c8a25ce242736e61f`, D1–D6 failures verified).
- **Secret Scan:**
  - `Select-String` for `\bS[A-Z2-7]{55}\b` across `backend\src`, `web\src`, `poc\src`: `0` matches. Only `.env*` file present: `D:\ORBITGRANT\.env.example`.

---

## 4. Residual Risks & Unverified Items

1. **In-Memory Rate Limiter & Idempotency:** Single-instance only; not suitable for multi-instance horizontal scaling without a shared Redis/KV store.
2. **Recipient Allowlisting:** `SpendingLimitPolicy` enforces cumulative USDC caps over 720 ledgers, not payee allowlists.
3. **Experimental Contract Audit Status:** `smart-account-kit@0.11.1` and its deployed Testnet contracts are not independently audited; remain on Stellar Testnet only.
4. **No Mainnet / No Public Deploy:** All checks remain strictly on Stellar Testnet (`localhost`/`127.0.0.1`), with no Git push or public deployment.
