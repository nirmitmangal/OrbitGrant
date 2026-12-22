# ORBITGRANT — STAGE 3.2A: FINAL RESOURCE FEE BREAKDOWN ADDENDUM

**Method:** Direct Soroban RPC `getTransaction()` + `sdk17.rpc.inspectChargedFees(rpcTx)` (`@stellar/stellar-sdk@17.5.0`) + Horizon `/transactions/{hash}` on Stellar Testnet.  
**Fee Policy:** Unchanged (`X402_PAYMENT: 5,000,000` stroops). No live transactions submitted.

---

## 1. Exact Charged Fee Breakdown (`rpc.inspectChargedFees`)

| Field (stroops, unless noted) | `4c63f6db...` (Ledger `6381778`, `09:42:27Z`) | `2dd22538...` (Ledger `6382541`, `10:46:02Z`) | Delta / Ratio |
| :--- | :--- | :--- | :--- |
| **Declared Total Fee (`declared.max`)** | `4,464,852` | `260,515,381` | `+256,050,529` (`58.3x`) |
| **Declared Resource Fee (`declared.resource`)** | `4,464,752` | `260,515,281` | `+256,050,529` (`58.3x`) |
| **Declared Inclusion Fee (`declared.inclusion`)** | `100` | `100` | `0` (`1.0x`) |
| **Charged Total Fee (`charged.total`)** | **`3,879,851`** | **`226,533,509`** | `+222,653,658` (`58.4x`) |
| **Charged Inclusion Fee (`charged.inclusion`)** | `100` | `100` | `0` (`1.0x`) |
| **Charged Resource Total (`charged.resource.total`)** | `3,879,751` | `226,533,409` | `+222,653,658` (`58.4x`) |
| **Non-Refundable Resource Fee (`nonRefundable`)** | **`11,632`** | **`11,632`** | **`0` (`1.0x` — IDENTICAL)** |
| **Refundable Resource Fee (`refundable`)** | `3,868,119` | `226,521,777` | `+222,653,658` (`58.6x`) |
| **Actual Rent Charged (`rent`)** | **`3,866,224`** | **`226,519,882`** | **`+222,653,658` (`58.6x`)** |
| **Events + Return Value Fee (`refundable - rent`)** | **`1,895`** | **`1,895`** | **`0` (`1.0x` — IDENTICAL)** |
| **Refunded Amount (`refunded`)** | `585,001` | `33,981,872` | `+33,396,871` |

---

## 2. Transaction Size, Events, Return Value, CPU & Footprint Comparison

| Metric | `4c63f6db...` | `2dd22538...` | Match? |
| :--- | :--- | :--- | :--- |
| **Envelope Size (`envelopeBytes`)** | `1,780` bytes | `1,780` bytes | **Identical** |
| **Return Value Size (`returnValBytes`)** | `4` bytes (`scvVoid`) | `4` bytes (`scvVoid`) | **Identical** |
| **Diagnostic Events Size (`diagnosticEventsTotalBytes`)** | `4,924` bytes (`29` events) | `4,924` bytes (`29` events) | **Identical** |
| **CPU Instructions (`instructions`)** | `3,351,879` | `3,352,986` | Virtually identical (`+0.03%`) |
| **Disk Read / Write Bytes** | `116` / `804` | `116` / `804` | **Identical** |
| **Footprint (`readOnly` / `readWrite`)** | `10` / `4` | `10` / `4` | **Identical** |

---

## 3. Conclusive Attribution

1. **Inclusion-Fee Surge Pricing:** **Ruled out.** Both transactions paid exactly `100` stroops (`charged.inclusion = 100`).
2. **CPU / Read / Write / Bandwidth Resource-Rate Changes:** **Ruled out.** `charged.resource.nonRefundable` is **exact to the stroop (`11,632` vs `11,632`)**.
3. **Events & Return-Value Charges:** **Ruled out.** `refundable - rent` is **exact to the stroop (`1,895` vs `1,895`)**, with identical `4,924`-byte events and `4`-byte return value.
4. **TTL-Extension Rent (`charged.resource.rent`):** **100% CONFIRMED CAUSE.** `99.994%` of `2dd22538...`'s total fee (`226,519,882` of `226,533,509` stroops) is **Soroban state-rent (`rent`)** charged on the live ledger entries in the footprint (such as the shared Testnet USDC SAC / `SpendingLimitPolicy` / `Ed25519Verifier` contract instances or persistent entries whose TTL was extended or repriced by Soroban Testnet's state-rent fee schedule at ledger `6382541`) — even though `restorePreamble` was absent (`false`).
