"use client";

import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Check, Copy, ExternalLink } from "lucide-react";
import {
  FirstFlightDiagram,
  FlightEventMarker,
} from "@/components/vector/ProductInstruments";
import type { FlightLogCategory, FlightLogEntry } from "@/types/orbitgrant";

interface FlightLogTimelineProps {
  entries: FlightLogEntry[];
  maxFeeStroops: number;
}

function getGroupLabel(category: FlightLogCategory): string {
  switch (category) {
    case "WALLET CREATED":
    case "WALLET FUNDED":
      return "WALLET ORIGIN";
    case "AGENT AUTHORIZED":
      return "AUTHORITY GRANTED";
    case "PAYMENT SETTLED":
      return "PAYMENTS SETTLED";
    case "PAYMENT REJECTED":
    case "AGENT REVOKED":
      return "SECURITY EVENTS";
  }
}

export function FlightLogTimeline({
  entries,
  maxFeeStroops,
}: FlightLogTimelineProps) {
  const [copiedId, setCopiedId] = useState<string | null>(null);

  async function handleCopyHash(id: string, hash: string) {
    await navigator.clipboard.writeText(hash);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1600);
  }

  return (
    <motion.section
      aria-labelledby="flight-log-heading"
      initial={{ opacity: 0, y: 14 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.12 }}
      transition={{ duration: 0.4, ease: [0.2, 0, 0, 1] }}
      style={{ paddingTop: 56, paddingBottom: 76 }}
    >
      <div className="container-editorial">
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "flex-end",
            gap: 16,
            flexWrap: "wrap",
            marginBottom: 28,
          }}
        >
          <div>
            <div className="eyebrow" style={{ color: "var(--tech-navy)" }}>
              06 / FLIGHT LOG / ON-CHAIN RECORD
            </div>
            <h2
              id="flight-log-heading"
              className="font-display"
              style={{
                fontSize: "clamp(2.2rem, 3.8vw, 2.9rem)",
                lineHeight: 1,
                textTransform: "uppercase",
                margin: "6px 0 0",
              }}
            >
              Mission Trajectory Archive
            </h2>
          </div>
          <span className="pill pill-muted-light mono">
            Facilitator Fee Ceiling: {maxFeeStroops.toLocaleString()} stroops
          </span>
        </div>

        {entries.length === 0 ? (
          <div
            className="surface-paper"
            style={{
              padding: "28px 24px",
              borderRadius: 4,
            }}
          >
            <div style={{ fontSize: 15, fontWeight: 600, marginBottom: 6 }}>
              First-Flight Sequence Ready
            </div>
            <p style={{ margin: "0 0 18px", fontSize: 14, color: "var(--ink-muted)", maxWidth: 600 }}>
              Every passkey deployment, funding transfer, agent grant, x402
              settlement, rejection, and revocation is logged here with live
              Stellar Testnet evidence.
            </p>
            <FirstFlightDiagram />
          </div>
        ) : (
          <div style={{ position: "relative", paddingLeft: 34 }}>
            {/* Continuous vertical trajectory spine */}
            <div
              aria-hidden="true"
              style={{
                position: "absolute",
                left: 10,
                top: 12,
                bottom: 12,
                width: 1.5,
                backgroundColor: "var(--hairline-strong)",
              }}
            />

            <AnimatePresence initial={false}>
              {entries.map((item) => {
                const isFailure =
                  item.category === "PAYMENT REJECTED" ||
                  item.category === "AGENT REVOKED";
                const isPayment = item.category === "PAYMENT SETTLED";

                return (
                  <motion.article
                    key={item.id}
                    initial={{ opacity: 0, y: -10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.25, ease: [0.2, 0, 0, 1] }}
                    className="surface-paper"
                    style={{
                      position: "relative",
                      padding: "18px 20px",
                      marginBottom: 16,
                      borderRadius: 4,
                      borderLeft: isFailure
                        ? "3px solid var(--error-rust)"
                        : isPayment
                          ? "3px solid var(--success-teal)"
                          : "3px solid var(--tech-navy)",
                    }}
                  >
                    <div
                      style={{
                        position: "absolute",
                        left: -34,
                        top: 18,
                      }}
                    >
                      <FlightEventMarker category={item.category} />
                    </div>

                    {/* 1. Title & Status */}
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "flex-start",
                        gap: 12,
                        flexWrap: "wrap",
                      }}
                    >
                      <div>
                        <div
                          style={{
                            display: "flex",
                            alignItems: "center",
                            gap: 8,
                            flexWrap: "wrap",
                            marginBottom: 6,
                          }}
                        >
                          <span style={{ fontSize: 11, fontWeight: 600, color: "var(--ink-muted)", letterSpacing: "0.06em" }}>
                            {getGroupLabel(item.category)}
                          </span>
                          <span
                            className={`pill ${
                              isFailure ? "pill-danger-light" : "pill-teal-light"
                            }`}
                          >
                            {item.category}
                          </span>
                          <span className="pill pill-muted-light">{item.dataSource}</span>
                        </div>
                        <div style={{ fontSize: 16, fontWeight: 600, color: "var(--ink)" }}>
                          {item.summary}
                        </div>
                      </div>

                      {item.amountUsdc && (
                        <div
                          className="mono"
                          style={{
                            fontSize: 18,
                            fontWeight: 600,
                            color: isFailure ? "var(--error-rust)" : "var(--ink)",
                          }}
                        >
                          {item.amountUsdc} USDC
                        </div>
                      )}
                    </div>

                    {/* 2. Timestamp & Transaction Evidence */}
                    <div
                      style={{
                        display: "flex",
                        gap: 16,
                        flexWrap: "wrap",
                        alignItems: "center",
                        marginTop: 12,
                        paddingTop: 10,
                        borderTop: "1px solid var(--hairline)",
                        fontSize: 12,
                        color: "var(--ink-muted)",
                      }}
                    >
                      <span className="mono">{item.timestamp}</span>
                      <span className="mono">{item.network}</span>
                      {item.ledger !== undefined && (
                        <span className="mono">Ledger {item.ledger}</span>
                      )}
                      {item.networkFeeStroops && (
                        <span className="mono">Fee: {item.networkFeeStroops}</span>
                      )}
                      {item.txHash && (
                        <div style={{ display: "inline-flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                          <span className="mono">
                            Tx: {item.txHash.slice(0, 10)}...{item.txHash.slice(-6)}
                          </span>
                          <button
                            type="button"
                            aria-label="Copy transaction hash"
                            onClick={() => handleCopyHash(item.id, item.txHash!)}
                            style={{
                              border: "1px solid var(--hairline-strong)",
                              background: "transparent",
                              borderRadius: 2,
                              padding: "2px 6px",
                              cursor: "pointer",
                              display: "inline-flex",
                              alignItems: "center",
                              gap: 4,
                              fontSize: 11,
                            }}
                          >
                            {copiedId === item.id ? <Check size={11} /> : <Copy size={11} />}
                            {copiedId === item.id ? "Copied" : "Copy"}
                          </button>
                          <a
                            href={`https://stellar.expert/explorer/testnet/tx/${item.txHash}`}
                            target="_blank"
                            rel="noreferrer"
                            style={{
                              color: "var(--tech-navy)",
                              fontWeight: 600,
                              display: "inline-flex",
                              alignItems: "center",
                              gap: 4,
                            }}
                          >
                            Explorer <ExternalLink size={11} />
                          </a>
                        </div>
                      )}
                    </div>

                    {item.failureReason && (
                      <div
                        className="mono"
                        style={{
                          marginTop: 8,
                          fontSize: 12,
                          color: "var(--error-rust)",
                          wordBreak: "break-word",
                        }}
                      >
                        Reason: {item.failureReason}
                      </div>
                    )}
                  </motion.article>
                );
              })}
            </AnimatePresence>
          </div>
        )}
      </div>
    </motion.section>
  );
}
