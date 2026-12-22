# ORBITGRANT — RELEASE AND ROLLBACK PLAN

**Release Version:** `v1.0.0-rc1` (Stage 4 Release Candidate)  
**Git Commit:** `UNINITIALIZED` (no `.git` repository initialized yet; pending explicit user approval before `git init` and public push)  
**Network:** Stellar Testnet (`stellar:testnet`) only  

---

## 1. Hosting & Configuration
- **Frontend Host:** Vercel (Next.js 15 App Router, Hobby tier)
  - Required env vars (`web`): `NEXT_PUBLIC_BACKEND_URL`, `NEXT_PUBLIC_STELLAR_RPC_URL`, `NEXT_PUBLIC_STELLAR_NETWORK_PASSPHRASE`, `NEXT_PUBLIC_ACCOUNT_WASM_HASH`, `NEXT_PUBLIC_WEBAUTHN_VERIFIER_ADDRESS`, `NEXT_PUBLIC_ED25519_VERIFIER_ADDRESS`, `NEXT_PUBLIC_SPENDING_LIMIT_POLICY_ADDRESS`, `NEXT_PUBLIC_USDC_CONTRACT_ID`.
- **Backend Host:** Single persistent Node.js 22 container (Railway or Fly.io — **strictly 1 instance** because `LayeredRateLimiter`, `RelayerIdempotencyStore`, and `200 XLM` sponsor budget are in-memory).
  - Required env vars (`backend`): `HOST=0.0.0.0`, `PORT=4000`, `TRUST_PROXY=1`, `ALLOWED_ORIGIN=https://<vercel-domain>`, `STELLAR_NETWORK=stellar:testnet`, `STELLAR_RPC_URL=https://soroban-testnet.stellar.org`, `STELLAR_HORIZON_URL=https://horizon-testnet.stellar.org`, `FACILITATOR_SECRET_KEY=<secret>`, `PAYEE_PUBLIC_KEY=<G...>`, `MAX_TRANSACTION_FEE_STROOPS=5000000`.
- **Sponsor Account Balance Check:** Verify Testnet sponsor G-account holds `<= 200 XLM` before enabling public traffic.
- **Health & Readiness Checks:**
  - `GET /api/health` -> `200 { ok: true, network: "stellar:testnet", facilitatorReady: true }`
  - `GET /api/ready` -> `200` when Soroban RPC `getLatestLedger()` responds within 5s (`503` otherwise).

---

## 2. Last Known-Good Release
- Local verified RC1 (`backend` `33/33` tests, `web` build/lint/typecheck clean, clean-clone verified). No external deployment has occurred yet.

---

## 3. Rollback Procedures (Official Platform Mechanisms)
- **Vercel (Frontend):**
  - Per Vercel documentation, use **Instant Rollback** in the Vercel Dashboard (`Project -> Deployments -> ... -> Instant Rollback` on the previous known-good deployment) or `vercel rollback <deployment-url>` via Vercel CLI.
- **Railway / Fly.io (Backend):**
  - Per Railway documentation (`Deployments -> Previous Deployment -> Redeploy`) or Fly.io (`fly releases` -> `fly deploy --image <previous-image-ref>`), revert to the previous container image while preserving `FACILITATOR_SECRET_KEY`.
- **Emergency Sponsor Kill Switch:**
  - If sponsor abuse is suspected, scale backend replicas to `0` (`fly scale count 0` / stop Railway service) or rotate `FACILITATOR_SECRET_KEY`.
- **Permissions:** Only the repository/project owner (the user) holds Vercel, Railway/Fly.io, and GitHub credentials; no automated agent action executes without explicit approval.

---

## 4. Known Operational Limitations
- In-memory rate limiter / idempotency / sponsor budget resets on container restart.
- `X402_PAYMENT` fails closed above `5,000,000` stroops during Soroban Testnet state-rent surges (`SOROBAN_FEE_FORENSICS.md`).
