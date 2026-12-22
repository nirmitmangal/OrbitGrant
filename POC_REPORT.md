# ORBITGRANT — STAGE 0: PROOF OF LIFE, TECHNICAL FEASIBILITY & RISK ELIMINATION REPORT

**Date:** 2026-12-21  
**Network:** Stellar Testnet (`Test SDF Network ; September 2015`, CAIP-2: `stellar:testnet`)  
**Workspace:** `d:\ORBITGRANT\poc` (isolated POC workspace; `d:\ORBITGRANT` was empty prior to Stage 0)

---

## Executive Verdict

**FEASIBLE WITH FACILITATOR ADAPTATION (2 UPSTREAM `@x402/stellar` BOUNDARIES IDENTIFIED).**

A Stellar Smart Account (`smart-account-kit@0.11.1`, Protocol 27 OpenZeppelin `multisig-account-example` WASM `1b5f4534...`) **can** authorize an AI agent (Ed25519 external signer) to make real x402 USDC payments on Stellar Testnet while enforcing an on-chain `SpendingLimitPolicy`, `CallContract(USDC)` scope, `valid_until` rule expiration, and passkey-controlled revocation.

However, Stage 0 eliminated two critical blind spots before frontend/app development:
1. **Coinbase Hosted Testnet Facilitator (`https://x402.org/facilitator`) Fee Ceiling:** Rejects Smart Account x402 payloads with `402 {"error":"invalid_exact_stellar_payload_fee_exceeds_maximum"}` because it enforces `@x402/stellar`'s default `maxTransactionFeeStroops = 50_000` (0.005 XLM), which is lower than Soroban Smart Account `__check_auth` + external verifier + policy resource fees.
2. **Unmodified `@x402/stellar@2.34.0` Facilitator Event Filter:** `ExactStellarScheme.validateSimulationEvents()` rejects any transaction emitting a non-`transfer` contract event with `402 {"error":"invalid_exact_stellar_payload_event_not_transfer"}`. Because `SpendingLimitPolicy` emits its own contract event during `__check_auth`, an unmodified `@x402/stellar@2.34.0` facilitator rejects it. Subclassing/wrapping `validateSimulationEvents()` to ignore auxiliary policy events while strictly validating the SEP-41 `transfer` event settles the exact Smart Account x402 payload on-chain on Stellar Testnet.

---

## 1. Environment Inventory

| Component | Status / Version | Notes |
|---|---|---|
| OS | Windows | Workspace `d:\ORBITGRANT` |
| Git | Not initialized in `d:\ORBITGRANT` | Empty directory prior to Stage 0 |
| Node.js | `v24.22.3` | Active |
| npm | `11.19.1` | Active |
| pnpm / yarn | Not installed | Not required (used `npm`) |
| rustc / cargo | Not installed | Not required (used pre-deployed Protocol 27 Testnet contracts) |
| stellar / soroban CLI | Not installed | Not required (used `@stellar/stellar-sdk` + `smart-account-kit`) |
| Browser / Playwright | `playwright.exe` (Python) + `ms-playwright` present | Used Node.js P-256 `crypto` WebAuthn adapter for deterministic headless execution against the real on-chain WebAuthn verifier |

---

## 2. Installed Skill Inventory

Checked `C:\Users\nirmi\.gemini\config\skills` and `C:\Users\nirmi\.gemini\config\plugins`:

- **Core & Priority Skills Available and Activated:**
  - `grandmaster-orchestrator`, `context7-docs` (with `context7` MCP), `ralph-loop`, `test-driven-development`, `systematic-debugging`, `verification-before-completion`, `security-review`, `conductor` (plugin).
- **Other Installed Grandmaster Skills (Verified Present):**
  - `accessibility-audit`, `api-contract-design`, `brainstorming`, `data-modeling`, `deploy-to-vercel`, `dispatching-parallel-agents`, `firebase-engineering`, `frontend-design`, `hackathon-delivery`, `mcp-builder`, `performance-engineering`, `subagent-driven-development`, `threat-modeling`, `ui-ux-pro-max`, `vercel-cicd`, `vercel-react-best-practices`, `webapp-testing`, `writing-plans`, `coderabbit` (plugin), `chrome-devtools-plugin` (plugin).
- **Unavailable / Not Installed:**
  - None of the 24 Grandmaster skills were missing on disk. (Note: `pnpm`, `yarn`, `rustc`, `cargo`, `stellar`, `soroban` CLIs were unavailable in the shell environment.)

---

## 3. SDK Versions & Contract Addresses

| Package / Contract | Version / Address |
|---|---|
| `smart-account-kit` | `0.11.1` |
| `@x402/stellar` | `2.34.0` (bundles `@stellar/stellar-sdk` v17 internally for CAP-71 `sorobanCredentialsAddressV2`) |
| `@x402/core` | `2.34.0` |
| `@x402/express` | `2.34.0` |
| `@x402/fetch` | `2.34.0` |
| `@stellar/stellar-sdk` (top-level) | `^14.0.0` (used by `smart-account-kit@0.11.1`; bridged to v17 via base64 XDR in `signAuthEntryWithSigners`) |
| `express` | `^4.21.2` |
| `typescript` | `^5.7.2` |
| Smart Account WASM Hash | `1b5f4534a76322da2ad7c745f6900857a6802b0ca79850c35a03561df997785a` (`legacy-concat` in `KNOWN_AUTH_DIGEST_SCHEMES`) |
| WebAuthn Verifier (Testnet) | `CC7EKIHQP3TN4CARQDND6CEOY2UXLWWC2X5GHTD5NLAT7BG5GPZIOM3F` |
| Ed25519 Verifier (Testnet) | `CAAVTMCBXEIBPR64EAASKFXERVPYFZA2JYP5A3BG6PESWEFUJX5IHKN4` |
| Spending-Limit Policy (Testnet) | `CABXBYJNZ7IUW4G3D6BND5YCAQF3ASSDMDAOKQQ63UYFSO7WUU2TIP5G` |
| Testnet USDC SAC | `CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA` |
| Testnet USDC Issuer | `GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5` |

---

## 4. Architecture Tested

```
[AI Agent (Ed25519 Keypair)]
        │
        ▼ (signs Protocol 27 auth_digest via signAuthEntryWithSigners + KNOWN_AUTH_DIGEST_SCHEMES)
[createSmartAccountX402Signer (ClientStellarSigner.authorizeEntry)]
        │
        ▼ (x402Client + ExactStellarScheme -> PAYMENT-SIGNATURE header)
[Express Resource Server (@x402/express paymentMiddleware)]
        │
        ├──▶ [1. Coinbase Hosted Facilitator: https://x402.org/facilitator]
        │       └─ Rejected: invalid_exact_stellar_payload_fee_exceeds_maximum (50,000 stroop cap)
        │
        ├──▶ [2. Unmodified @x402/stellar Facilitator (maxFee = 5,000,000)]
        │       └─ Rejected: invalid_exact_stellar_payload_event_not_transfer (SpendingLimitPolicy event)
        │
        └──▶ [3. Policy-Aware @x402/stellar Facilitator (maxFee = 5,000,000 + auxiliary event filter)]
                │
                ▼ (settles sponsored Soroban tx on Stellar Testnet)
[Stellar Testnet: USDC SAC.transfer(SmartAccount -> Payee, 200_000)]
        └─ SmartAccount.__check_auth()
             ├─ Ed25519Verifier verifies agent signature
             ├─ ContextRule #1 (CallContract(USDC), valid_until=6367503)
             └─ SpendingLimitPolicy enforces 300,000 stroops / 720 ledgers
```

---

## 5. Wallet Creation Result — **PASS**

- **Method:** `kit.createWallet("OrbitGrant POC", "stage0-owner", { autoSubmit: true })` using a Node.js P-256 (`prime256v1`) WebAuthn adapter verified on-chain by `CC7EKIHQP3TN4CARQDND6CEOY2UXLWWC2X5GHTD5NLAT7BG5GPZIOM3F`.
- **Smart Account Contract ID:** `CATVJ2OVNHHD7FPTUC72RQIWR7BWDW3A2NOADIYWTJHDA2DJ3Z3QEYKU`
- **Deploy Tx Hash:** `910521440690823ab05660d15f8edf990693781187ed46763ac808a5285a4c98`
- **USDC Funding:** Swapped XLM → 1.0000000 Testnet USDC on Horizon SDEX (`b081e9ea724db73acd1108a6f47d8c71630b4f09cc7d8c44b5e0b4865c432682`), transferred `5,000,000` stroops (`0.50` USDC) to Smart Account (`0428e1feb5dc3c48e73e248e379f87ef6c91ef6f28d82177161b6847cebd648e`).

---

## 6. Signer Registration Result — **PASS**

- **Agent Public Key:** `GCP7AWLTPMGJW7EP3BA3T4QLWJ67PTWSMUOF2X7FONZ4Q4AKV3ADDBN2` (separate Ed25519 keypair, registered as `External(CAAVTMCBXEIBPR64EAASKFXERVPYFZA2JYP5A3BG6PESWEFUJX5IHKN4, pubkey)`).
- **Context Rule Created:** `kit.rules.add(createCallContractContext(USDC), "Agent USDC Cap", [agentEd25519Signer.signer], policies, validUntilLedger)` submitted via passkey-authenticated `kit.signAndSubmitAdmin()`.
- **Tx Hash:** `27efe0110bf4afd8142b7dcdfc91c84abd21bc8e552855b14593ca7627fe7e65`
- **On-Chain Readback (`kit.rules.list()`):**
  - `id: 1`, `name: "Agent USDC Cap"`
  - `context_type`: `CallContract("CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA")`
  - `valid_until`: `6367503` (latest ledger + 500)
  - `signersCount: 1`, `policiesCount: 1`

---

## 7. Spending Policy Result — **PASS**

- **Policy Contract:** `CABXBYJNZ7IUW4G3D6BND5YCAQF3ASSDMDAOKQQ63UYFSO7WUU2TIP5G`
- **Configuration:** `createSpendingLimitParams(300_000n, LEDGERS_PER_HOUR)` (`0.03` USDC per `720` ledgers).
- **On-Chain Readback (`kit.policyClients.spendingLimit(...).getSpendingLimitData(1)`):**
  - Before payment: `{"spending_limit":"300000","period_ledgers":720,"spending_history_len":0}`
  - After Experiment A (`$0.02` = `200,000` stroops): `[{"amount":"200000","ledger_sequence":6367010}]`

---

## 8. x402 Integration Result — **PARTIAL (Works with Policy-Aware Facilitator; Upstream `@x402/stellar` Boundaries Found)**

- **`GET https://x402.org/facilitator/supported`:** Returned `{"x402Version":2,"scheme":"exact","network":"stellar:testnet","extra":{"areFeesSponsored":true}}`.
- **Client Integration:** `ExactStellarScheme` (`@x402/stellar/exact/client`) accepts `ClientStellarSigner.authorizeEntry`. Bridging `@stellar/stellar-sdk` v17 (`@x402/stellar`) and v14 (`smart-account-kit`) via `entry.toXdr("base64")` → `signAuthEntryWithSigners(...)` → `fromXdr(signedB64, "base64")` worked cleanly.
- **Hosted Facilitator (`https://x402.org/facilitator`):** Returned `402 {"error":"invalid_exact_stellar_payload_fee_exceeds_maximum"}`.
- **Unmodified Local `@x402/stellar@2.34.0` Facilitator (`maxTransactionFeeStroops: 5_000_000`):** Returned `402 {"error":"invalid_exact_stellar_payload_event_not_transfer"}`.
- **Policy-Aware Local `@x402/stellar` Facilitator:** Verified and settled the Smart Account x402 payment on Stellar Testnet (`HTTP 200`).

---

## 9. Real Transaction Hashes (Stellar Testnet)

| Operation | Transaction Hash |
|---|---|
| XLM → Testnet USDC SDEX Swap | `b081e9ea724db73acd1108a6f47d8c71630b4f09cc7d8c44b5e0b4865c432682` |
| Smart Account Deployment (Passkey) | `910521440690823ab05660d15f8edf990693781187ed46763ac808a5285a4c98` |
| Smart Account USDC Funding (`0.50` USDC) | `0428e1feb5dc3c48e73e248e379f87ef6c91ef6f28d82177161b6847cebd648e` |
| Add Agent Context Rule + SpendingLimitPolicy | `27efe0110bf4afd8142b7dcdfc91c84abd21bc8e552855b14593ca7627fe7e65` |
| **Experiment A: x402 Smart Account Payment (`$0.02` USDC)** | **`0b3f2980b6b114759b5f860970d1a51367518734f239d4b5dfa0875f0ab7a750`** |
| Experiment C: Revoke Agent Context Rule (`rules.remove(1)`) | `cce4bd69d7858008b4336d2a69ef466be8a9bf6c29ca8afc4ed63a1c007eced2` |

---

## 10. Over-Limit Rejection Evidence (Experiment B) — **PASS**

- **Setup:** Remaining allowance after Experiment A (`200,000` spent of `300,000` cap) = `100,000` stroops (`$0.01` USDC).
- **Action:** Attempted second `$0.02` (`200,000` stroops) x402 payment.
- **Result:** Rejected by on-chain Soroban simulation during `ExactStellarScheme.createPaymentPayload`:
  `Failed to create payment payload: Stellar simulation failed with error message: HostError: Error(Auth, InvalidAction)`
- **Balance Verification:** Smart Account USDC remained `4,800,000` stroops; Payee USDC remained `200,000` stroops. No second settlement occurred.

---

## 11. Revocation Evidence (Experiment C) — **PASS**

- **Action:** Owner passkey removed Context Rule #1 (`kit.rules.remove(1)` + `kit.signAndSubmitAdmin()`, Tx: `cce4bd69d7858008b4336d2a69ef466be8a9bf6c29ca8afc4ed63a1c007eced2`).
- **Verification:** Attempted a `$0.01` (`100,000` stroops) x402 payment with the agent's Ed25519 key.
- **Result:** Rejected with `Failed to create payment payload: Stellar simulation failed with error message: HostError: Error(Auth, InvalidAction)`.

---

## 12. Exact Errors (Experiment D & Integration Boundaries)

| Test Case | Boundary | Exact Error Observed |
|---|---|---|
| Hosted Facilitator Fee Cap | Coinbase `x402.org/facilitator` | `402 {"error":"invalid_exact_stellar_payload_fee_exceeds_maximum"}` |
| Unmodified Facilitator Event Check | `@x402/stellar@2.34.0` `validateSimulationEvents` | `402 {"error":"invalid_exact_stellar_payload_event_not_transfer"}` |
| D1: Expired Authorization | Soroban on-chain simulation | `HostError: Error(Auth, InvalidInput)` (prior run `task-179` before cap) / `Error(Auth, InvalidAction)` |
| D2: Invalid Signer | Soroban on-chain simulation | `HostError: Error(Auth, InvalidAction)` |
| D3: Unsupported Network (`stellar:futurenet`) | Local x402 server init (`@x402/core`) | `RouteConfigurationError: Facilitator does not support scheme "exact" on network "stellar:futurenet"` |
| D4: Insufficient Balance / Missing Trustline | Soroban on-chain simulation (`@x402/stellar`) | `TrustlineMissingError: Stellar trustline is missing ... HostError: Error(Contract, #13)` |
| D5: Network Failure (unreachable RPC) | Local client RPC (`@x402/stellar`) | `Failed to create payment payload: fetch failed` |
| D6: Invalid Payment Payload | x402 Resource Server (`@x402/express`) | `402 {"error":"No matching payment requirements"}` |

---

## 13. Security Findings

1. **Agent Admin Mutation Protection (Verified):** Calling `signAuthEntryWithSigners` on `kit.rules.remove()` threw `Refusing a smart-account mutation on a generic signing path. Use the dedicated admin signing method.` Only passkey-authenticated `signAndSubmitAdmin()` can mutate rules/policies.
2. **Recipient Restrictions:** `SpendingLimitPolicy` (`CABXBYJNZ7IUW4G3D6BND5YCAQF3ASSDMDAOKQQ63UYFSO7WUU2TIP5G`) and `CallContract(USDC)` restrict the target token contract and cumulative rolling USDC spend, **not** the `transfer` `to` recipient address. Recipient allowlisting is not enforced by the installed policy contract.
3. **Secret Hygiene:** No `.env` or secret keys were committed or logged (`Select-String` scan for `S[A-Z2-7]{55}` returned 0 matches in `src/*.ts` and `package.json`).
4. **Experimental Status:** `smart-account-kit@0.11.1` and the Protocol 27 contracts are experimental and not independently audited for production mainnet funds.

---

## 14. Evidence Levels (L0–L5)

| Area | Level | Justification |
|---|---|---|
| Smart Account Creation, Rule, Policy, Revocation | **L5** | Executed live on Stellar Testnet with real on-chain tx hashes and readbacks |
| x402 Smart Account Payment (Policy-Aware Facilitator) | **L5** | Settled real `$0.02` USDC on Stellar Testnet (`0b3f2980...`), verified balances & policy history |
| Over-Limit Rejection & Failure Modes (A–D) | **L5** | Verified live against Stellar Testnet RPC and x402 HTTP server |
| Coinbase Hosted Facilitator Compatibility | **L5 (FAIL)** | Tested live against `https://x402.org/facilitator` and recorded exact `402` error |

---

## 15. Remaining Blockers

1. **Coinbase Hosted Facilitator (`https://x402.org/facilitator`):** Cannot settle Smart Account x402 transactions until its `maxTransactionFeeStroops` ceiling is raised above 50,000 stroops AND its `@x402/stellar` dependency tolerates non-`transfer` auxiliary contract events.
2. **`@x402/stellar@2.34.0` Upstream Bug:** `validateSimulationEvents()` must ignore auxiliary contract events (e.g., `SpendingLimitPolicy` events) instead of returning `invalid_exact_stellar_payload_event_not_transfer`.

---

## 16. Recommended Next Step

**Proceed to Stage 1 (MVP Architecture & Build)** using **OrbitGrant's own backend x402 facilitator** (`@x402/stellar/exact/facilitator` with `maxTransactionFeeStroops: 5_000_000` and the `validateSimulationEvents` auxiliary-event filter) for all Smart Account x402 settlements on Stellar Testnet, while filing/tracking the upstream `@x402/stellar` PR for `validateSimulationEvents`.
