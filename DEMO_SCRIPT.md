# ORBITGRANT — 110-SECOND DEMO SCRIPT (STAGE 4)

**Target Duration:** ~110 seconds (`0:00–1:55`)  
**Fee Rule:** `X402_PAYMENT` stays strictly at `5,000,000` stroops. Run live x402 settlement **only** if preflight simulation is `<= 5,000,000` stroops; otherwise show the clearly labelled **RECORDED-REPLAY** historical transaction `4c63f6db9516e7008e25b9b484eba42f164875b1394806efb3cd95e182cb59e8` (`3,879,851` stroops charged) on Stellar Expert.

---

- **0:00–0:10 — HOOK**  
  *"Your AI agent needs to spend money. But it doesn't need control of your wallet."*  
  Show the OrbitGrant editorial homepage (`THE AGENT GETS A BUDGET. NOT THE KEYS.`).
- **0:10–0:25 — THE PROBLEM AND PRODUCT**  
  Scroll to **Custody Telemetry** & **Delegated Authority**. Show that the human owner holds root custody via a browser WebAuthn passkey (`Owner Rule #0`), while the AI agent gets only a bounded financial orbit.
- **0:25–0:43 — GRANT AUTHORITY**  
  Create/connect the passkey Smart Account, generate the ephemeral Ed25519 agent key (in browser RAM only), configure `0.0300 USDC` / `720` ledgers, and sign `add_context_rule` with the passkey.
- **0:43–1:05 — AGENT PAYMENT**  
  Execute the `$0.02 USDC` x402 request in **Mission Dispatch**.  
  - *If preflight `<= 5,000,000` stroops:* Show live settlement and explorer link.  
  - *If Testnet rent surge exceeds `5,000,000` stroops:* Show the preflight fee guard protecting the sponsor, and present the **RECORDED-REPLAY** historical `$0.02 USDC` settlement (`4c63f6db9516e7008e25b9b484eba42f164875b1394806efb3cd95e182cb59e8`, `3,879,851` stroops charged) in Stellar Expert.
- **1:05–1:23 — SECURITY PROOF**  
  Attempt an over-limit payment beyond the remaining allowance; show the genuine on-chain rejection (`HostError: Error(Auth, InvalidAction)`) and confirm zero USDC moved.
- **1:23–1:35 — REVOCATION**  
  Click **Revoke Agent**, confirm with passkey, show Rule #1 inactive while Owner Rule #0 remains intact.
- **1:35–1:50 — TECHNICAL DIFFERENTIATION**  
  Recap the 4 pillars: Stellar Smart Account (`C...`), external Ed25519 agent signer, `SpendingLimitPolicy`, and policy-aware x402 settlement (`PolicyAwareStellarScheme`).
- **1:50–1:55 — CLOSING**  
  *"Autonomous payments. Bounded authority. Verified on Stellar."*
