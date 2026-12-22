# ORBITGRANT — TEST PLAN (STAGE 1)

1. **Facilitator Patch Adversarial Suite (`backend/tests/facilitator.test.ts`):**
   - Test all 10 required adversarial cases against `filterAndValidateSimulationEvents()`:
     1. `fn_call` event before `transfer` -> PASS
     2. `verify` event before `transfer` -> PASS
     3. `enforce` event before `transfer` -> PASS
     4. Failed diagnostic `transfer` event (`inSuccessfulContractCall: false`) -> REJECT
     5. Wrong token contract -> REJECT
     6. Wrong sender -> REJECT
     7. Wrong recipient -> REJECT
     8. Wrong amount -> REJECT
     9. Multiple `transfer` events -> REJECT
     10. No valid `transfer` event -> REJECT
2. **Fee Safety Tests (`backend/tests/fee-safety.test.ts`):**
   - Verify fee ceiling rejects estimates above `maxTransactionFeeStroops` and accepts valid Smart Account estimates within ceiling.
3. **Stage 0 POC Regression (`poc/`):**
   - Re-run `cd poc && npx tsx src/run-poc.ts` to confirm baseline remains green.
4. **Frontend Typecheck, Lint & Production Build (`web/`):**
   - `npm run typecheck`, `npm run lint`, `npm run build`.
5. **Browser E2E & Accessibility (`web/` + Playwright + Chromium WebAuthn Virtual Authenticator):**
   - Real browser `navigator.credentials.create` / `get` via CDP `WebAuthn.addVirtualAuthenticator`.
   - Complete user journey: Create passkey smart wallet -> fund Testnet USDC -> register Ed25519 agent + 0.03 USDC cap -> execute `$0.02` x402 research report purchase -> verify real tx hash -> attempt second `$0.02` over-limit purchase & verify rejection -> revoke agent -> verify post-revocation rejection -> verify owner rule `#0` remains intact.
   - Verify desktop (`1440x900`) and mobile (`375x812`) responsive layout + keyboard/ARIA accessibility + capture screenshots.
6. **Secret Scan:**
   - Verify zero Stellar secret keys (`S[A-Z2-7]{55}`) or `.env` files in repo.
7. **Stage 2 Adversarial Security & Reliability Suite (`backend/tests/security-adversarial.test.ts`):**
   - Covers 27 adversarial & reliability scenarios across relayer XDR/auth validation, replay/idempotency, rate-limit & global sponsor budget exhaustion, oversized payloads (`413`), network mismatch (`400`), facilitator fail-closed event filtering, bounded RPC polling timeout, safe Friendbot Horizon pre-check & permanent-4xx non-retry, and structured log secret redaction.
