"use client";

import { motion } from "motion/react";
import { Send, ExternalLink, AlertTriangle, CheckCircle2 } from "lucide-react";
import { ReportProvenanceSeal } from "@/components/vector/ProductInstruments";
import type { DispatchStepIndex, ResearchReport } from "@/types/orbitgrant";

interface MissionDispatchSectionProps {
  researchQuery: string;
  onQueryChange: (q: string) => void;
  dispatchStep: DispatchStepIndex;
  latestReport: ResearchReport | null;
  latestTxHash: string | null;
  dispatchError: string | null;
  canDispatch: boolean;
  busy: boolean;
  onRunDispatch: () => void;
}

const DISPATCH_STAGES = [
  { num: "01", label: "Research request", detail: "Structured query prepared" },
  { num: "02", label: "HTTP 402 requirements", detail: "Server challenges $0.02 USDC" },
  { num: "03", label: "Ed25519 authorization", detail: "Agent signs Protocol 27 digest" },
  { num: "04", label: "Stellar Testnet settlement", detail: "Policy-aware facilitator settles" },
  { num: "05", label: "Resource delivery", detail: "Verified field-note unlocked" },
];

function classifyRejection(errorMsg: string): string {
  if (errorMsg.includes("InvalidAction") || errorMsg.includes("spending")) {
    return "Spending limit exceeded or rule revoked";
  }
  if (errorMsg.includes("InvalidInput") || errorMsg.includes("expiration")) {
    return "Authorization expired or invalid";
  }
  if (errorMsg.includes("402") || errorMsg.includes("facilitator")) {
    return "Facilitator verification rejected";
  }
  if (errorMsg.includes("fetch") || errorMsg.includes("Network")) {
    return "Network unavailable";
  }
  return "Authorization rejected";
}

export function MissionDispatchSection({
  researchQuery,
  onQueryChange,
  dispatchStep,
  latestReport,
  latestTxHash,
  dispatchError,
  canDispatch,
  busy,
  onRunDispatch,
}: MissionDispatchSectionProps) {
  return (
    <motion.section
      aria-labelledby="dispatch-heading"
      initial={{ opacity: 0, y: 14 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.12 }}
      transition={{ duration: 0.4, ease: [0.2, 0, 0, 1] }}
      style={{
        paddingTop: 56,
        paddingBottom: 56,
        borderBottom: "1px solid var(--hairline)",
      }}
    >
      <div className="container-editorial">
        <div style={{ marginBottom: 28 }}>
          <div className="eyebrow" style={{ color: "var(--tech-navy)" }}>
            05 / MISSION CONTROL / PAYMENT DISPATCH
          </div>
          <h2
            id="dispatch-heading"
            className="font-display"
            style={{
              fontSize: "clamp(2.2rem, 3.8vw, 2.9rem)",
              lineHeight: 1,
              textTransform: "uppercase",
              margin: "6px 0 8px",
            }}
          >
            Autonomous x402 Request Console
          </h2>
          <p style={{ margin: 0, maxWidth: 620, color: "var(--ink-muted)", fontSize: 16 }}>
            Execute a live metered API call. The stepper advances only as each
            real x402 protocol stage completes on Stellar Testnet.
          </p>
        </div>

        {/* .dispatch-grid: Composer first on mobile, Journey left on desktop */}
        <div className="dispatch-grid">
          {/* LEFT (Desktop) / SECOND (Mobile): PAYMENT JOURNEY */}
          <div className="surface-paper" style={{ padding: "22px", borderRadius: 4 }}>
            <div className="eyebrow" style={{ color: "var(--tech-navy)", marginBottom: 14 }}>
              PAYMENT JOURNEY
            </div>
            <ol
              style={{
                listStyle: "none",
                margin: 0,
                padding: 0,
                position: "relative",
              }}
            >
              {DISPATCH_STAGES.map((stage, idx) => {
                const stepNum = (idx + 1) as DispatchStepIndex;
                const isCompleted = dispatchStep > stepNum || (dispatchStep === 5 && stepNum === 5 && !busy);
                const isCurrent = dispatchStep === stepNum && busy;

                return (
                  <li
                    key={stage.num}
                    style={{
                      display: "flex",
                      alignItems: "flex-start",
                      gap: 14,
                      padding: "12px 0",
                      borderBottom:
                        idx < DISPATCH_STAGES.length - 1
                          ? "1px solid var(--hairline)"
                          : "none",
                      opacity: isCurrent || isCompleted ? 1 : 0.62,
                    }}
                  >
                    <span
                      className="mono"
                      style={{
                        width: 28,
                        height: 28,
                        display: "inline-flex",
                        alignItems: "center",
                        justifyContent: "center",
                        fontSize: 11,
                        fontWeight: 600,
                        borderRadius: 2,
                        flexShrink: 0,
                        backgroundColor: isCurrent
                          ? "var(--signal-yellow)"
                          : isCompleted
                            ? "var(--success-teal)"
                            : "var(--paper-deep)",
                        color: isCompleted && !isCurrent ? "var(--paper)" : "var(--ink)",
                        border: "1px solid var(--ink)",
                      }}
                    >
                      {stage.num}
                    </span>
                    <div style={{ flex: 1 }}>
                      <div
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                          gap: 8,
                        }}
                      >
                        <span style={{ fontSize: 14, fontWeight: 600 }}>
                          {stage.label}
                        </span>
                        {isCurrent && (
                          <span className="pill pill-gold-dark">Active</span>
                        )}
                        {isCompleted && !isCurrent && (
                          <CheckCircle2 size={15} color="var(--success-teal)" />
                        )}
                      </div>
                      <div style={{ fontSize: 13, color: "var(--ink-muted)" }}>
                        {stage.detail}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ol>
          </div>

          {/* RIGHT (Desktop) / FIRST (Mobile): REQUEST COMPOSER + REPORT / REJECTION */}
          <div style={{ display: "grid", gap: 20 }}>
            <div className="surface-paper" style={{ padding: "24px", borderRadius: 4 }}>
              <div className="eyebrow" style={{ color: "var(--tech-navy)", marginBottom: 14 }}>
                REQUEST COMPOSER
              </div>

              <div style={{ display: "grid", gap: 16 }}>
                <div>
                  <label
                    htmlFor="research-query"
                    style={{ display: "block", fontSize: 14, fontWeight: 600, marginBottom: 6 }}
                  >
                    Research Query
                  </label>
                  <input
                    id="research-query"
                    className="input-editorial"
                    value={researchQuery}
                    onChange={(e) => onQueryChange(e.target.value)}
                  />
                </div>

                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(auto-fit, minmax(120px, 1fr))",
                    gap: 12,
                    padding: "12px 14px",
                    backgroundColor: "var(--paper)",
                    border: "1px solid var(--hairline)",
                  }}
                >
                  <div>
                    <div style={{ fontSize: 11, fontWeight: 600, color: "var(--ink-muted)" }}>
                      Cost
                    </div>
                    <div className="mono" style={{ fontSize: 15, fontWeight: 600 }}>
                      0.02 USDC
                    </div>
                  </div>
                  <div>
                    <div style={{ fontSize: 11, fontWeight: 600, color: "var(--ink-muted)" }}>
                      Protocol
                    </div>
                    <div className="mono" style={{ fontSize: 14 }}>
                      x402 v2 Exact
                    </div>
                  </div>
                  <div>
                    <div style={{ fontSize: 11, fontWeight: 600, color: "var(--ink-muted)" }}>
                      Network
                    </div>
                    <div className="mono" style={{ fontSize: 14 }}>
                      stellar:testnet
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  className="btn-editorial btn-editorial-signal"
                  style={{ width: "100%" }}
                  disabled={!canDispatch || busy}
                  onClick={onRunDispatch}
                >
                  <Send size={15} />
                  {busy ? "Dispatching x402 Request..." : "Run Research ($0.02 USDC)"}
                </button>
              </div>
            </div>

            {dispatchError && (
              <div
                role="alert"
                style={{
                  padding: "18px 20px",
                  backgroundColor: "var(--error-soft)",
                  border: "1px solid var(--error-rust)",
                  borderLeft: "4px solid var(--error-rust)",
                  color: "var(--error-rust)",
                  borderRadius: 3,
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 8, fontWeight: 700, fontSize: 14 }}>
                  <AlertTriangle size={16} />
                  <span>REJECTED — {classifyRejection(dispatchError)}</span>
                </div>
                <p style={{ margin: "6px 0 0", fontSize: 14 }}>
                  No USDC was transferred and no settlement occurred on Stellar Testnet.
                </p>
                <details style={{ marginTop: 10 }}>
                  <summary style={{ cursor: "pointer", fontSize: 13, fontWeight: 600 }}>
                    Technical error disclosure
                  </summary>
                  <div className="mono" style={{ marginTop: 8, fontSize: 12, wordBreak: "break-word" }}>
                    {dispatchError}
                  </div>
                </details>
              </div>
            )}

            {latestReport && (
              <article
                data-testid="research-report"
                className="surface-paper"
                style={{
                  padding: "22px 24px",
                  borderRadius: 4,
                  borderLeft: "4px solid var(--success-teal)",
                }}
              >
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: 12,
                    flexWrap: "wrap",
                    paddingBottom: 12,
                    marginBottom: 14,
                    borderBottom: "1px solid var(--hairline)",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                    <ReportProvenanceSeal />
                    <div>
                      <div className="mono" style={{ fontSize: 12, fontWeight: 600, color: "var(--success-teal)" }}>
                        {latestReport.reportId}
                      </div>
                      <div style={{ fontSize: 12, color: "var(--ink-muted)" }}>
                        Intelligence Field Note · Stellar x402 Settlement
                      </div>
                    </div>
                  </div>
                  <span className="pill pill-teal-light">{latestReport.dataSource}</span>
                </div>

                <h3 style={{ margin: "0 0 8px", fontSize: 17, fontWeight: 600 }}>
                  {latestReport.query}
                </h3>
                <p style={{ margin: "0 0 12px", fontSize: 15, color: "var(--ink)" }}>
                  {latestReport.summary}
                </p>
                <ul
                  style={{
                    margin: 0,
                    paddingLeft: 20,
                    fontSize: 14,
                    color: "var(--ink-muted)",
                  }}
                >
                  {latestReport.findings.map((f, idx) => (
                    <li key={idx} style={{ marginBottom: 6 }}>
                      {f}
                    </li>
                  ))}
                </ul>

                {latestTxHash && (
                  <div
                    style={{
                      marginTop: 14,
                      paddingTop: 12,
                      borderTop: "1px solid var(--hairline)",
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      flexWrap: "wrap",
                      gap: 10,
                    }}
                  >
                    <span className="mono" style={{ fontSize: 12, color: "var(--ink-muted)" }}>
                      Settled Tx: {latestTxHash.slice(0, 12)}...{latestTxHash.slice(-8)}
                    </span>
                    <a
                      href={`https://stellar.expert/explorer/testnet/tx/${latestTxHash}`}
                      target="_blank"
                      rel="noreferrer"
                      style={{
                        fontSize: 13,
                        fontWeight: 600,
                        color: "var(--tech-navy)",
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 5,
                      }}
                    >
                      Open in Stellar Expert
                      <ExternalLink size={13} />
                    </a>
                  </div>
                )}
              </article>
            )}
          </div>
        </div>
      </div>
    </motion.section>
  );
}
