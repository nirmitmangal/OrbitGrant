# ORBITGRANT — DEPLOYMENT ARCHITECTURE (STAGE 3)

**Network Scope:** Stellar Testnet only (`stellar:testnet`). Not deployed or verified on Mainnet.

---

## 1. Hosting Evaluation & Decision

Because `orbitgrant-backend` maintains a stateful in-memory `LayeredRateLimiter` (`maxGlobalSponsorStroops`, per-client/wallet buckets, `maxConcurrent`) and `RelayerIdempotencyStore`, **the backend MUST NOT be deployed to multi-instance serverless functions** (e.g. Vercel Serverless / AWS Lambda) where each cold-started invocation gets an independent rate limiter and sponsor budget.

**Recommended Architecture:**
- **Frontend (`web/`):** Next.js 15 App Router deployed as a standard Node/Edge web app (e.g. Vercel Hobby/Pro or single-container Node host). Note: WebAuthn RP ID automatically binds to `window.location.hostname`.
- **Backend (`backend/`):** **Single persistent long-running Node.js 22+ container/VM** (e.g. Fly.io single machine / Railway single service / Render Starter Web Service, or local Docker) with `HOST=0.0.0.0`, `TRUST_PROXY=1` (when behind 1 reverse proxy), and a Testnet sponsor keypair funded with a bounded XLM balance (`<= 100 XLM`).
- **Multi-Instance Scaling Path (Post-Hackathon):** Replace `LayeredRateLimiter` and `RelayerIdempotencyStore` with a shared Redis/Upstash store before enabling `replicas > 1`.

---

## 2. Component Matrix

| Component | Hosting Candidate | Runtime | State | Secrets | Risks | Verification |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `web/` (Next.js 15) | Vercel (Hobby) or Node 22+ host | Node.js 22 / Next.js 15.5 | Stateless (ephemeral agent key in React memory; theme in `localStorage`) | None (all `NEXT_PUBLIC_*` are public Testnet IDs) | CSP / `ALLOWED_ORIGIN` mismatch if backend URL differs | `npm run build`, `GET /`, `e2e-stage1.mjs` |
| `backend/` (Express + x402 Facilitator + Relayer) | Single-instance container (Railway / Fly.io / Render) | Node.js 22+ (long-running process) | In-memory `LayeredRateLimiter` & `RelayerIdempotencyStore` (1-instance) | `FACILITATOR_SECRET_KEY` (server env only) | Do not scale to >1 instance without Redis; restart resets in-memory budget (mitigated by bounded sponsor wallet XLM) | `GET /api/health`, `GET /api/ready`, `POST /api/testnet/relayer`, `vitest run` |
| Stellar Smart Account & Policies | Stellar Soroban Testnet | Protocol 27 Soroban | On-chain (`WebAuthnVerifier`, `Ed25519Verifier`, `SpendingLimitPolicy`) | Owner WebAuthn P-256 passkey in browser authenticator; Agent Ed25519 in RAM | `smart-account-kit@0.11.1` unaudited; `SpendingLimitPolicy` has no payee allowlist | Live Testnet txs (`create_contract`, `add_context_rule`, `facilitator_settle`, `remove_context_rule`) |

---

## 3. Environment & Shutdown Readiness
- `GET /api/health`: Liveness check (`{ ok, network, facilitatorReady, timestamp }`).
- `GET /api/ready`: Readiness check verifying live Soroban RPC connectivity (`getLatestLedger()` with 5s timeout, returns `503` if RPC is unreachable; exposes no secrets or internal URLs).
- Graceful shutdown: `SIGINT` / `SIGTERM` closes the HTTP server cleanly via `handle.close()`.
- Security headers: `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Cache-Control: no-store` (API), and Next.js `Content-Security-Policy` in `web/next.config.ts`.
