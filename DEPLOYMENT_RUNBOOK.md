# ORBITGRANT — DEPLOYMENT RUNBOOK (STAGE 5.1)

**Network Scope:** Stellar Testnet ONLY (`stellar:testnet`)
**Repository:** `nirmitmangal/OrbitGrant` (`main`)

---

## 1. Backend Deployment — Railway (Single Persistent Instance)

- **Repository:** `nirmitmangal/OrbitGrant`
- **Root Directory:** `/backend`
- **Build Command:** `npm run build` *(compiles TypeScript to `dist/src/index.js`)*
- **Start Command:** `npm run start` *(executes `node dist/src/index.js`)*
- **Runtime:** Node.js `>=22.0.0` (declared in `backend/package.json` `"engines"`)
- **Health Check Path:** `/api/ready` *(verifies live Soroban RPC `getLatestLedger()` within 5s; `/api/health` is also available for basic liveness)*
- **Replicas:** **`1` (STRICTLY ONE REPLICA — DO NOT ENABLE HORIZONTAL OR AUTO-SCALING)**

### Required Railway Environment Variables
- `HOST=0.0.0.0`
- `TRUST_PROXY=1`
- `STELLAR_NETWORK=stellar:testnet`
- `MAX_TRANSACTION_FEE_STROOPS=5000000`
- `ALLOWED_ORIGIN=https://<actual-vercel-production-domain>`
- *(Do **not** hardcode `PORT`; use Railway's dynamically injected `PORT`.)*

### Optional / Ephemeral Testnet Keys (`FACILITATOR_SECRET_KEY`, `PAYEE_PUBLIC_KEY`)
- When `FACILITATOR_SECRET_KEY` and `PAYEE_PUBLIC_KEY` are omitted, `backend/src/index.ts` automatically generates ephemeral Testnet keypairs and funds them via Friendbot (`safeFundTestnetAccount`) on startup.
- **Restart Caveat:** If these variables are omitted, new ephemeral Testnet accounts are generated on every container restart. For stable payee/sponsor accounting across restarts, configure `FACILITATOR_SECRET_KEY` and `PAYEE_PUBLIC_KEY` in Railway's encrypted service variables (never in Git).

### Critical In-Memory State Limitation
`LayeredRateLimiter`, `RelayerIdempotencyStore`, the `200 XLM` global sponsor budget, and concurrent operation limits live **in memory** inside the single backend process:
- **Container restarts reset these in-memory counters.**
- Multi-instance horizontal scaling would split rate limits and sponsor budgets across independent instances and is **prohibited** until replaced with a shared store (e.g., Redis).
- Keep the Testnet sponsor account balance bounded (`<= 200 XLM`) as an on-chain backstop.

---

## 2. Frontend Deployment — Vercel

- **Project:** `orbitgrant`
- **Repository:** `nirmitmangal/OrbitGrant`
- **Root Directory:** `web`
- **Framework Preset:** Next.js
- **Node.js Version:** `22.x`

### Required Vercel Environment Variable
- `NEXT_PUBLIC_BACKEND_URL=https://<railway-backend-domain>`

> **IMPORTANT (Build-Time CSP Binding):** `NEXT_PUBLIC_BACKEND_URL` **MUST** be configured in Vercel **before** running the frontend production build. `web/next.config.ts` parses this URL at build time, validates that it is a non-wildcard `http(s)` URL, and injects its exact `origin` into the `Content-Security-Policy` `connect-src` directive.

---

## 3. Deployment Order & Verification
1. Deploy **Backend** on Railway (`/backend`, `1` replica, `HOST=0.0.0.0`, `TRUST_PROXY=1`, `STELLAR_NETWORK=stellar:testnet`, `MAX_TRANSACTION_FEE_STROOPS=5000000`). Note the actual Railway domain (`https://<railway-backend-domain>`).
2. Verify `GET https://<railway-backend-domain>/api/health` and `GET https://<railway-backend-domain>/api/ready` return `200`.
3. Configure `NEXT_PUBLIC_BACKEND_URL=https://<railway-backend-domain>` in **Vercel** (`orbitgrant`, root `web`, Node `22.x`) and trigger the production build.
4. Set `ALLOWED_ORIGIN=https://<actual-vercel-production-domain>` on **Railway** so CORS permits the live Vercel origin (keeping `PAYMENT-REQUIRED`, `PAYMENT-RESPONSE`, and `X-PAYMENT-RESPONSE` exposed).
5. Verify the live Vercel URL loads cleanly, passes CSP (`connect-src` to Railway + Stellar Testnet), and reflects live backend readiness.
