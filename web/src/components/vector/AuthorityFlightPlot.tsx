"use client";

import { motion } from "motion/react";
import { formatUsdcFromStroops } from "@/lib/config";
import type { OrbitalEventPulse } from "@/types/orbitgrant";

interface AuthorityFlightPlotProps {
  connected: boolean;
  agentActive: boolean;
  revoked: boolean;
  spendingLimitStroops: bigint;
  spentStroops: bigint;
  pulse: OrbitalEventPulse;
}

/**
 * Quadratic Bezier point evaluator from P0(90,260), P1(440,56), P2(870,220).
 * Maps t in [0, 1] along the curved flight trajectory up to the authority boundary.
 */
function evalFlightPoint(t: number): { x: number; y: number } {
  const clamped = Math.max(0, Math.min(1, t));
  const p0 = { x: 90, y: 260 };
  const p1 = { x: 440, y: 56 };
  const p2 = { x: 820, y: 200 };
  const u = 1 - clamped;
  return {
    x: u * u * p0.x + 2 * u * clamped * p1.x + clamped * clamped * p2.x,
    y: u * u * p0.y + 2 * u * clamped * p1.y + clamped * clamped * p2.y,
  };
}

export function AuthorityFlightPlot({
  connected,
  agentActive,
  revoked,
  spendingLimitStroops,
  spentStroops,
  pulse,
}: AuthorityFlightPlotProps) {
  const ratio =
    agentActive && spendingLimitStroops > 0n
      ? Math.min(1, Number((spentStroops * 10000n) / spendingLimitStroops) / 10000)
      : 0;
  const pctLabel = `${(ratio * 100).toFixed(2)}%`;

  // Agent marker sits on the trajectory between P0 (t=0.12) and Boundary (t=0.96)
  const agentT = !connected
    ? 0.08
    : agentActive
      ? 0.14 + ratio * 0.82
      : 0.14;
  const agentPos = evalFlightPoint(agentT);

  const isSettled = pulse === "payment_settled";
  const isRejected = pulse === "payment_rejected";

  return (
    <figure
      className="surface-instrument"
      style={{
        margin: 0,
        padding: "18px 18px 14px",
      }}
    >
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          gap: 12,
          flexWrap: "wrap",
          marginBottom: 10,
          borderBottom: "1px solid rgba(241, 238, 228, 0.16)",
          paddingBottom: 8,
        }}
      >
        <span className="mono" style={{ fontSize: 11, letterSpacing: "0.08em", color: "#E5DB71" }}>
          FIG. 01 — AUTHORITY FLIGHT PLOT / SOROBAN PROTOCOL 27
        </span>
        <span className="mono" style={{ fontSize: 11, color: "#A3A9AD" }}>
          {!connected
            ? "STATE: UNINITIALIZED"
            : isRejected
              ? "STATE: BOUNDARY COLLISION (REJECTED)"
              : isSettled
                ? "STATE: PAYMENT TRAJECTORY CONFIRMED"
                : revoked
                  ? "STATE: AGENT REVOKED"
                  : agentActive
                    ? `CONSUMPTION: ${pctLabel}`
                    : "STATE: WALLET ACTIVE / NO GRANT"}
        </span>
      </div>

      <svg
        role="img"
        aria-label="Technical flight plot mapping owner wallet, delegated agent position, spending authority boundary, and x402 payment destination"
        viewBox="0 0 1060 330"
        style={{ width: "100%", height: "auto", display: "block" }}
      >
        {/* Engineering coordinate grid & measurement ticks */}
        <g stroke="#F1EEE4" strokeOpacity="0.1" strokeWidth="1">
          <line x1="90" y1="36" x2="90" y2="292" />
          <line x1="330" y1="36" x2="330" y2="292" strokeDasharray="2 6" />
          <line x1="575" y1="36" x2="575" y2="292" strokeDasharray="2 6" />
          <line x1="820" y1="36" x2="820" y2="292" />
          <line x1="980" y1="36" x2="980" y2="292" strokeDasharray="2 6" />
          <line x1="54" y1="260" x2="1015" y2="260" />
        </g>

        {/* Measurement ticks along baseline */}
        {[0, 0.25, 0.5, 0.75, 1].map((tick) => {
          const tx = 90 + tick * (820 - 90);
          return (
            <g key={tick}>
              <line
                x1={tx}
                y1="255"
                x2={tx}
                y2="265"
                stroke="#A3A9AD"
                strokeWidth="1.25"
              />
            <text
              x={tx}
              y="282"
              textAnchor="middle"
              fill="#A3A9AD"
              fontSize="11.5"
              fontFamily="var(--font-mono)"
            >
              {Math.round(tick * 100)}%
            </text>
            </g>
          );
        })}

        {/* Curved Flight Path (draws itself via pathLength) */}
        <motion.path
          d="M 90 260 Q 440 56 820 200"
          fill="none"
          stroke={connected ? "#E5DB71" : "#A3A9AD"}
          strokeWidth={connected ? "2.25" : "1.5"}
          strokeDasharray={connected ? "none" : "6 6"}
          initial={{ pathLength: 0 }}
          animate={{ pathLength: 1 }}
          transition={{ duration: 0.9, ease: [0.2, 0, 0, 1] }}
        />

        {/* Post-boundary Delivery Segment to x402 Destination */}
        <motion.path
          d="M 820 200 L 980 142"
          fill="none"
          stroke={isSettled ? "#087F70" : isRejected ? "#B84B43" : "#A3A9AD"}
          strokeOpacity={isSettled || isRejected ? 0.95 : 0.35}
          strokeWidth={isSettled ? "2.5" : "1.25"}
          strokeDasharray="4 4"
          initial={{ pathLength: 0 }}
          animate={{ pathLength: 1 }}
          transition={{ duration: 0.6, delay: 0.3 }}
        />

        {/* Directional Settlement Pulse */}
        {isSettled && (
          <motion.circle
            r="6"
            fill="#087F70"
            stroke="#F1EEE4"
            strokeWidth="1.5"
            initial={{ cx: agentPos.x, cy: agentPos.y, opacity: 1 }}
            animate={{ cx: 980, cy: 142, opacity: [1, 1, 0] }}
            transition={{ duration: 1.0, ease: [0.2, 0, 0, 1] }}
          />
        )}

        {/* Spending Authority Boundary Wall */}
        <motion.line
          x1="820"
          y1="48"
          x2="820"
          y2="270"
          stroke={isRejected ? "#B84B43" : "#E5DB71"}
          strokeWidth={isRejected ? "3" : "2"}
          initial={{ pathLength: 0 }}
          animate={{ pathLength: 1 }}
          transition={{ duration: 0.7, delay: 0.2 }}
        />
        <text
          x="820"
          y="36"
          textAnchor="middle"
          fill={isRejected ? "#FCA5A5" : "#E5DB71"}
          fontSize="10.5"
          fontWeight="600"
          fontFamily="var(--font-mono)"
        >
          SPENDING AUTHORITY BOUNDARY
        </text>
        <text
          x="820"
          y="298"
          textAnchor="middle"
          fill="#F1EEE4"
          fillOpacity="0.82"
          fontSize="10"
          fontFamily="var(--font-mono)"
        >
          {agentActive
            ? `CAP ${formatUsdcFromStroops(spendingLimitStroops)} USDC`
            : "UNINITIALIZED CAP"}
        </text>

        {/* Rejection Collision Marker at Boundary */}
        {isRejected && (
          <g transform="translate(820, 200)">
            <motion.circle
              r="18"
              fill="none"
              stroke="#B84B43"
              strokeWidth="2.5"
              initial={{ scale: 0.5, opacity: 1 }}
              animate={{ scale: 1.5, opacity: 0 }}
              transition={{ duration: 0.7, repeat: 2 }}
            />
            <rect x="-42" y="-34" width="84" height="20" fill="#B84B43" rx="2" />
            <text
              x="0"
              y="-20"
              textAnchor="middle"
              fill="#F1EEE4"
              fontSize="10"
              fontWeight="600"
              fontFamily="var(--font-mono)"
            >
              REJECTED
            </text>
          </g>
        )}

        {/* Node 1: OWNER WALLET */}
        <g transform="translate(90, 260)">
          <rect
            x="-7"
            y="-7"
            width="14"
            height="14"
            fill={connected ? "#E5DB71" : "#142B4C"}
            stroke="#E5DB71"
            strokeWidth="2"
          />
          <text
            x="0"
            y="-18"
            textAnchor="start"
            fill="#F1EEE4"
            fontSize="10.5"
            fontWeight="600"
            fontFamily="var(--font-mono)"
          >
            OWNER WALLET
          </text>
          <text
            x="0"
            y="34"
            textAnchor="start"
            fill="#A3A9AD"
            fontSize="9.5"
            fontFamily="var(--font-mono)"
          >
            {connected ? "PASSKEY RULE #0" : "STANDBY"}
          </text>
        </g>

        {/* Node 2: DELEGATED AGENT (moves along trajectory by real usage %) */}
        <motion.g
          animate={{ x: agentPos.x, y: agentPos.y }}
          transition={{ duration: 0.55, ease: [0.2, 0, 0, 1] }}
        >
          <circle
            r="9"
            fill={
              revoked
                ? "#B84B43"
                : agentActive
                  ? "#087F70"
                  : "#142B4C"
            }
            stroke="#F1EEE4"
            strokeWidth="2"
          />
          <line x1="0" y1="-10" x2="0" y2="-32" stroke="#F1EEE4" strokeOpacity="0.6" />
          <text
            x="0"
            y="-40"
            textAnchor="middle"
            fill="#F1EEE4"
            fontSize="10.5"
            fontWeight="600"
            fontFamily="var(--font-mono)"
          >
            {revoked ? "AGENT REVOKED" : "DELEGATED AGENT"}
          </text>
          <text
            x="0"
            y="24"
            textAnchor="middle"
            fill="#E5DB71"
            fontSize="10"
            fontFamily="var(--font-mono)"
          >
            {agentActive ? `${pctLabel} USED` : "0.00%"}
          </text>
        </motion.g>

        {/* Node 4: PAYMENT DESTINATION */}
        <g transform="translate(980, 142)">
          <polygon
            points="0,-9 9,0 0,9 -9,0"
            fill={isSettled ? "#087F70" : "#142B4C"}
            stroke={isSettled ? "#F1EEE4" : "#A3A9AD"}
            strokeWidth="1.75"
          />
          <text
            x="0"
            y="-18"
            textAnchor="middle"
            fill="#F1EEE4"
            fontSize="10.5"
            fontWeight="600"
            fontFamily="var(--font-mono)"
          >
            PAYMENT DESTINATION
          </text>
          <text
            x="0"
            y="24"
            textAnchor="middle"
            fill="#A3A9AD"
            fontSize="9.5"
            fontFamily="var(--font-mono)"
          >
            x402 RESOURCE
          </text>
        </g>
      </svg>
    </figure>
  );
}
