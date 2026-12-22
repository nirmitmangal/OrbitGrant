"use client";

import { useState } from "react";
import { motion } from "motion/react";
import type { OrbitalEventPulse } from "@/types/orbitgrant";

export function StellarOrbitBackground() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 1440 760"
      preserveAspectRatio="xMidYMid slice"
      style={{
        position: "absolute",
        inset: 0,
        width: "100%",
        height: "100%",
        pointerEvents: "none",
        opacity: 0.36,
      }}
    >
      <defs>
        <radialGradient id="og-bg-glow" cx="72%" cy="46%" r="55%">
          <stop offset="0%" stopColor="#002E5D" stopOpacity="0.65" />
          <stop offset="100%" stopColor="#0B1020" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect width="1440" height="760" fill="url(#og-bg-glow)" />
      <g stroke="#B7ACE8" strokeOpacity="0.14" strokeWidth="1" fill="none">
        <circle cx="1040" cy="360" r="220" strokeDasharray="3 9" />
        <circle cx="1040" cy="360" r="340" strokeDasharray="2 12" />
        <circle cx="1040" cy="360" r="470" strokeOpacity="0.08" />
        <line x1="0" y1="360" x2="1440" y2="360" strokeOpacity="0.07" />
        <line x1="1040" y1="0" x2="1040" y2="760" strokeOpacity="0.07" />
      </g>
    </svg>
  );
}

const STAR_COORDS = [
  { x: 96, y: 84, r: 1.4, o: 0.55 },
  { x: 240, y: 152, r: 1.1, o: 0.35 },
  { x: 420, y: 68, r: 1.6, o: 0.5 },
  { x: 610, y: 120, r: 1.0, o: 0.35 },
  { x: 780, y: 74, r: 1.5, o: 0.6 },
  { x: 1180, y: 92, r: 1.3, o: 0.45 },
  { x: 1340, y: 184, r: 1.8, o: 0.5 },
  { x: 164, y: 420, r: 1.2, o: 0.4 },
  { x: 520, y: 510, r: 1.3, o: 0.35 },
  { x: 1310, y: 540, r: 1.5, o: 0.45 },
  { x: 890, y: 620, r: 1.2, o: 0.4 },
];

export function StellarParticleField() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 1440 700"
      preserveAspectRatio="xMidYMid slice"
      style={{
        position: "absolute",
        inset: 0,
        width: "100%",
        height: "100%",
        pointerEvents: "none",
      }}
    >
      {STAR_COORDS.map((star, idx) => (
        <motion.circle
          key={idx}
          cx={star.x}
          cy={star.y}
          r={star.r}
          fill={idx % 3 === 0 ? "#FDDA24" : "#F6F3EA"}
          initial={{ opacity: 0, scale: 0.5 }}
          animate={{ opacity: star.o, scale: 1 }}
          transition={{ duration: 0.8, delay: idx * 0.06 }}
        />
      ))}
    </svg>
  );
}

export function WalletStar({ connected }: { connected: boolean }) {
  return (
    <g>
      <motion.circle
        cx="230"
        cy="230"
        r={connected ? 42 : 28}
        fill="#FDDA24"
        fillOpacity={connected ? 0.14 : 0.05}
        animate={{
          r: connected ? [40, 46, 40] : 28,
          fillOpacity: connected ? [0.12, 0.2, 0.12] : 0.05,
        }}
        transition={{ duration: 4, repeat: Infinity, ease: "easeInOut" }}
      />
      <motion.circle
        cx="230"
        cy="230"
        r={connected ? 20 : 14}
        fill={connected ? "#FDDA24" : "none"}
        stroke="#FDDA24"
        strokeWidth="1.5"
        strokeDasharray={connected ? "none" : "3 4"}
        animate={{ scale: connected ? 1 : 0.94 }}
        transition={{ duration: 0.35 }}
      />
      {/* Central 4-point astronomical star */}
      <path
        d="M230 202 L234 226 L258 230 L234 234 L230 258 L226 234 L202 230 L226 226 Z"
        fill={connected ? "#0B1020" : "#FDDA24"}
        fillOpacity={connected ? 0.9 : 0.45}
      />
    </g>
  );
}

export function OrbitRing({
  radius,
  stroke,
  dashArray,
  reverse = false,
  opacity = 0.35,
}: {
  radius: number;
  stroke: string;
  dashArray?: string;
  reverse?: boolean;
  opacity?: number;
}) {
  return (
    <circle
      cx="230"
      cy="230"
      r={radius}
      fill="none"
      stroke={stroke}
      strokeWidth="1.25"
      strokeDasharray={dashArray}
      strokeOpacity={opacity}
      className={reverse ? "orbit-spin-reverse" : "orbit-spin-slow"}
    />
  );
}

export function AgentSatellite({
  active,
  revoked,
}: {
  active: boolean;
  revoked: boolean;
}) {
  if (!active && !revoked) return null;

  return (
    <motion.g
      initial={{ opacity: 0, scale: 0.6 }}
      animate={
        revoked
          ? { opacity: 0, x: 90, y: -90, scale: 0.4 }
          : { opacity: 1, x: 0, y: 0, scale: 1 }
      }
      transition={{ duration: 0.55, ease: [0.2, 0, 0, 1] }}
    >
      <g className={active ? "orbit-spin-slow" : undefined}>
        {/* Satellite placed on First Orbit (r=92 at top-right angle) */}
        <g transform="translate(295, 165)">
          <circle r="11" fill="#0B1020" stroke="#B7ACE8" strokeWidth="1.5" />
          <rect x="-15" y="-2.5" width="7" height="5" rx="1" fill="#B7ACE8" />
          <rect x="8" y="-2.5" width="7" height="5" rx="1" fill="#B7ACE8" />
          <circle r="3.5" fill="#FDDA24" />
        </g>
      </g>
    </motion.g>
  );
}

export function PaymentComet({ pulse }: { pulse: OrbitalEventPulse }) {
  if (pulse !== "payment_settled") return null;

  return (
    <motion.g
      initial={{ opacity: 0 }}
      animate={{ opacity: [0, 1, 1, 0] }}
      transition={{ duration: 1.4, ease: "easeOut" }}
    >
      <motion.circle
        r="5"
        fill="#00A7B5"
        initial={{ cx: 230, cy: 230 }}
        animate={{ cx: 382, cy: 108 }}
        transition={{ duration: 1.1, ease: [0.2, 0, 0, 1] }}
      />
      <motion.line
        x1="230"
        y1="230"
        x2="382"
        y2="108"
        stroke="#00A7B5"
        strokeWidth="2"
        strokeDasharray="6 6"
        initial={{ pathLength: 0, opacity: 0.9 }}
        animate={{ pathLength: 1, opacity: 0 }}
        transition={{ duration: 1.2 }}
      />
    </motion.g>
  );
}

export function TransactionTrajectory({
  pulse,
  hasDestination,
}: {
  pulse: OrbitalEventPulse;
  hasDestination: boolean;
}) {
  const isRejected = pulse === "payment_rejected";
  const isSettled = pulse === "payment_settled";

  return (
    <g>
      {/* Trajectory arc from satellite orbit to x402 destination */}
      <path
        d="M 295 165 Q 345 120 382 108"
        fill="none"
        stroke={isRejected ? "#EF4444" : isSettled ? "#00A7B5" : "#B7ACE8"}
        strokeOpacity={isRejected || isSettled ? 0.85 : 0.28}
        strokeWidth={isRejected || isSettled ? 1.75 : 1.1}
        strokeDasharray="4 5"
      />

      {/* Boundary collision pulse when over-limit or rejected */}
      {isRejected && (
        <motion.circle
          cx="346"
          cy="132"
          r="10"
          fill="none"
          stroke="#EF4444"
          strokeWidth="2"
          initial={{ r: 4, opacity: 1 }}
          animate={{ r: 24, opacity: 0 }}
          transition={{ duration: 0.8, repeat: 2 }}
        />
      )}

      {/* External x402 Resource Destination Node */}
      <g transform="translate(382, 108)">
        <circle
          r="13"
          fill="#0B1020"
          stroke={isSettled ? "#00A7B5" : isRejected ? "#EF4444" : "#F6F3EA"}
          strokeOpacity={hasDestination ? 0.9 : 0.35}
          strokeWidth="1.5"
        />
        <circle
          r="4"
          fill={isSettled ? "#00A7B5" : isRejected ? "#EF4444" : "#F6F3EA"}
          fillOpacity={hasDestination ? 1 : 0.45}
        />
        <text
          x="0"
          y="26"
          textAnchor="middle"
          fill="#F6F3EA"
          fillOpacity="0.72"
          fontSize="10"
          fontFamily="var(--font-mono)"
        >
          x402 API
        </text>
      </g>
    </g>
  );
}

export function MissionMarker({ active }: { active: boolean }) {
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
      <circle
        cx="9"
        cy="9"
        r="7"
        fill="none"
        stroke={active ? "#FDDA24" : "currentColor"}
        strokeWidth="1.25"
        strokeOpacity={active ? 1 : 0.35}
      />
      <circle
        cx="9"
        cy="9"
        r="2.5"
        fill={active ? "#FDDA24" : "currentColor"}
        fillOpacity={active ? 1 : 0.4}
      />
    </svg>
  );
}

export interface OrbitalAuthoritySceneProps {
  connected: boolean;
  agentActive: boolean;
  revoked: boolean;
  spendingLimitStroops: bigint;
  spentStroops: bigint;
  pulse: OrbitalEventPulse;
}

export function OrbitalAuthorityScene({
  connected,
  agentActive,
  revoked,
  spendingLimitStroops,
  spentStroops,
  pulse,
}: OrbitalAuthoritySceneProps) {
  const [tilt, setTilt] = useState({ x: 0, y: 0 });

  const usageRatio =
    spendingLimitStroops > 0n
      ? Math.min(1, Number((spentStroops * 1000n) / spendingLimitStroops) / 1000)
      : 0;

  const boundaryRadius = 152;
  const circumference = 2 * Math.PI * boundaryRadius;
  const dashOffset = circumference * (1 - usageRatio);

  return (
    <div
      onMouseMove={(e) => {
        const rect = e.currentTarget.getBoundingClientRect();
        const nx = (e.clientX - rect.left) / rect.width - 0.5;
        const ny = (e.clientY - rect.top) / rect.height - 0.5;
        setTilt({ x: nx * 8, y: ny * 8 });
      }}
      onMouseLeave={() => setTilt({ x: 0, y: 0 })}
      style={{
        position: "relative",
        width: "100%",
        maxWidth: 460,
        margin: "0 auto",
        aspectRatio: "1 / 1",
      }}
    >
      <motion.svg
        role="img"
        aria-label="Orbital Authority Scene showing wallet star, agent satellite, and USDC spending limit orbit"
        viewBox="0 0 460 460"
        style={{ width: "100%", height: "100%", display: "block" }}
        animate={{ x: tilt.x, y: tilt.y }}
        transition={{ type: "spring", stiffness: 120, damping: 20 }}
      >
        {/* Outer Reference Ring */}
        <OrbitRing radius={204} stroke="#F6F3EA" dashArray="2 10" opacity={0.16} reverse />

        {/* Second Orbit: Spending Authority Boundary */}
        <OrbitRing
          radius={boundaryRadius}
          stroke={agentActive ? "#00A7B5" : "#B7ACE8"}
          dashArray="6 6"
          opacity={agentActive ? 0.35 : 0.16}
        />

        {/* Real On-Chain Spending Usage Arc */}
        {agentActive && spendingLimitStroops > 0n && (
          <motion.circle
            cx="230"
            cy="230"
            r={boundaryRadius}
            fill="none"
            stroke={
              pulse === "payment_rejected" || usageRatio >= 0.99
                ? "#EF4444"
                : "#FDDA24"
            }
            strokeWidth="3.5"
            strokeLinecap="round"
            strokeDasharray={circumference}
            initial={{ strokeDashoffset: circumference }}
            animate={{ strokeDashoffset: dashOffset }}
            transition={{ duration: 0.6, ease: [0.2, 0, 0, 1] }}
            transform="rotate(-90 230 230)"
          />
        )}

        {/* First Orbit: Agent Satellite Path */}
        <OrbitRing
          radius={92}
          stroke="#B7ACE8"
          dashArray={agentActive ? "none" : "4 6"}
          opacity={agentActive ? 0.52 : 0.2}
        />

        {/* Transaction Path & Destination */}
        <TransactionTrajectory pulse={pulse} hasDestination={connected} />

        {/* Central Wallet Star (Sun) */}
        <WalletStar connected={connected} />

        {/* Agent Satellite */}
        <AgentSatellite active={agentActive} revoked={revoked} />

        {/* Payment Comet */}
        <PaymentComet pulse={pulse} />

        {/* Telemetry Readout Labels inside SVG */}
        <text
          x="230"
          y="424"
          textAnchor="middle"
          fill="#F6F3EA"
          fillOpacity="0.62"
          fontSize="10.5"
          fontFamily="var(--font-mono)"
        >
          {!connected
            ? "ORBITAL SYSTEM STANDBY · CONNECT PASSKEY"
            : agentActive
              ? `AUTHORITY ORBIT ACTIVE · ${Math.round(usageRatio * 100)}% CONSUMED`
              : revoked
                ? "SATELLITE DETACHED · AGENT REVOKED"
                : "WALLET ILLUMINATED · AWAITING AGENT GRANT"}
        </text>
      </motion.svg>
    </div>
  );
}
