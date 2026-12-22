"use client";

import { useState } from "react";
import { motion } from "motion/react";
import { Copy, Check, RefreshCw, Plus, ShieldCheck } from "lucide-react";
import { formatUsdcFromStroops } from "@/lib/config";
import { WalletCustodyGlyph } from "@/components/vector/ProductInstruments";

interface WalletConstellationProps {
  walletAddress: string | null;
  usdcBalanceStroops: bigint;
  credentialId: string | null;
  ownerRulePresent: boolean;
  network: string;
  busy: boolean;
  onFundUsdc: () => void;
  onRefresh: () => void;
}

export function WalletConstellation({
  walletAddress,
  usdcBalanceStroops,
  credentialId,
  ownerRulePresent,
  network,
  busy,
  onFundUsdc,
  onRefresh,
}: WalletConstellationProps) {
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    if (!walletAddress) return;
    await navigator.clipboard.writeText(walletAddress);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }

  return (
    <motion.section
      aria-labelledby="constellation-heading"
      initial={{ opacity: 0, y: 14 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.15 }}
      transition={{ duration: 0.4, ease: [0.2, 0, 0, 1] }}
      style={{
        paddingTop: 52,
        paddingBottom: 52,
        borderBottom: "1px solid var(--hairline)",
      }}
    >
      <div className="container-editorial">
        <div style={{ marginBottom: 24 }}>
          <div className="eyebrow" style={{ color: "var(--tech-navy)" }}>
            03 / CUSTODY TELEMETRY
          </div>
          <h2
            id="constellation-heading"
            className="font-display"
            style={{
              fontSize: "clamp(2.1rem, 3.6vw, 2.85rem)",
              lineHeight: 1,
              textTransform: "uppercase",
              margin: "6px 0 0",
            }}
          >
            Wallet Identity & Balance
          </h2>
        </div>

        <div className="custody-grid">
          {/* PRIMARY FOCUS: USDC Balance + Funding Actions */}
          <div
            className="surface-paper"
            style={{
              padding: "24px",
              display: "flex",
              flexDirection: "column",
              justifyContent: "space-between",
              gap: 20,
            }}
          >
            <div>
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: 12,
                }}
              >
                <span style={{ fontSize: 13, fontWeight: 600, color: "var(--ink-muted)" }}>
                  Available USDC Balance (SAC)
                </span>
                <span className="pill pill-muted-light mono">{network}</span>
              </div>

              <div
                data-testid="usdc-balance"
                className="mono"
                style={{
                  fontSize: "clamp(2.2rem, 4.5vw, 3.1rem)",
                  fontWeight: 600,
                  lineHeight: 1.08,
                  marginTop: 12,
                  color: walletAddress ? "var(--ink)" : "var(--ink-muted)",
                }}
              >
                {walletAddress
                  ? `${formatUsdcFromStroops(usdcBalanceStroops)} USDC`
                  : "UNINITIALIZED"}
              </div>
              <p
                style={{
                  margin: "8px 0 0",
                  fontSize: 14,
                  color: "var(--ink-muted)",
                }}
              >
                {walletAddress
                  ? "Live Soroban Asset Contract balance held directly by your Smart Account."
                  : "Create or connect a passkey wallet above to read live Testnet USDC."}
              </p>
            </div>

            {walletAddress && (
              <div
                style={{
                  display: "flex",
                  gap: 10,
                  flexWrap: "wrap",
                  paddingTop: 14,
                  borderTop: "1px solid var(--hairline)",
                }}
              >
                <button
                  type="button"
                  className="btn-editorial btn-editorial-signal"
                  disabled={busy}
                  onClick={onFundUsdc}
                >
                  <Plus size={15} />
                  +0.50 Testnet USDC
                </button>
                <button
                  type="button"
                  className="btn-editorial btn-editorial-secondary"
                  disabled={busy}
                  onClick={onRefresh}
                >
                  <RefreshCw size={14} />
                  Refresh Chain
                </button>
              </div>
            )}
          </div>

          {/* SECONDARY + SUPPORTING: Smart Account Identity & Security Posture */}
          <div
            className="surface-paper"
            style={{
              padding: "24px",
              display: "flex",
              flexDirection: "column",
              justifyContent: "space-between",
              gap: 20,
            }}
          >
            <div style={{ display: "flex", alignItems: "flex-start", gap: 16 }}>
              <WalletCustodyGlyph connected={Boolean(walletAddress)} />
              <div style={{ minWidth: 0, flex: 1 }}>
                <div style={{ fontSize: 13, fontWeight: 600, color: "var(--ink-muted)" }}>
                  Smart Account Contract (C-Address)
                </div>
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 8,
                    marginTop: 6,
                    flexWrap: "wrap",
                  }}
                >
                  <span
                    className="mono"
                    data-testid="wallet-address"
                    style={{
                      fontSize: 13,
                      fontWeight: 500,
                      wordBreak: "break-all",
                      color: walletAddress ? "var(--ink)" : "var(--ink-muted)",
                    }}
                  >
                    {walletAddress ?? "Disconnected — awaiting WebAuthn passkey"}
                  </span>
                  {walletAddress && (
                    <button
                      type="button"
                      aria-label="Copy Smart Account address"
                      onClick={handleCopy}
                      className="btn-editorial btn-editorial-secondary"
                      style={{ minHeight: 32, padding: "4px 10px", fontSize: 12 }}
                    >
                      {copied ? (
                        <>
                          <Check size={13} /> Copied
                        </>
                      ) : (
                        <>
                          <Copy size={13} /> Copy
                        </>
                      )}
                    </button>
                  )}
                </div>
              </div>
            </div>

            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))",
                gap: 16,
                paddingTop: 16,
                borderTop: "1px solid var(--hairline)",
              }}
            >
              <div>
                <div style={{ fontSize: 12, fontWeight: 600, color: "var(--ink-muted)" }}>
                  Passkey Verification
                </div>
                <div style={{ marginTop: 6 }}>
                  {credentialId ? (
                    <span className="pill pill-teal-light">WebAuthn Verified</span>
                  ) : (
                    <span className="pill pill-muted-light">Standby</span>
                  )}
                </div>
              </div>

              <div>
                <div style={{ fontSize: 12, fontWeight: 600, color: "var(--ink-muted)" }}>
                  Owner Management
                </div>
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 6,
                    marginTop: 6,
                    fontSize: 14,
                    fontWeight: 600,
                  }}
                >
                  <ShieldCheck
                    size={16}
                    color={ownerRulePresent ? "var(--success-teal)" : "var(--ink-muted)"}
                  />
                  <span>
                    {walletAddress
                      ? ownerRulePresent
                        ? "Rule #0 Intact"
                        : "Verifying Rule #0"
                      : "Unbound"}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </motion.section>
  );
}
