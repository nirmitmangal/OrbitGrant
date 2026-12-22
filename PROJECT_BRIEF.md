# ORBITGRANT — PROJECT BRIEF (STAGE 1)

## Problem
Autonomous AI agents need to pay for metered APIs and data resources (via HTTP 402 / x402) without holding unrestricted owner keys or custodial balances.

## Solution
OrbitGrant pairs **Stellar Smart Accounts** (Protocol 27 OpenZeppelin contracts via `smart-account-kit@0.11.1`) with **x402 (`@x402/stellar@2.34.0`)**:
- **Wallet Owner** authenticates via **browser-native WebAuthn passkeys**, retains exclusive admin control, grants/revokes agent keys, and sets on-chain USDC `SpendingLimitPolicy` caps and `valid_until` expiry.
- **AI Agent** holds an ephemeral, in-memory **Ed25519 keypair** registered as an `External` signer scoped strictly to `CallContract(USDC)` — with zero smart-account admin authority.
- **Policy-Aware x402 Backend** runs the `@x402/express` resource server (`GET /api/research/report`) and a patched `@x402/stellar` facilitator that verifies & settles Smart Account transactions on Stellar Testnet while preserving strict SEP-41 transfer validation.

## Stage 1 Scope (Testnet Only)
1. **Patched Policy-Aware Facilitator** (`backend/`) with 10 adversarial unit tests + justified fee ceiling.
2. **Browser-Native Passkey Wallet** (`web/` Next.js App Router + TypeScript) using real `navigator.credentials` via `smart-account-kit`.
3. **4 Core UI Sections:** Wallet Workspace (with Delegated Spending Authority gauge), Agent Permission Manager, Deterministic Research Agent Runner, and Activity & Security Audit.
4. **Full Verification:** Typecheck, lint, unit/adversarial tests, Stage 0 POC regression, Playwright real-browser WebAuthn E2E, accessibility, and secret scan.
