# ORBITGRANT — LESSONS AND INCIDENTS

## Incident 1: Coinbase Hosted Facilitator Fee Ceiling (`invalid_exact_stellar_payload_fee_exceeds_maximum`)
- **Stage:** Stage 0
- **Root Cause:** `https://x402.org/facilitator` uses `@x402/stellar`'s default `maxTransactionFeeStroops = 50_000` (0.005 XLM). Soroban Smart Account transactions invoke `__check_auth` + external verifier + `SpendingLimitPolicy`, exceeding 50,000 stroops.
- **Mitigation:** Run OrbitGrant's own backend facilitator with a measured, justified `maxTransactionFeeStroops` ceiling on Testnet.

## Incident 2: `@x402/stellar@2.34.0` `validateSimulationEvents` Rejects Policy Events (`invalid_exact_stellar_payload_event_not_transfer`)
- **Stage:** Stage 0 (Ref: `x402-foundation/x402#4788`)
- **Root Cause:** `ExactStellarScheme.validateSimulationEvents()` returns `invalid_exact_stellar_payload_event_not_transfer` on the first contract event whose `topics[0]` is not `"transfer"`. `SpendingLimitPolicy` emits its own contract event during `__check_auth`.
- **Mitigation:** `PolicyAwareStellarScheme` in `backend/src/policy-aware-stellar-scheme.ts` filters out unsuccessful diagnostic events and non-`transfer` auxiliary events while failing closed on any invalid, wrong-asset, wrong-party, wrong-amount, or duplicate `transfer` event.

## Incident 3: `@stellar/stellar-sdk` v14 vs v17 XDR Incompatibility
- **Stage:** Stage 0
- **Root Cause:** `smart-account-kit@0.11.1` uses SDK v14, while `@x402/stellar@2.34.0` uses SDK v17 (CAP-71 `sorobanCredentialsAddressV2`).
- **Mitigation:** Always cross the boundary using canonical base64 XDR strings (`toXdr("base64")` / `fromXdr(b64, "base64")`).

## Incident 4: `@stellar/stellar-sdk` v17 `fromXDR` Uses `.type` and Plain Properties Instead of `.switch().name`
- **Stage:** Stage 2
- **Root Cause:** In `@x402/stellar@2.34.0`'s bundled `@stellar/stellar-sdk@17.5.0`, `HostFunction.fromXDR` / `SorobanAuthorizationEntry.fromXDR` return objects with `.type` string discriminants and property accessors (e.g., `hostFunction.invokeContract`, `executable.wasm`) rather than v14 `.switch().name` methods.
- **Mitigation:** `backend/src/relayer-security.ts` uses `xdrType()` and `xdrProp()` adapters supporting both v14 and v17 XDR representations, verified by `backend/tests/security-adversarial.test.ts`.
