# ORBITGRANT — JUDGE Q&A

1. **Why does OrbitGrant exist?**  
   AI agents need to pay for APIs via x402, but giving an agent a raw private key exposes the entire wallet. OrbitGrant lets a human owner keep root custody via a browser passkey while delegating a bounded, revocable USDC allowance on-chain.
2. **Why not just give an agent a normal Stellar G-account?**  
   A normal G-account gives the holder full signing authority over every asset and operation. A Smart Account (`C...`) enforces per-contract scoping (`CallContract(USDC)`), rolling ledger spending limits (`SpendingLimitPolicy`), and expiration (`valid_until`) inside `__check_auth`.
3. **What does Stellar enforce on-chain?**  
   Protocol 27 OpenZeppelin Smart Account contracts enforce: (a) owner WebAuthn P-256 verification on Rule #0, (b) agent Ed25519 signature verification on Rule #1, (c) `CallContract(USDC)` scope, (d) `SpendingLimitPolicy` cumulative cap per 720-ledger window, and (e) rule expiration (`valid_until`).
4. **How does Smart Account Kit participate?**  
   `smart-account-kit@0.11.1` manages WebAuthn passkey registration/signing, `ContextRule` creation/revocation, and `signAuthEntryWithSigners()` for agent Ed25519 authorization.
5. **How does x402 work in this implementation?**  
   `GET /api/research/report` uses `@x402/express` `paymentMiddleware` (`$0.02 USDC` on `stellar:testnet`). The browser's `x402Client` uses `createSmartAccountX402Signer` to produce a Soroban authorization entry signed by the ephemeral agent key and sends it in `PAYMENT-SIGNATURE`.
6. **Why is the facilitator policy-aware?**  
   Coinbase's hosted `x402.org/facilitator` rejects Smart Account payments for two verified reasons: (1) default `50,000` stroops fee ceiling is below Smart Account simulation fees (`~3.9M` stroops), and (2) `@x402/stellar@2.34.0` fails on auxiliary `SpendingLimitPolicy` events (`x402#4788`). OrbitGrant's `PolicyAwareStellarScheme` runs locally with a `5,000,000` stroop Testnet ceiling and a fail-closed event filter.
7. **How are auxiliary contract events handled?**  
   `filterAndValidateSimulationEvents()` skips unsuccessful diagnostic events and non-`transfer` policy events (`fn_call`, `verify`, `enforce`), while passing **every** `transfer` event (including malformed or unexpected-contract transfers) to `ExactStellarScheme` so validation always fails closed.
8. **How is spending measured?**  
   `SpendingLimitPolicy` tracks cumulative USDC stroops transferred by the Smart Account over a rolling `720`-ledger window (~1 hour on Testnet) and rejects any transfer that would exceed the configured limit.
9. **Can an agent modify its own permissions?**  
   No. The agent's `ContextRule` is scoped strictly to `CallContract(USDC)`. Attempting to invoke Smart Account admin methods (`add_signer`, `remove_context_rule`, etc.) fails on-chain and is also blocked by `smart-account-kit` and the relayer allowlist.
10. **How does owner revocation work?**  
    The owner signs `remove_context_rule` with their WebAuthn passkey. Once settled on Stellar Testnet, the agent's Ed25519 key is immediately rejected on any subsequent payment attempt, while Owner Rule #0 remains intact.
11. **How are private keys protected?**  
    The owner's WebAuthn P-256 key never leaves the OS/browser authenticator. The agent's Ed25519 secret key exists only in React memory (`0` entries in `localStorage`/`sessionStorage`, verified by E2E). `FACILITATOR_SECRET_KEY` stays strictly on the backend and is scrubbed from logs (`[REDACTED_STELLAR_SECRET]`).
12. **What happens if the facilitator goes offline?**  
    `/api/health` and `/api/ready` fail cleanly (`503` when RPC is unreachable), Mission Dispatch displays an explicit error without faking settlement, and no USDC moves.
13. **What happens if the RPC times out?**  
    `pollTransactionWithVerification()` stops after bounded polls and throws `RPC_POLL_TIMEOUT` instead of returning fake success; `safeFundTestnetAccount()` checks Horizon (`404` vs `200`) before retrying Friendbot.
14. **Is there recipient allowlisting?**  
    **No.** Current `SpendingLimitPolicy` enforces cumulative USDC spending caps per ledger window, not arbitrary payee allowlisting.
15. **What has not been verified?**  
    Multi-instance horizontal scaling (current rate limiter/idempotency store is in-memory single-instance), independent third-party audit of `smart-account-kit@0.11.1` contracts, and Mainnet execution.
16. **What are the Mainnet limitations?**  
    OrbitGrant is strictly `stellar:testnet` only. Moving to Mainnet would require an audited Smart Account deployment, Redis-backed rate limiting/idempotency, Mainnet USDC liquidity/fee tuning, and external security review.

---

## Claim Classification
- **Live Verified (Stellar Testnet):** Passkey wallet creation, Testnet USDC funding, `SpendingLimitPolicy` rule creation, `$0.02` x402 settlement, over-limit on-chain rejection, agent revocation, Owner Rule #0 preservation.
- **Local Test Simulations:** Adversarial HTTP/XDR/rate-limit/idempotency/Friendbot-timeout/RPC-timeout tests (`backend/tests/*.test.ts` — 33 tests).
- **Planned (Post-Hackathon):** Redis-backed distributed rate limiting, optional payee allowlist policy contract.
- **Unverified:** Mainnet deployment, multi-region failover, external smart-contract audit.
