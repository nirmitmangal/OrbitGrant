# ORBITGRANT — DORAHACKS SUBMISSION COPY (STAGE 4)

**Competition:** Stellar Hacks — Full Orbit 2026 (`https://dorahacks.io/hackathon/stellar-hacks-full-orbit/detail`)  
**Deadline:** `December 29, 2026 at 12:00 UTC-8` (`December 30, 2026 at 01:30 AM IST` — preserved from Stage 3 DoraHacks public page check; confirm on authenticated form before clicking Submit).  
**Form Field Status:** Authenticated BUIDL form fields remain marked **ACCESS BLOCKER** in [`SUBMISSION_FIELD_MAP.md`](SUBMISSION_FIELD_MAP.md) (no authenticated DoraHacks browser session available; no fields invented).

---

## Prepared Copy

- **Project Title:** `OrbitGrant`
- **Tagline:** `Give AI agents a bounded USDC budget on Stellar — not your wallet keys.`
- **Short Description:**  
  OrbitGrant lets passkey-owned Stellar Smart Accounts delegate scoped, revocable, on-chain USDC spending authority to AI agents for x402 payments.
- **Inspiration:**  
  AI agents are getting wallets via HTTP 402 (x402), but giving an agent a raw private key means one prompt injection or loop can drain an entire account. We wanted agents to have a strict on-chain budget while humans keep root custody.
- **What It Does:**  
  Users create a WebAuthn passkey-owned Stellar Smart Account on Testnet, generate an ephemeral Ed25519 agent keypair in browser memory, attach an on-chain `SpendingLimitPolicy` + `CallContract(USDC)` rule, execute `$0.02 USDC` x402 research purchases, observe genuine on-chain over-limit rejection (`HostError(Auth, InvalidAction)`), and revoke the agent while keeping Owner Rule #0 intact.
- **How It Was Built:**  
  Next.js 15 + React 19 + Motion 15 frontend with browser-native WebAuthn and `smart-account-kit@0.11.1`; Express 4 + `@x402/stellar@2.34.0` backend with a custom policy-aware facilitator (`PolicyAwareStellarScheme`) and hardened Testnet relayer (`validateRelayerOperation`, `LayeredRateLimiter`, `RelayerIdempotencyStore`).
- **Stellar Integration:**  
  Runs on Stellar Soroban Testnet (`stellar:testnet`) using Protocol 27 OpenZeppelin Smart Account contracts (`WebAuthnVerifier`, `Ed25519Verifier`, `SpendingLimitPolicy`), Testnet USDC SAC, and a custom `PolicyAwareStellarScheme` x402 facilitator that filters auxiliary policy events (`x402#4788`) while failing closed on any invalid `transfer` event.
- **Challenges:**  
  1. Resolving `@stellar/stellar-sdk` v14 (`smart-account-kit`) vs v17 (`@x402/stellar`, CAP-71 `sorobanCredentialsAddressV2`) via canonical base64 XDR strings.  
  2. Fixing `@x402/stellar@2.34.0`'s strict event validator rejecting `SpendingLimitPolicy` events (`x402#4788`).  
  3. Conducting Soroban fee forensics (`SOROBAN_FEE_FORENSICS.md` & `FEE_BREAKDOWN_ADDENDUM.md`) proving that live Testnet fee spikes (`226.5M` vs `3.88M` stroops) came from Soroban state-rent (`charged.resource.rent`), while preserving a strict `5,000,000` stroops `X402_PAYMENT` ceiling.
- **Accomplishments:**  
  End-to-end WebAuthn passkey Smart Account creation, on-chain `SpendingLimitPolicy` enforcement, verified `$0.02 USDC` x402 settlement (`4c63f6db...`), over-limit rejection, instant revocation, 33 passing backend unit/adversarial tests, and Light + Midnight Observatory Dark Mode.
- **Lessons Learned:**  
  Never increase payment fee ceilings blindly during Testnet rent surges; enforce operation-specific ceilings and distinguish live preflight vs recorded historical evidence. Also, `SpendingLimitPolicy` enforces cumulative USDC caps over 720 ledgers rather than payee allowlisting.
- **Future Plans:**  
  Redis-backed distributed rate limiting/idempotency, custom payee-allowlist policy contract, and external security audit prior to any Mainnet consideration.
- **GitHub URL / Live Demo URL / Video URL:** *(Pending explicit user approval for public repo push, Vercel/container deployment, and optional video upload)*
- **Screenshots:** `docs/screenshots/light-desktop.png`, `docs/screenshots/dark-desktop.png`, `docs/screenshots/light-mobile.png`, `docs/screenshots/dark-mobile.png`
