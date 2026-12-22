# ORBITGRANT — DESIGN SYSTEM (STAGE 1.5: ORBITAL FINANCIAL OBSERVATORY)

## Creative Direction
**"An Orbital Financial Observatory"** — Stellar Hacks: Full Orbit 2026.  
The Wallet is the Sun (`WalletStar`). The AI Agent is a Satellite (`AgentSatellite`). The Spending Limit is its Orbital Boundary (`OrbitRing`). A Payment is a Comet (`PaymentComet`) moving toward its destination (`TransactionTrajectory`). The Transaction History is the Flight Log (`FlightLogTimeline`).

## Dual-Surface Stellar Colour System
- **Midnight Ink:** `#0B1020` (cinematic hero & orbital observatory canvas)
- **Deep Space Blue:** `#002E5D` (atmospheric radial depth)
- **Stellar Solar Gold:** `#FDDA24` (primary actions, central wallet star, orbital emphasis)
- **Warm Lunar Ivory:** `#F6F3EA` (primary editorial content canvas)
- **Stellar Teal:** `#00A7B5` (confirmed transactions, verified states, payment comet)
- **Orbital Lilac:** `#B7ACE8` (agent satellite, secondary orbital geometry)
- **Graphite:** `#182131` (primary editorial ink & technical metadata on ivory)
- **Crimson Alert:** `#DC2626` / `#FCA5A5` (rejected / revoked states — always paired with explicit text labels & icons)

## Three-Font Typography System (`next/font/google`)
- **Display:** `Instrument Serif` (editorial headlines, hero & section titles)
- **Interface:** `Space Grotesk` (navigation, controls, section markers, explanatory prose)
- **Technical Data:** `IBM Plex Mono` (`tabular-nums`, used strictly for addresses, tx hashes, USDC amounts, ledger numbers, and blockchain metadata)

## Signature Visual & Motion Identity
- `OrbitalAuthorityScene` + `StellarOrbitBackground` + `StellarParticleField` + `WalletStar` + `AgentSatellite` + `OrbitRing` + `PaymentComet` + `TransactionTrajectory` + `MissionMarker`.
- Powered by `motion/react` (`<MotionConfig reducedMotion="user">`) + GPU-friendly SVG/CSS transforms (`prefers-reduced-motion` respected).
