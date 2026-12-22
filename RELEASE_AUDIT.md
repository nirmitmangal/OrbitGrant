# ORBITGRANT — STAGE 3 RELEASE AUDIT & APPROVAL GATE

**Release Candidate:** Stage 3 RC1 (`stellar:testnet` only)  
**Date:** 2026-12-22  
**Status:** READY FOR RELEASE APPROVAL (No public repo push, no public deployment, no official submission executed)

---

## 1. Release Candidate Checklist

- [x] **Release Freeze & Repo Audit:** No `.git` repository initialized yet; no uncommitted secret `.env` files; optional features frozen.
- [x] **Security Coverage (`STAGE_3_SECURITY_COVERAGE.md`):** All 26 Stage 2 adversarial scenarios mapped and `PASS`.
- [x] **Deployment Architecture (`DEPLOYMENT_ARCHITECTURE.md`):** Single-instance persistent backend + stateless Next.js 15 frontend documented.
- [x] **Application Hardening:**
  - `GET /api/ready` readiness endpoint (5s Soroban RPC `getLatestLedger()` check, `503` on failure, zero secrets).
  - Explicit `app.set("trust proxy", process.env.TRUST_PROXY === "1" ? 1 : false)`.
  - API security headers (`X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `Cache-Control: no-store`).
  - Graceful `SIGINT`/`SIGTERM` shutdown in `backend/src/index.ts`.
  - Next.js `Content-Security-Policy` + security headers in `web/next.config.ts` (including `'wasm-unsafe-eval'` and `worker-src 'self' blob:` for `smart-account-kit`).
- [x] **Clean-Clone Verification:** Copied repo excluding `node_modules`, `.next`, `dist` to `%TEMP%\orbitgrant-clean-clone`; `npm run install:all` (227 backend + 368 web packages), `npm test` (`33/33` backend tests + web typecheck + web lint), and `npm run build` all exited `0`. Temp clone removed after verification.
- [x] **Judge Documentation:** `README.md`, `DEMO_SCRIPT.md`, `JUDGE_QA.md`, `SUBMISSION_FIELD_MAP.md` (authenticated DoraHacks form fields honestly marked `ACCESS BLOCKER`), and Mermaid architecture/sequence/security-boundary diagrams.

---

## 2. Final Verification Outputs

- **Backend (`d:\ORBITGRANT\backend`):** `tsc --noEmit` PASS, `vitest run` PASS (`2/2` files, `33/33` tests), `tsc` build PASS.
- **Frontend (`d:\ORBITGRANT\web`):** `tsc --noEmit` PASS, `next lint` PASS (0 warnings/errors), `next build` PASS.
- **Live Browser E2E (`d:\ORBITGRANT\web\e2e-stage1.mjs`):** PASS (`ALL STAGE 1.8 DARK MODE & E2E CHECKS PASSED!`)
  - Smart Account: `CCOWVFY7GBDY4K3OA5YP2S2ZB4LI27AANFLBYQGUUUQDOHS7JVM3IW5Q`
  - `create_contract`: `cf72b47bd5f0209e056d641f22362c4261e0d7be2edbe1dc839abbeb0e7f261e`
  - `add_context_rule`: `deb657dacc2e8b8250881dba0452cdda3fcee9be68837bf1278137e1c8636dfd`
  - `facilitator_settle` (`$0.02 USDC`): `2dd22538077273fcbae0df5c6f943e38cabfa4d1afbb0566837389e04223f1af`
  - `remove_context_rule`: `e929c90dcdb7e325f3e40fe98d6d688bdd460f0fb16054cc7a60893de0d6c824`
  - Persistent storage: `{"ls":["orbitgrant-theme"],"ss":[]}` (zero agent secrets persisted)
- **Stage 0 POC (`d:\ORBITGRANT\poc\src\run-poc.ts`):** Baseline `14:44` run passed all experiments; latest `16:04` run was **BLOCKED** on `Experiment A/B` by external Soroban Testnet surge fees exceeding the `5,000,000` stroops POC cap (`invalid_exact_stellar_payload_fee_exceeds_maximum`).
- **Operation-Specific Fee Policy (Stage 3.1):** `X402_PAYMENT: 5,000,000` stroops (`0.50 XLM`, hard cap `10,000,000`), `CREATE_WALLET: 100,000,000` (`10 XLM`), `OWNER_ADMIN_OPERATION: 15,000,000` (`1.5 XLM`), `ADD_CONTEXT_RULE: 320,000,000` (`32 XLM`), global sponsor budget `2,000,000,000n` (`200 XLM` single-instance in-memory). See [STAGE_3_1_RECONCILIATION.md](STAGE_3_1_RECONCILIATION.md).
- **Secret Scan:** `0` Stellar secret keys (`S[A-Z2-7]{55}`) in source; only `.env.example` present.

---

## 3. Phase 12 — Public Release Approval Gate (Pre-Approval Specification)

*(No public deployment, Git push, or submission has been performed.)*

1. **Hosting Providers:**
   - Frontend (`web/`): **Vercel** (Next.js 15 App Router, Hobby tier)
   - Backend (`backend/`): **Railway** or **Fly.io** (single persistent Node.js 22 container — **never** multi-instance serverless)
2. **Required Services:**
   - `web` Next.js service + `backend` Express service (1 machine) + external Stellar Testnet RPC (`soroban-testnet.stellar.org`) & Horizon (`horizon-testnet.stellar.org`). No database required.
3. **Expected Costs:**
   - Vercel Hobby: \$0/mo. Fly.io/Railway free/starter trial or ~\$5/mo for 1 small always-on container (requires user confirmation before provisioning). Stellar Testnet XLM/USDC: \$0 (Friendbot).
4. **Environment Variable Names (no secret values):**
   - Backend: `HOST`, `PORT`, `TRUST_PROXY`, `ALLOWED_ORIGIN`, `STELLAR_NETWORK`, `STELLAR_RPC_URL`, `STELLAR_HORIZON_URL`, `FACILITATOR_SECRET_KEY`, `PAYEE_PUBLIC_KEY`, `MAX_TRANSACTION_FEE_STROOPS`
   - Frontend: `NEXT_PUBLIC_BACKEND_URL`, `NEXT_PUBLIC_STELLAR_RPC_URL`, `NEXT_PUBLIC_STELLAR_NETWORK_PASSPHRASE`, `NEXT_PUBLIC_ACCOUNT_WASM_HASH`, `NEXT_PUBLIC_WEBAUTHN_VERIFIER_ADDRESS`, `NEXT_PUBLIC_ED25519_VERIFIER_ADDRESS`, `NEXT_PUBLIC_SPENDING_LIMIT_POLICY_ADDRESS`, `NEXT_PUBLIC_USDC_CONTRACT_ID`
5. **Domains / URLs:**
   - Frontend: `https://<project>.vercel.app` (WebAuthn RP ID automatically binds to hostname)
   - Backend: `https://<service>.up.railway.app` (or `.fly.dev`), matched in `ALLOWED_ORIGIN` and `NEXT_PUBLIC_BACKEND_URL`
6. **Security Configuration:**
   - `TRUST_PROXY=1` on backend behind platform TLS proxy; strict `ALLOWED_ORIGIN`; CSP + `X-Frame-Options: DENY` + `X-Content-Type-Options: nosniff`; `FACILITATOR_SECRET_KEY` strictly in backend secrets manager.
7. **Sponsor Wallet Budget:**
   - Funded with bounded Testnet XLM (`<= 200 XLM`), matching `maxGlobalSponsorStroops: 2_000_000_000n`.
8. **Deployment & Rollback Plan:**
   - Deploy backend first -> verify `GET /api/health` and `GET /api/ready` -> deploy frontend with `NEXT_PUBLIC_BACKEND_URL` -> run smoke test. Rollback via Vercel instant deployment promotion / Railway previous container image.

---

## 4. Unresolved Blockers
- **DoraHacks Authenticated Submission Form (`ACCESS BLOCKER`):** Exact character limits and dropdown options on the DoraHacks "Submit BUIDL" form require user login.
- **Public Repo & Live URL:** Pending explicit user approval to initialize Git, push to a public repository, and deploy.
