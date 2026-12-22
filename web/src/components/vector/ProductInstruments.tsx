"use client";

import { motion } from "motion/react";
import type { FlightLogCategory } from "@/types/orbitgrant";

/**
 * Custom geometric Wallet Custody & Passkey Seal SVG for Section 03.
 */
export function WalletCustodyGlyph({ connected }: { connected: boolean }) {
  return (
    <svg
      width="44"
      height="44"
      viewBox="0 0 44 44"
      aria-hidden="true"
      style={{ flexShrink: 0 }}
    >
      <rect
        x="2"
        y="2"
        width="40"
        height="40"
        rx="2"
        fill={connected ? "var(--instrument-bg)" : "transparent"}
        stroke={connected ? "var(--ink)" : "var(--steel)"}
        strokeWidth="1.25"
      />
      <circle
        cx="22"
        cy="22"
        r="12"
        fill="none"
        stroke={connected ? "var(--signal-yellow)" : "var(--steel)"}
        strokeWidth="1.25"
        strokeDasharray={connected ? "none" : "3 3"}
      />
      <rect
        x="17"
        y="17"
        width="10"
        height="10"
        fill={connected ? "var(--success-teal)" : "none"}
        stroke={connected ? "#F1EEE4" : "var(--steel)"}
        strokeWidth="1.25"
      />
      <circle
        cx="22"
        cy="22"
        r="2"
        fill={connected ? "var(--signal-yellow)" : "var(--steel)"}
      />
    </svg>
  );
}

/**
 * Structured 5-tier Delegation Chain & Segmented Allowance Instrument SVG
 * for Section 04:
 * OWNER WALLET -> AGENT SIGNER -> USDC AUTHORITY -> SPENDING POLICY -> EXPIRY/REVOCATION
 */
export function DelegationChainDiagram({
  connected,
  agentActive,
  revoked,
  usageRatio,
}: {
  connected: boolean;
  agentActive: boolean;
  revoked: boolean;
  usageRatio: number;
}) {
  const nodes = [
    { label: "OWNER WALLET", sub: connected ? "PASSKEY RULE #0" : "STANDBY", active: connected },
    { label: "AGENT SIGNER", sub: agentActive ? "ED25519 BOUND" : revoked ? "REVOKED" : "UNBOUND", active: agentActive },
    { label: "USDC AUTHORITY", sub: "CALL_CONTRACT(SAC)", active: agentActive },
    { label: "SPENDING POLICY", sub: "720 LEDGER CAP", active: agentActive },
    { label: "EXPIRY / REVOCATION", sub: revoked ? "TERMINATED" : "OWNER GUARDED", active: agentActive || revoked },
  ];

  const segments = 20;
  const filledSegments = agentActive
    ? Math.min(segments, Math.round(usageRatio * segments))
    : 0;

  return (
    <div>
      <svg
        role="img"
        aria-label="Delegation chain diagram from Owner Wallet through Agent Signer, USDC Authority, Spending Policy, and Expiry"
        viewBox="0 0 480 124"
        style={{ width: "100%", height: "auto", display: "block" }}
      >
        {/* Spine line */}
        <line
          x1="36"
          y1="38"
          x2="444"
          y2="38"
          stroke="rgba(241, 238, 228, 0.25)"
          strokeWidth="1.5"
        />
        <motion.line
          x1="36"
          y1="38"
          x2={agentActive ? "444" : connected ? "138" : "36"}
          y2="38"
          stroke={revoked ? "#B84B43" : "#E5DB71"}
          strokeWidth="2"
          initial={{ pathLength: 0 }}
          animate={{ pathLength: 1 }}
          transition={{ duration: 0.6, ease: [0.2, 0, 0, 1] }}
        />

        {nodes.map((node, i) => {
          const x = 36 + i * 102;
          const isRevokedNode = revoked && i === 1;
          return (
            <g key={node.label} transform={`translate(${x}, 38)`}>
              <rect
                x="-6"
                y="-6"
                width="12"
                height="12"
                fill={
                  isRevokedNode
                    ? "#B84B43"
                    : node.active
                      ? "#087F70"
                      : "#142B4C"
                }
                stroke={node.active ? "#F1EEE4" : "#A3A9AD"}
                strokeWidth="1.5"
              />
              <text
                x="0"
                y="24"
                textAnchor="middle"
                fill="#F1EEE4"
                fontSize="8.5"
                fontWeight="600"
                fontFamily="var(--font-mono)"
              >
                {node.label.split(" ")[0]}
              </text>
              <text
                x="0"
                y="35"
                textAnchor="middle"
                fill="#F1EEE4"
                fontSize="8.5"
                fontWeight="600"
                fontFamily="var(--font-mono)"
              >
                {node.label.split(" ")[1] ?? ""}
              </text>
              <text
                x="0"
                y="50"
                textAnchor="middle"
                fill={isRevokedNode ? "#FCA5A5" : node.active ? "#E5DB71" : "#A3A9AD"}
                fontSize="7.5"
                fontFamily="var(--font-mono)"
              >
                {node.sub}
              </text>
            </g>
          );
        })}
      </svg>

      {/* Segmented Linear Allowance Measurement Bar */}
      <div style={{ marginTop: 14 }}>
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            fontSize: 12,
            marginBottom: 8,
            color: "rgba(241, 238, 228, 0.78)",
          }}
        >
          <span>Policy Allowance Scale (20-tick resolution)</span>
          <span className="mono" style={{ color: "#E5DB71" }}>
            {(usageRatio * 100).toFixed(1)}% USED
          </span>
        </div>
        <div
          role="progressbar"
          aria-valuenow={Math.round(usageRatio * 100)}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label="Agent USDC spending limit usage"
          style={{
            display: "grid",
            gridTemplateColumns: `repeat(${segments}, 1fr)`,
            gap: 4,
            height: 18,
          }}
        >
          {Array.from({ length: segments }).map((_, idx) => {
            const filled = idx < filledSegments;
            const isDangerZone = idx >= 16;
            return (
              <motion.div
                key={idx}
                initial={false}
                animate={{
                  backgroundColor: filled
                    ? isDangerZone
                      ? "#B84B43"
                      : "#E5DB71"
                    : "rgba(241, 238, 228, 0.14)",
                }}
                transition={{ duration: 0.25, delay: filled ? idx * 0.015 : 0 }}
                style={{ borderRadius: 1 }}
              />
            );
          })}
        </div>
      </div>
    </div>
  );
}

/**
 * Technical field-note provenance seal for delivered x402 research reports.
 */
export function ReportProvenanceSeal() {
  return (
    <svg width="28" height="28" viewBox="0 0 28 28" aria-hidden="true" style={{ flexShrink: 0 }}>
      <circle cx="14" cy="14" r="12" fill="none" stroke="var(--success-teal)" strokeWidth="1.25" />
      <circle cx="14" cy="14" r="7" fill="none" stroke="var(--success-teal)" strokeWidth="1" strokeDasharray="2 2" />
      <path d="M10 14.5 L12.8 17.2 L18.2 11.2" fill="none" stroke="var(--success-teal)" strokeWidth="1.75" />
    </svg>
  );
}

/**
 * Distinct vector markers per Flight Log event category (no emojis).
 */
export function FlightEventMarker({ category }: { category: FlightLogCategory }) {
  const color =
    category === "PAYMENT REJECTED" || category === "AGENT REVOKED"
      ? "var(--error-rust)"
      : category === "PAYMENT SETTLED"
        ? "var(--success-teal)"
        : "var(--marker-navy)";

  return (
    <svg width="22" height="22" viewBox="0 0 22 22" aria-hidden="true">
      <rect
        x="1"
        y="1"
        width="20"
        height="20"
        rx="2"
        fill="var(--paper-card)"
        stroke={color}
        strokeWidth="1.5"
      />
      {category === "WALLET CREATED" && (
        <rect x="7" y="7" width="8" height="8" fill={color} />
      )}
      {category === "WALLET FUNDED" && (
        <path d="M11 6 V16 M6 11 H16" stroke={color} strokeWidth="2" />
      )}
      {category === "AGENT AUTHORIZED" && (
        <circle cx="11" cy="11" r="4.5" fill="none" stroke={color} strokeWidth="2" />
      )}
      {category === "PAYMENT SETTLED" && (
        <polygon points="11,5 17,11 11,17 5,11" fill={color} />
      )}
      {category === "PAYMENT REJECTED" && (
        <path d="M7 7 L15 15 M15 7 L7 15" stroke={color} strokeWidth="2" />
      )}
      {category === "AGENT REVOKED" && (
        <line x1="6" y1="11" x2="16" y2="11" stroke={color} strokeWidth="2.2" />
      )}
    </svg>
  );
}

/**
 * Intentional empty-state diagram for Section 06 (First-Flight Sequence).
 */
export function FirstFlightDiagram() {
  return (
    <svg
      role="img"
      aria-label="First flight sequence: Create Passkey Wallet, Grant Agent Authority, Record First x402 Settlement"
      viewBox="0 0 680 86"
      style={{ width: "100%", maxWidth: 680, height: "auto", display: "block" }}
    >
      <line
        x1="44"
        y1="28"
        x2="636"
        y2="28"
        stroke="var(--hairline-strong)"
        strokeWidth="1.5"
        strokeDasharray="4 4"
      />
      {[
        { x: 44, step: "01", title: "WALLET ORIGIN" },
        { x: 340, step: "02", title: "AUTHORITY GRANTED" },
        { x: 636, step: "03", title: "FIRST SETTLEMENT" },
      ].map((n) => (
        <g key={n.step} transform={`translate(${n.x}, 28)`}>
          <rect
            x="-9"
            y="-9"
            width="18"
            height="18"
            fill="var(--paper-card)"
            stroke="var(--marker-navy)"
            strokeWidth="1.75"
          />
          <text
            x="0"
            y="3"
            textAnchor="middle"
            fill="var(--marker-navy)"
            fontSize="8.5"
            fontWeight="700"
            fontFamily="var(--font-mono)"
          >
            {n.step}
          </text>
          <text
            x={0}
            y="30"
            textAnchor={n.step === "01" ? "start" : n.step === "03" ? "end" : "middle"}
            fill="var(--ink)"
            fontSize="10"
            fontWeight="600"
            fontFamily="var(--font-mono)"
          >
            {n.title}
          </text>
        </g>
      ))}
    </svg>
  );
}
