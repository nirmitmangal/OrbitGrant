# OrbitGrant — Delegated Agent Custody for x402 on Stellar Testnet

**WHAT:** OrbitGrant is a programmable wallet and x402 payment control plane on Stellar Testnet.  
**PROBLEM:** Autonomous AI agents need to pay for APIs and compute, but handing an agent a raw wallet key creates an unbounded blast radius.  
**SOLUTION:** Passkey-owned Stellar Smart Accounts (`smart-account-kit@0.11.1`) delegate scoped Ed25519 signing keys with on-chain USDC `SpendingLimitPolicy` caps and instant owner revocation, settled through a policy-aware `@x402/stellar@2.34.0` facilitator.  
**PROOF:** Live Stellar Testnet Smart Account deployment, on-chain `SpendingLimitPolicy` enforcement, verified `$0.02 USDC` x402 settlement (`4c63f6db...`), over-limit `HostError(Auth, InvalidAction)` rejection, and instant owner revocation with Rule #0 preserved.

> **Testnet & Fee Notice:** OrbitGrant runs strictly on **Stellar Testnet** (`stellar:testnet`) and has not been verified on Mainnet. `X402_PAYMENT` enforces a strict `5,000,000` stroops (`0.50 XLM`) transaction fee ceiling; during Soroban Testnet state-rent surges (`~226M` stroops rent, see [`SOROBAN_FEE_FORENSICS.md`](SOROBAN_FEE_FORENSICS.md)), live x402 settlement fails closed at preflight and [`4c63f6db9516e7008e25b9b484eba42f164875b1394806efb3cd95e182cb59e8`](https://stellar.expert/explorer/testnet/tx/4c63f6db9516e7008e25b9b484eba42f164875b1394806efb3cd95e182cb59e8) (`3,879,851` stroops charged) is used as **RECORDED-REPLAY (Historical Stellar Testnet settlement)**.

---

## Product Screenshots (Light & Midnight Observatory Themes)

| Light Mode (Desktop) | Midnight Observatory Dark Mode (Desktop) |
| :---: | :---: |
| ![OrbitGrant Light Desktop](docs/screenshots/light-desktop.png) | ![OrbitGrant Dark Desktop](docs/screenshots/dark-desktop.png) |

| Light Mode (Mobile) | Midnight Observatory Dark Mode (Mobile) |
| :---: | :---: |
| ![OrbitGrant Light Mobile](docs/screenshots/light-mobile.png) | ![OrbitGrant Dark Mobile](docs/screenshots/dark-mobile.png) |

---

## Architecture Diagrams

### System Architecture
```mermaid
flowchart TD
  Owner["Wallet Owner (Browser WebAuthn Passkey)"] --> SA["Stellar Smart Account (C...)"]
  SA --> Policy["SpendingLimitPolicy + CallContract(USDC)"]
  Agent["Ephemeral Ed25519 Agent Signer (Browser RAM)"] --> x402Client["x402 Client + SmartAccountX402Signer"]
  SA --> x402Client
  x402Client -->|"HTTP 402 + PAYMENT-SIGNATURE"| Server["Express Resource Server (/api/research/report)"]
  Server --> Fac["Policy-Aware Local Facilitator (PolicyAwareStellarScheme)"]
  Owner -->|"Signed Func + Auth XDR"| Relayer["Hardened Testnet Relayer (/api/testnet/relayer)"]
  Fac -->|"Verify + Settle (<= 5M stroops)"| Stellar["Stellar Testnet (Soroban RPC)"]
  Relayer -->|"Simulate + Sponsor"| Stellar
```

### x402 Payment Lifecycle
```mermaid
sequenceDiagram
  participant UI as Agent Runner (Browser)
  participant API as Resource Server (/api/research/report)
  participant Agent as Ed25519 Agent Signer (RAM)
  participant Fac as Policy-Aware Facilitator
  participant Chain as Stellar Testnet (__check_auth)

  UI->>API: GET /api/research/report?query=...
  API-->>UI: 402 Payment Required ($0.02 USDC)
  UI->>Agent: Sign SorobanAuthorizationEntry (USDC transfer)
  UI->>API: Retry with PAYMENT-SIGNATURE header
  API->>Fac: POST /api/facilitator/verify
  Fac->>Chain: simulateTransaction (__check_auth + SpendingLimitPolicy)
  Chain-->>Fac: Simulation OK (or HostError: Auth/InvalidAction if over-limit)
  Fac->>Chain: Submit sponsored transaction (<= 5,000,000 stroops)
  Chain-->>Fac: Confirmed txHash
  Fac-->>API: Settlement Receipt
  API-->>UI: 200 OK + Research Report + PAYMENT-RESPONSE
```

---

## Complete Workflow
1. **Create / Connect Passkey Wallet:** Browser WebAuthn registers a P-256 passkey; `/api/testnet/relayer` simulates and sponsors `CreateContractV2` for the Smart Account.
2. **Fund Testnet USDC:** Use `+0.50 Testnet USDC` in Custody Telemetry.
3. **Grant Delegated Authority:** Generate an ephemeral Ed25519 key in React memory (never persisted), set a USDC spending limit (e.g., `0.0300 USDC` / `720` ledgers) and expiry, and sign `add_context_rule` with your passkey.
4. **Execute x402 Request:** Request `GET /api/research/report` (`$0.02 USDC`). `PolicyAwareStellarScheme` (not Coinbase's hosted `x402.org/facilitator`) isolates `SpendingLimitPolicy` auxiliary events (`x402#4788`) and verifies the single USDC `transfer` event before settlement.
5. **Over-Limit Rejection & Revocation:** A second `$0.02 USDC` request fails on-chain (`HostError: Error(Auth, InvalidAction)`). Revoking Rule #1 immediately disables the agent while keeping Owner Rule #0 intact.

---

## Stellar Testnet Identifiers & Verified Evidence

### Contract Identifiers (`stellar:testnet` · `Test SDF Network ; September 2015`)
- **Smart Account WASM Hash:** `1b5f4534a76322da2ad7c745f6900857a6802b0ca79850c35a03561df997785a`
- **WebAuthnVerifier:** `CC7EKIHQP3TN4CARQDND6CEOY2UXLWWC2X5GHTD5NLAT7BG5GPZIOM3F`
- **Ed25519Verifier:** `CAAVTMCBXEIBPR64EAASKFXERVPYFZA2JYP5A3BG6PESWEFUJX5IHKN4`
- **SpendingLimitPolicy:** `CABXBYJNZ7IUW4G3D6BND5YCAQF3ASSDMDAOKQQ63UYFSO7WUU2TIP5G`
- **Testnet USDC SAC:** `CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA`

### Verified Testnet Transactions
- **RECORDED-REPLAY Baseline `$0.02 USDC` Settlement (`3,879,851` stroops charged):** [`4c63f6db9516e7008e25b9b484eba42f164875b1394806efb3cd95e182cb59e8`](https://stellar.expert/explorer/testnet/tx/4c63f6db9516e7008e25b9b484eba42f164875b1394806efb3cd95e182cb59e8)
- **Surge-Window `$0.02 USDC` Settlement (`226,533,509` stroops charged):** [`2dd22538077273fcbae0df5c6f943e38cabfa4d1afbb0566837389e04223f1af`](https://stellar.expert/explorer/testnet/tx/2dd22538077273fcbae0df5c6f943e38cabfa4d1afbb0566837389e04223f1af)
- **Smart Account `create_contract` (`CBSE...JZTH`):** [`cd9b1dcb5dd5abfda709463aa842d8a8596916536eb1520738fdd7b9cfe142ef`](https://stellar.expert/explorer/testnet/tx/cd9b1dcb5dd5abfda709463aa842d8a8596916536eb1520738fdd7b9cfe142ef)
- **Agent Grant `add_context_rule`:** [`9aeceb6f527d38ade4fa7d78f2bcbafb8cfb49a45dc3aac0ce2bf5550b9a630a`](https://stellar.expert/explorer/testnet/tx/9aeceb6f527d38ade4fa7d78f2bcbafb8cfb49a45dc3aac0ce2bf5550b9a630a)
- **Agent Revocation `remove_context_rule`:** [`e929c90dcdb7e325f3e40fe98d6d688bdd460f0fb16054cc7a60893de0d6c824`](https://stellar.expert/explorer/testnet/tx/e929c90dcdb7e325f3e40fe98d6d688bdd460f0fb16054cc7a60893de0d6c824)

---

## Setup & Running Locally

**Prerequisites:** Node.js 22+ and npm.

### One-Command Local Launch
```bash
npm run install:all
npm run dev
```
- **Backend:** `http://127.0.0.1:4000` (`/api/health`, `/api/ready`, auto-funds ephemeral Testnet facilitator/payee if `.env` is omitted)
- **Frontend:** `http://localhost:3000` *(open `localhost`, not `127.0.0.1`, for WebAuthn RP ID compatibility)*

### Environment Variables (`.env.example`)
- **Backend (`backend/.env`, optional locally):** `HOST`, `PORT`, `TRUST_PROXY`, `ALLOWED_ORIGIN`, `STELLAR_NETWORK`, `STELLAR_RPC_URL`, `STELLAR_HORIZON_URL`, `FACILITATOR_SECRET_KEY`, `PAYEE_PUBLIC_KEY`, `MAX_TRANSACTION_FEE_STROOPS`
- **Frontend (`web/.env.local`, public Testnet IDs only — never store secrets here):** `NEXT_PUBLIC_BACKEND_URL`, `NEXT_PUBLIC_STELLAR_RPC_URL`, `NEXT_PUBLIC_STELLAR_NETWORK_PASSPHRASE`, `NEXT_PUBLIC_ACCOUNT_WASM_HASH`, `NEXT_PUBLIC_WEBAUTHN_VERIFIER_ADDRESS`, `NEXT_PUBLIC_ED25519_VERIFIER_ADDRESS`, `NEXT_PUBLIC_SPENDING_LIMIT_POLICY_ADDRESS`, `NEXT_PUBLIC_USDC_CONTRACT_ID`

### Test Commands
```bash
npm test                                    # Backend 33 tests (13 facilitator + 20 adversarial) + Web typecheck & lint
npm run build                               # Backend tsc + Web next build
cd poc && npm install && npx tsx src/run-poc.ts   # Stage 0 Testnet POC (currently BLOCKED on Experiment A/B during Testnet rent surge)
cd web && node e2e-stage1.mjs               # Live Chromium/Edge WebAuthn + x402 E2E
```

---

## Security Architecture, Known Limitations & Deployment
- **Operation-Specific Fee Policy:** `X402_PAYMENT: 5,000,000` stroops (`0.50 XLM`), `CREATE_WALLET: 100,000,000` (`10 XLM`), `OWNER_ADMIN_OPERATION: 15,000,000` (`1.5 XLM`), `ADD_CONTEXT_RULE: 320,000,000` (`32 XLM`), derived strictly server-side from parsed XDR.
- **Limitations:**
  - `SpendingLimitPolicy` enforces cumulative USDC caps over 720 ledgers, **not** arbitrary recipient allowlisting.
  - `PolicyAwareStellarScheme` is a custom local facilitator wrapper (not unmodified Coinbase hosted settlement).
  - Rate limiter, idempotency store, and `200 XLM` global sponsor budget are single-instance in-memory; deploy backend as **one persistent Node.js 22 container** (see [`DEPLOYMENT_ARCHITECTURE.md`](DEPLOYMENT_ARCHITECTURE.md)).
  - Agent Ed25519 keys exist in browser RAM only; `FACILITATOR_SECRET_KEY` never leaves the backend and is scrubbed from logs.

## Technology Stack & License
Next.js 15 · React 19 · TypeScript · Motion 15 · Express 4 · Zod · Vitest · `smart-account-kit@0.11.1` · `@x402/stellar@2.34.0` · Stellar Soroban Protocol 27/30 Testnet.  
Licensed under the [MIT License](LICENSE).
