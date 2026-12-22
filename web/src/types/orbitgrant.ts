export type FlightLogCategory =
  | "WALLET CREATED"
  | "WALLET FUNDED"
  | "AGENT AUTHORIZED"
  | "PAYMENT SETTLED"
  | "PAYMENT REJECTED"
  | "AGENT REVOKED";

export interface FlightLogEntry {
  id: string;
  timestamp: string;
  dataSource: "LIVE" | "RECORDED REPLAY" | "SIMULATED MOCK";
  category: FlightLogCategory;
  summary: string;
  txHash?: string;
  ledger?: number;
  recipient?: string;
  amountUsdc?: string;
  networkFeeStroops?: string;
  network: string;
  failureReason?: string;
}

export interface ResearchReport {
  ok: boolean;
  dataSource: string;
  reportId: string;
  query: string;
  summary: string;
  findings: string[];
  priceUsdc: string;
  settledAt: string;
}

export type OrbitalEventPulse =
  | "idle"
  | "connecting"
  | "payment_settled"
  | "payment_rejected"
  | "agent_revoked";

export type DispatchStepIndex = 0 | 1 | 2 | 3 | 4 | 5;
