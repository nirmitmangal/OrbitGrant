"use client";

import { formatUsdcFromStroops } from "@/lib/config";
import { AuthorityFlightPlot } from "@/components/vector/AuthorityFlightPlot";
import type { OrbitalEventPulse } from "@/types/orbitgrant";

interface HeroObservatoryProps {
  connected: boolean;
  agentActive: boolean;
  revoked: boolean;
  spendingLimitStroops: bigint;
  spentStroops: bigint;
  pulse: OrbitalEventPulse;
  busy: boolean;
  webAuthnSupported: boolean;
  onCreateWallet: () => void;
  onConnectWallet: () => void;
}

const FULL_ORBIT_FACTS = [
  "Six Stellar protocol upgrades",
  "More than $5B in tokenized real-world assets",
  "$18.5B monthly payment volume in October 2026",
  "Agentic payments becoming available",
];

export function HeroObservatory({
  connected,
  agentActive,
  revoked,
  spendingLimitStroops,
  spentStroops,
  pulse,
  busy,
  webAuthnSupported,
  onCreateWallet,
  onConnectWallet,
}: HeroObservatoryProps) {
  const remainingStroops =
    spendingLimitStroops > spentStroops
      ? spendingLimitStroops - spentStroops
      : 0n;

  const hasActivePolicy = connected && agentActive && spendingLimitStroops > 0n;

  return (
    <section
      aria-label="The Orbital Ledger Hero"
      style={{
        backgroundColor: "var(--paper)",
        color: "var(--ink)",
        paddingTop: 32,
        paddingBottom: 0,
      }}
    >
      <div className="container-editorial">
        {/* Top Publication Marker */}
        <div
          className="mono"
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 12,
            flexWrap: "wrap",
            fontSize: 11,
            color: "var(--ink-muted)",
            marginBottom: 14,
          }}
        >
          <span>THE ORBITAL LEDGER · PROGRAMMABLE AGENT CUSTODY</span>
          <span>NETWORK: STELLAR:TESTNET · WINDOW: 720 LEDGERS</span>
        </div>

        {/* Dominant Condensed Uppercase Headline */}
        <h1
          className="font-display"
          style={{
            margin: 0,
            fontSize: "clamp(3.3rem, 9.2vw, 7.4rem)",
            lineHeight: 0.9,
            textTransform: "uppercase",
            color: "var(--ink)",
          }}
        >
          THE AGENT GETS A BUDGET.
          <br />
          <span
            style={{
              backgroundColor: "var(--signal-yellow)",
              color: "var(--signal-ink)",
              padding: "0 10px",
              display: "inline-block",
              marginTop: 4,
            }}
          >
            NOT THE KEYS.
          </span>
        </h1>

        {/* Asymmetric Copy + Actions + 3-Value Hero Data Story */}
        <div className="ledger-hero-meta">
          <div>
            <p
              style={{
                margin: "0 0 18px",
                fontSize: 16,
                lineHeight: 1.55,
                color: "var(--ink)",
                maxWidth: 420,
              }}
            >
              Grant autonomous agents bounded USDC spending authority. Stellar
              enforces the limit on-chain.
            </p>

            <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
              <button
                type="button"
                className="btn-editorial btn-editorial-signal"
                disabled={busy || !webAuthnSupported}
                onClick={onCreateWallet}
              >
                CREATE PASSKEY WALLET
              </button>
              <button
                type="button"
                className="btn-editorial btn-editorial-secondary"
                disabled={busy || !webAuthnSupported}
                onClick={onConnectWallet}
              >
                CONNECT EXISTING WALLET
              </button>
            </div>

            {!webAuthnSupported && (
              <p
                className="mono"
                style={{ marginTop: 10, fontSize: 12, color: "var(--error-rust)" }}
              >
                Browser WebAuthn unavailable. Use Chrome or Edge on localhost/HTTPS.
              </p>
            )}
          </div>

          <div className="ledger-figures-row" aria-label="On-chain spending authority summary">
            <div style={{ borderLeft: "2px solid var(--ink)", paddingLeft: 14 }}>
              <div className="mono" style={{ fontSize: 11, color: "var(--ink-muted)" }}>
                SPENDING CAP
              </div>
              <div
                className="font-display"
                style={{ fontSize: "clamp(2.2rem, 3.8vw, 3.2rem)", lineHeight: 1, marginTop: 6 }}
              >
                {hasActivePolicy
                  ? `${formatUsdcFromStroops(spendingLimitStroops)}`
                  : connected
                    ? "0.0000"
                    : "UNINIT"}
              </div>
              <div className="mono" style={{ fontSize: 11, color: "var(--ink-muted)", marginTop: 4 }}>
                {hasActivePolicy ? "USDC · 720 LEDGERS" : "PASSKEY REQUIRED"}
              </div>
            </div>

            <div style={{ borderLeft: "2px solid var(--ink)", paddingLeft: 14 }}>
              <div className="mono" style={{ fontSize: 11, color: "var(--ink-muted)" }}>
                SPENT
              </div>
              <div
                className="font-display"
                style={{ fontSize: "clamp(2.2rem, 3.8vw, 3.2rem)", lineHeight: 1, marginTop: 6 }}
              >
                {hasActivePolicy
                  ? `${formatUsdcFromStroops(spentStroops)}`
                  : connected
                    ? "0.0000"
                    : "—"}
              </div>
              <div className="mono" style={{ fontSize: 11, color: "var(--ink-muted)", marginTop: 4 }}>
                {hasActivePolicy ? "USDC CONSUMED" : "NO ACTIVE GRANT"}
              </div>
            </div>

            <div style={{ borderLeft: "2px solid var(--success-teal)", paddingLeft: 14 }}>
              <div className="mono" style={{ fontSize: 11, color: "var(--ink-muted)" }}>
                AVAILABLE
              </div>
              <div
                className="font-display"
                style={{
                  fontSize: "clamp(2.2rem, 3.8vw, 3.2rem)",
                  lineHeight: 1,
                  marginTop: 6,
                  color: hasActivePolicy ? "var(--success-teal)" : "var(--ink)",
                }}
              >
                {hasActivePolicy
                  ? `${formatUsdcFromStroops(remainingStroops)}`
                  : connected
                    ? "0.0000"
                    : "—"}
              </div>
              <div className="mono" style={{ fontSize: 11, color: "var(--ink-muted)", marginTop: 4 }}>
                {hasActivePolicy ? "USDC REMAINING" : "STELLAR:TESTNET"}
              </div>
            </div>
          </div>
        </div>

        {/* Signature Artwork: Authority Flight Plot */}
        <div style={{ marginTop: 28 }}>
          <AuthorityFlightPlot
            connected={connected}
            agentActive={agentActive}
            revoked={revoked}
            spendingLimitStroops={spendingLimitStroops}
            spentStroops={spentStroops}
            pulse={pulse}
          />
        </div>
      </div>

      {/* Full Orbit 2026 Year-in-Review Publication Strip */}
      <div className="publication-strip" style={{ marginTop: 28 }}>
        {FULL_ORBIT_FACTS.map((fact, idx) => (
          <div key={fact} className="publication-strip-item">
            <span className="mono" style={{ fontSize: 10, color: "var(--ink-muted)", marginRight: 8 }}>
              0{idx + 1} / 2026
            </span>
            <span style={{ fontWeight: 500 }}>{fact}</span>
          </div>
        ))}
      </div>
    </section>
  );
}
