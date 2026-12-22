# ORBITGRANT — ARCHITECTURE (STAGE 1)

## System Topology (Stellar Testnet Only)

```
+-------------------------------------------------------------------+
|  Browser (Next.js App Router — http://127.0.0.1:3000)             |
|                                                                   |
|  1. Owner Passkey (Browser WebAuthn -> WebAuthnVerifier C...)     |
|  2. Ephemeral Agent Ed25519 Key (Memory Only — never persisted)   |
|  3. SmartAccountKit 0.11.1 (Stellar SDK v14)                      |
|  4. createSmartAccountX402Signer (base64 XDR bridge -> SDK v17)   |
|  5. x402Client + ExactStellarScheme (@x402/stellar 2.34.0)        |
+----------------------------------+--------------------------------+
                                   | HTTP (CORS: http://127.0.0.1:3000)
                                   v
+-------------------------------------------------------------------+
|  Backend (Express — http://127.0.0.1:4000)                        |
|                                                                   |
|  - GET  /api/health                                               |
|  - GET  /api/network                                              |
|  - GET  /api/facilitator/supported                                |
|  - POST /api/facilitator/verify   (PolicyAwareStellarScheme)      |
|  - POST /api/facilitator/settle   (PolicyAwareStellarScheme)      |
|  - GET  /api/research/report      (x402 paymentMiddleware $0.02)  |
|  - POST /api/testnet/relayer      (Hardened Testnet Sponsor)      |
|    - XDR & allowlist validation (relayer-security.ts)             |
|    - LayeredRateLimiter + Global Sponsor Budget (rate-limiter.ts) |
|    - RelayerIdempotencyStore + Nonce Replay Guard                 |
|    - Structured Redacted JSON Logger (logger.ts)                  |
|    - Horizon/RPC Resilience (resilience.ts)                       |
+----------------------------------+--------------------------------+
                                   | Soroban RPC + Horizon Testnet
                                   v
+-------------------------------------------------------------------+
|  Stellar Testnet (Test SDF Network ; September 2015)              |
|  - Smart Account WASM: 1b5f4534... (legacy-concat)                |
|  - WebAuthn Verifier:  CC7EKIHQ...                                |
|  - Ed25519 Verifier:   CAAVTMCB...                                |
|  - SpendingLimitPolicy: CABXBYJN...                               |
|  - Testnet USDC SAC:   CBIELTK6...                                |
+-------------------------------------------------------------------+
```

## Key Architectural Decisions
1. **SDK Version Boundary:** `smart-account-kit@0.11.1` uses `@stellar/stellar-sdk@14`, while `@x402/stellar@2.34.0` bundles `@stellar/stellar-sdk@17` (CAP-71 `sorobanCredentialsAddressV2`). All cross-SDK `SorobanAuthorizationEntry` exchanges use canonical base64 XDR strings (`toXdr("base64")` / `fromXdr(b64, "base64")`).
2. **Facilitator Patch Without Mutating `node_modules`:** `PolicyAwareStellarScheme` subclasses/wraps `@x402/stellar/exact/facilitator`'s `ExactStellarScheme`, overriding `validateSimulationEvents()` to skip unsuccessful diagnostic events and non-`transfer` auxiliary contract events (e.g., `SpendingLimitPolicy`), while failing closed on any suspicious, wrong-contract, wrong-sender, wrong-recipient, wrong-amount, or duplicate `transfer` event.
3. **Ephemeral In-Memory Agent Keys:** Agent Ed25519 secret keys live strictly in React memory (`useRef`/state), never in `localStorage`, `sessionStorage`, URLs, logs, or backend requests.
4. **Owner Recovery Guarantee:** Before revoking or expiring an agent rule, the UI verifies that owner management rule `id: 0` (passkey signer) remains active on-chain.
5. **No Database / No Generative AI:** State is read directly from Stellar Testnet RPC/Horizon; the research endpoint returns deterministic structured research data.
6. **Stage 2 Relayer & Resilience Hardening:** `POST /api/testnet/relayer` validates Soroban `HostFunction` + `SorobanAuthorizationEntry` XDR on the server before simulation and sponsor signing, enforces `LayeredRateLimiter` (single-instance in-memory; requires shared store such as Redis before multi-instance deployment) and `RelayerIdempotencyStore`, and uses `safeFundTestnetAccount` (Horizon `404` pre-check before Friendbot retry) plus bounded `pollTransactionWithVerification`. Note: `SpendingLimitPolicy` enforces cumulative USDC spending caps per 720-ledger window, not recipient allowlisting.
