# ORBITGRANT — SOROBAN FEE FORENSICS REPORT (STAGE 3.2)

**Date:** 2026-12-22  
**Network:** Stellar Testnet (`stellar:testnet`, `Test SDF Network ; September 2015`, Protocol 30 at ledger `6382950–6382957`)  
**Fee Policy Preserved:** `X402_PAYMENT: 5,000,000` | `CREATE_WALLET: 100,000,000` | `OWNER_ADMIN_OPERATION: 15,000,000` | `ADD_CONTEXT_RULE: 320,000,000`

---

## 1. Executive Summary & Root Cause Classification

**Primary Root Cause:** **Soroban Testnet Network-Wide Resource / State-Rent Fee Pricing Surge** (NOT inclusion-fee surge pricing, NOT archived-entry restoration, and NOT a transaction-construction or fee-calculation bug in OrbitGrant or `@x402/stellar`).

**Proof:** Comparing two identical successful Smart Account x402 `$0.02 USDC` transactions separated by ~64 minutes (`4c63f6db...` at ledger `6381778` vs `2dd22538...` at ledger `6382541`):
- CPU instructions were virtually identical (`3,351,879` vs `3,352,986`, +0.03%).
- `diskReadBytes` (`116`) and `writeBytes` (`804`) were **100% identical**.
- Footprint was **100% identical** (`10` `readOnly`, `4` `readWrite`).
- Inclusion fee was **100% identical** (`100` stroops).
- Yet `sorobanData.resourceFee` jumped **58.3x** from `4,464,752` stroops (`0.45 XLM`) to `260,515,281` stroops (`26.05 XLM`), and actual `fee_charged` jumped **58.4x** from `3,879,851` stroops (`0.39 XLM`) to `226,533,509` stroops (`22.65 XLM`).

---

## 2. Historical & Live Comparison Table

| Case / Transaction | Ledger / Time | `instructions` | `diskReadBytes` / `writeBytes` | Footprint (`RO` / `RW`) | `inclusionFee` | `sorobanData.resourceFee` / `minResourceFee` | `fee_charged` (or `max_fee`) | `restorePreamble` |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Baseline x402 Settlement** (`4c63f6db...`) | `6381778` (09:42:27Z) | `3,351,879` | `116` / `804` | `10` / `4` | `100` | `4,464,752` | `3,879,851` (`4,464,852`) | `false` |
| **Surge x402 Settlement** (`2dd22538...`) | `6382541` (10:46:02Z) | `3,352,986` | `116` / `804` | `10` / `4` | `100` | `260,515,281` | `226,533,509` (`260,515,381`) | `false` |
| **`add_context_rule`** (`9aeceb6f...`) | `6382810` (11:08:27Z) | `7,582,704` | `0` / `1,708` | `9` / `8` | `100` | `293,333,823` | `255,071,763` (`293,333,923`) | `false` |
| **Case A/B/C:** Fresh authorized (`CCAE...6VJX`, unsigned `USDC.transfer` sim) | `6382957` (11:20Z) | `1,848,357` | `116` / `412` | `3` / `3` | `100` | `88,283,687` | *(read-only sim)* | `false` |
| **Case D/E (1):** Previously used (`CCOW...IW5Q`, sim 1) | `6382957` (11:20Z) | `1,848,357` | `116` / `412` | `3` / `3` | `100` | `88,283,688` | *(read-only sim)* | `false` |
| **Case D/E (2):** Previously used (`CCOW...IW5Q`, sim 2) | `6382957` (11:20Z) | `1,848,357` | `116` / `412` | `3` / `3` | `100` | `88,283,688` | *(read-only sim)* | `false` |

---

## 3. Sanitized Raw Evidence

### A. Horizon `/fee_stats` at Ledger `6382950`
```json
{
  "last_ledger": "6382950",
  "last_ledger_base_fee": "100",
  "fee_charged": { "min": "100", "mode": "100", "p50": "100", "p80": "2289977", "p90": "36820007", "p95": "79626627", "p99": "221733214", "max": "321243635" }
}
```
Notice `mode` and `p50` inclusion fees remain `100` stroops (`p50 = 100`), while `p90–p99` Soroban resource fees across all Testnet Soroban transactions are `36.8M–221.7M` stroops.

### B. `2dd22538077273fcbae0df5c6f943e38cabfa4d1afbb0566837389e04223f1af` vs `4c63f6db9516e7008e25b9b484eba42f164875b1394806efb3cd95e182cb59e8`
- Both transactions emitted `29` diagnostic events, touched `10` read-only and `4` read-write ledger entries, read `116` disk bytes, wrote `804` bytes, and paid `100` stroops inclusion fee.
- Neither transaction triggered `restorePreamble` or archived-entry restoration.

---

## 4. State Archival & `restorePreamble` Analysis
- **Observed `restorePreamble`:** `false` across `2dd22538...`, `4c63f6db...`, `9aeceb6f...`, and all live `simulateTransaction` probes (`CCAE...6VJX`, `CCOW...IW5Q`).
- **Would adding a restoration operation reduce payment costs?** **No.** Because zero entries in the footprint are archived (`restorePreamble` is absent), adding a `RestoreFootprintOp` would only add extra transaction overhead without reducing the `minResourceFee` charged by Soroban Testnet's current resource/write-rent fee schedule.

---

## 5. Reproducibility, Optimization & Security Implications
- **Reproducibility:** 100% reproducible via read-only `simulateTransaction` against `https://soroban-testnet.stellar.org` (`USDC.transfer` returns `minResourceFee: 88,283,687` even before `__check_auth` + `SpendingLimitPolicy`, and `~260M+` stroops with full Smart Account auth).
- **Potential Optimization:** None on the client/contract side will bypass network-wide Soroban Testnet resource fee multipliers (`writeBytes: 804` is already minimal for SAC balance + `SpendingLimitPolicy` history vector update). Keeping `SpendingLimitPolicy` history compact (single rolling window) is already optimal.
- **Security Implications:** Keeping `X402_PAYMENT` strictly capped at `5,000,000` stroops (`0.50 XLM`) **correctly protects** the facilitator/sponsor wallet from draining XLM during Testnet resource-fee spikes (`fail-closed` behavior).
- **Feasibility Under Strict `5,000,000` Stroop Ceiling:** **Not currently feasible on live Stellar Testnet** while Testnet's Soroban resource fee multiplier prices an `804`-byte / `3.35M`-instruction transfer at `~226M–260M` stroops (`> 50x` the normal `3.88M` stroops baseline). When Testnet resource pricing returns to baseline (`~3.88M` stroops, as observed at `09:42:27Z`), live settlement succeeds cleanly under the `5,000,000` stroop ceiling.
