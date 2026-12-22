export type FailureCategory =
  | "local_validation"
  | "authorization"
  | "facilitator"
  | "rpc"
  | "rate_limit"
  | "replay"
  | "success";

export interface PreparedFeeDiagnostics {
  totalFeeStroops: number;
  resourceFeeStroops: number | null;
  inclusionFeeStroops: number | null;
  feeCeilingStroops: number;
  cpuInstructions: number | null;
  readBytes: number | null;
  writeBytes: number | null;
  readOnlyEntries: number | null;
  readWriteEntries: number | null;
  envelopeBytes: number | null;
}

export interface StructuredLogEvent {
  requestId: string;
  operation: string;
  operationCategory?: string;
  simulatedFeeStroops?: number;
  reservedFeeStroops?: string;
  actualChargedFeeStroops?: string;
  feeAccountingSource?: string;
  feeCeilingStroops?: number;
  feeDiagnostics?: PreparedFeeDiagnostics;
  network: string;
  wallet?: string;
  txHash?: string;
  durationMs: number;
  status: "ok" | "rejected" | "error";
  failureCategory: FailureCategory;
  detail?: string;
}

const STELLAR_SECRET_RE = /\bS[A-Z2-7]{55}\b/g;

export function redactSecrets(input: string): string {
  return input.replace(STELLAR_SECRET_RE, "[REDACTED_STELLAR_SECRET]");
}

export function truncateWalletId(address?: string | null): string | undefined {
  if (!address || address.length < 12) return address ?? undefined;
  return `${address.slice(0, 4)}...${address.slice(-4)}`;
}

export function logStructured(event: StructuredLogEvent): void {
  const safeEvent: StructuredLogEvent = {
    ...event,
    wallet: truncateWalletId(event.wallet),
    detail: event.detail ? redactSecrets(event.detail).slice(0, 240) : undefined,
  };
  console.log(JSON.stringify(safeEvent));
}
