"use client";

import { useState } from "react";
import { motion } from "motion/react";
import { Ban, Check, Copy, KeyRound, ShieldCheck } from "lucide-react";
import { formatUsdcFromStroops } from "@/lib/config";
import { DelegationChainDiagram } from "@/components/vector/ProductInstruments";

interface DelegatedAuthoritySectionProps {
  walletAddress: string | null;
  agentPublicKey: string | null;
  agentRuleId: number | null;
  spendingLimitStroops: bigint;
  spentStroops: bigint;
  validUntilLedger: number | null;
  currentLedger: number | null;
  allowanceInput: string;
  expiryLedgersInput: string;
  busy: boolean;
  onAllowanceChange: (v: string) => void;
  onExpiryChange: (v: string) => void;
  onGenerateAgentKey: () => void;
  onAuthorizeAgent: () => void;
  onConfirmAgent: () => void;
  onCancelPreflight: () => void;
  preflightState: "passed" | "blocked" | null;
  preflightFeeStroops: number | null;
  preflightCeilingStroops: number | null;
  onRevokeAgent: () => void;
}

export function DelegatedAuthoritySection({
  walletAddress,
  agentPublicKey,
  agentRuleId,
  spendingLimitStroops,
  spentStroops,
  validUntilLedger,
  currentLedger,
  allowanceInput,
  expiryLedgersInput,
  busy,
  onAllowanceChange,
  onExpiryChange,
  onGenerateAgentKey,
  onAuthorizeAgent,
  onConfirmAgent,
  onCancelPreflight,
  preflightState,
  preflightFeeStroops,
  preflightCeilingStroops,
  onRevokeAgent,
}: DelegatedAuthoritySectionProps) {
  const [copiedKey, setCopiedKey] = useState(false);

  const remainingStroops =
    spendingLimitStroops > spentStroops
      ? spendingLimitStroops - spentStroops
      : 0n;

  const usageRatio =
    spendingLimitStroops > 0n
      ? Math.min(1, Number((spentStroops * 10000n) / spendingLimitStroops) / 10000)
      : 0;

  const isExhausted =
    agentRuleId !== null && spendingLimitStroops > 0n && remainingStroops === 0n;
  const ledgersRemaining =
    validUntilLedger !== null && currentLedger !== null
      ? Math.max(0, validUntilLedger - currentLedger)
      : null;

  const truncatedAgentKey = agentPublicKey
    ? `${agentPublicKey.slice(0, 8)}...${agentPublicKey.slice(-8)}`
    : null;

  async function handleCopyAgentKey() {
    if (!agentPublicKey) return;
    await navigator.clipboard.writeText(agentPublicKey);
    setCopiedKey(true);
    setTimeout(() => setCopiedKey(false), 1600);
  }

  return (
    <motion.section
      aria-labelledby="authority-heading"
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
            04 / DELEGATED AUTHORITY
          </div>
          <h2
            id="authority-heading"
            className="font-display"
            style={{
              fontSize: "clamp(2.2rem, 4vw, 3rem)",
              lineHeight: 1,
              textTransform: "uppercase",
              margin: "6px 0 10px",
            }}
          >
            Your agent. Your rules.
          </h2>
          <p
            style={{
              margin: 0,
              maxWidth: 640,
              color: "var(--ink-muted)",
              fontSize: 16,
            }}
          >
            The Delegation Instrument maps how your passkey-owned wallet scopes
            an ephemeral Ed25519 agent key inside an on-chain USDC SpendingLimitPolicy.
          </p>
        </div>

        <div className="authority-grid">
          {/* LEFT (First on Mobile): THE DELEGATION INSTRUMENT */}
          <div
            className="surface-instrument"
            style={{ padding: "24px", borderRadius: 4 }}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: 12,
                flexWrap: "wrap",
                marginBottom: 18,
              }}
            >
              <span className="eyebrow" style={{ color: "#E5DB71" }}>
                THE DELEGATION INSTRUMENT
              </span>
              {!walletAddress ? (
                <span className="pill pill-lilac-dark" style={{ color: "#F1EEE4", borderColor: "rgba(241,238,228,0.3)" }}>
                  Disconnected
                </span>
              ) : agentRuleId === null ? (
                <span className="pill pill-gold-dark">No Active Agent Grant</span>
              ) : isExhausted ? (
                <span className="pill pill-danger-light">Allowance Exhausted</span>
              ) : (
                <span className="pill" style={{ color: "#5EEAD4", borderColor: "rgba(94,234,212,0.45)", backgroundColor: "rgba(8,127,112,0.22)" }}>
                  Rule #{agentRuleId} Enforced
                </span>
              )}
            </div>

            <DelegationChainDiagram
              connected={Boolean(walletAddress)}
              agentActive={agentRuleId !== null}
              revoked={Boolean(walletAddress) && agentRuleId === null && Boolean(agentPublicKey)}
              usageRatio={usageRatio}
            />

            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))",
                gap: 16,
                borderTop: "1px solid var(--hairline-dark)",
                marginTop: 20,
                paddingTop: 18,
              }}
            >
              <div>
                <div style={{ fontSize: 12, color: "rgba(241, 238, 228, 0.7)" }}>
                  Current Allowance
                </div>
                <div className="mono" style={{ fontSize: 17, fontWeight: 600, marginTop: 2 }}>
                  {formatUsdcFromStroops(spendingLimitStroops)} USDC
                </div>
              </div>
              <div>
                <div style={{ fontSize: 12, color: "rgba(241, 238, 228, 0.7)" }}>
                  Consumed / Remaining
                </div>
                <div className="mono" style={{ fontSize: 17, fontWeight: 600, marginTop: 2 }}>
                  {formatUsdcFromStroops(spentStroops)} /{" "}
                  <span style={{ color: "#E5DB71" }}>
                    {formatUsdcFromStroops(remainingStroops)}
                  </span>
                </div>
              </div>
              <div>
                <div style={{ fontSize: 12, color: "rgba(241, 238, 228, 0.7)" }}>
                  Spending Period
                </div>
                <div className="mono" style={{ fontSize: 14, marginTop: 2 }}>
                  720 Ledgers (~1 hr)
                </div>
              </div>
              <div>
                <div style={{ fontSize: 12, color: "rgba(241, 238, 228, 0.7)" }}>
                  Grant Expiry
                </div>
                <div className="mono" style={{ fontSize: 13, marginTop: 2 }}>
                  {validUntilLedger !== null
                    ? `Ledger ${validUntilLedger}${
                        ledgersRemaining !== null ? ` (~${ledgersRemaining} left)` : ""
                      }`
                    : "Unscheduled"}
                </div>
              </div>
            </div>

            {/* Prominent Owner Recovery Status */}
            <div
              style={{
                marginTop: 18,
                padding: "12px 14px",
                backgroundColor: "rgba(8, 127, 112, 0.16)",
                border: "1px solid rgba(94, 234, 212, 0.35)",
                display: "flex",
                alignItems: "center",
                gap: 10,
                fontSize: 13,
              }}
            >
              <ShieldCheck size={17} color="#5EEAD4" style={{ flexShrink: 0 }} />
              <span>
                <strong>Owner Recovery Guard Active:</strong> Rule #0 passkey
                authority is verified before any agent revocation.
              </span>
            </div>
          </div>

          {/* RIGHT (Second on Mobile): 4-Step Grant Specification */}
          <div className="surface-paper" style={{ padding: "24px", borderRadius: 4 }}>
            <div className="eyebrow" style={{ color: "var(--tech-navy)", marginBottom: 16 }}>
              GRANT SPECIFICATION
            </div>

            <div style={{ display: "grid", gap: 20 }}>
              {/* 01 — Agent Identity */}
              <div style={{ paddingBottom: 16, borderBottom: "1px solid var(--hairline)" }}>
                <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 8 }}>
                  01 — Agent identity (in-memory Ed25519 only)
                </div>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                  <input
                    id="agent-pubkey"
                    aria-label="Agent Ephemeral Ed25519 Public Key"
                    readOnly
                    className="input-editorial mono"
                    value={truncatedAgentKey ?? "No ephemeral keypair generated"}
                    style={{ flex: "1 1 200px", fontSize: 14 }}
                  />
                  {agentPublicKey && (
                    <button
                      type="button"
                      className="btn-editorial btn-editorial-secondary"
                      onClick={handleCopyAgentKey}
                      aria-label="Copy agent public key"
                    >
                      {copiedKey ? <Check size={14} /> : <Copy size={14} />}
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn-editorial btn-editorial-secondary"
                    disabled={busy}
                    onClick={onGenerateAgentKey}
                  >
                    <KeyRound size={15} />
                    Generate Key
                  </button>
                </div>
                <p style={{ margin: "6px 0 0", fontSize: 13, color: "var(--ink-muted)" }}>
                  Private signing key remains strictly in browser memory; never
                  written to storage or sent to any backend.
                </p>
              </div>

              {/* 02 — Spending Authorization */}
              <div>
                <label
                  htmlFor="allowance-usdc"
                  style={{ display: "block", fontSize: 13, fontWeight: 600, marginBottom: 6 }}
                >
                  02 — Spending authorization (USDC Cap per 720 ledgers)
                </label>
                <input
                  id="allowance-usdc"
                  className="input-editorial mono"
                  value={allowanceInput}
                  onChange={(e) => onAllowanceChange(e.target.value)}
                />
              </div>

              {/* 03 — Permission Duration */}
              <div>
                <label
                  htmlFor="expiry-ledgers"
                  style={{ display: "block", fontSize: 13, fontWeight: 600, marginBottom: 6 }}
                >
                  03 — Permission duration (Expiry in ledgers ahead)
                </label>
                <input
                  id="expiry-ledgers"
                  className="input-editorial mono"
                  value={expiryLedgersInput}
                  onChange={(e) => onExpiryChange(e.target.value)}
                />
              </div>

              {/* 04 — Confirmation */}
              <div style={{ paddingTop: 8, borderTop: "1px solid var(--hairline)" }}>
                <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 10 }}>
                  04 — Confirmation (requires Owner Passkey)
                </div>
                {preflightState && (
                  <div
                    role="status"
                    aria-live="polite"
                    style={{
                      marginTop: 14,
                      padding: "13px 14px",
                      border: preflightState === "passed"
                        ? "1px solid rgba(8,127,112,0.45)"
                        : "1px solid var(--error-rust)",
                      background: preflightState === "passed"
                        ? "rgba(8,127,112,0.08)"
                        : "var(--error-soft)",
                      color: "var(--ink)",
                      display: "grid",
                      gap: 8,
                      fontSize: 13,
                    }}
                  >
                    <strong>
                      {preflightState === "passed"
                        ? "Preflight passed â€” no transaction submitted"
                        : "Preflight blocked â€” no transaction submitted"}
                    </strong>
                    {preflightFeeStroops !== null && preflightCeilingStroops !== null && (
                      <span className="mono">
                        Prepared fee: {(preflightFeeStroops / 10_000_000).toFixed(4)} XLM
                        {" / "}
                        Policy ceiling: {(preflightCeilingStroops / 10_000_000).toFixed(4)} XLM
                      </span>
                    )}
                    {preflightState === "passed" ? (
                      <>
                        <span>
                          Fee is checked again before sending. Confirm only if you want to create this on-chain grant.
                        </span>
                        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                          <button
                            type="button"
                            className="btn-editorial btn-editorial-signal"
                            disabled={busy}
                            onClick={onConfirmAgent}
                          >
                            Confirm &amp; Submit Grant
                          </button>
                          <button
                            type="button"
                            className="btn-editorial btn-editorial-secondary"
                            disabled={busy}
                            onClick={onCancelPreflight}
                          >
                            Cancel
                          </button>
                        </div>
                      </>
                    ) : (
                      <span>
                        The fee quote is above the configured sponsor limit. Do not raise the limit just to bypass this check.
                      </span>
                    )}
                  </div>
                )}                <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                  <button
                    type="button"
                    className="btn-editorial btn-editorial-signal"
                    style={{ flex: "1 1 200px" }}
                    disabled={busy || !walletAddress || !agentPublicKey || preflightState === "passed"}
                    onClick={onAuthorizeAgent}
                  >
                    Authorize Agent Grant
                  </button>
                  <button
                    type="button"
                    className="btn-editorial btn-revoke"
                    style={{ flex: "1 1 150px" }}
                    disabled={busy || agentRuleId === null}
                    onClick={onRevokeAgent}
                  >
                    <Ban size={15} />
                    Revoke Agent
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </motion.section>
  );
}
