export interface RateLimitConfig {
  windowMs: number;
  maxPerClient: number;
  maxPerWallet: number;
  maxPerOperation: Record<string, number>;
  maxConcurrent: number;
  maxGlobalSponsorStroops: bigint;
}

export const DEFAULT_RATE_LIMIT_CONFIG: RateLimitConfig = {
  windowMs: 60_000,
  maxPerClient: 30,
  maxPerWallet: 12,
  maxPerOperation: {
    create_wallet: 6,
    admin_op: 10,
    facilitator_verify: 30,
    facilitator_settle: 15,
  },
  maxConcurrent: 4,
  maxGlobalSponsorStroops: 2_000_000_000n, // 200 XLM bounded Testnet sponsor budget
};

/**
 * Bounded in-memory rate limiter & global sponsor spend guard.
 * NOTE: Single-instance only; replace with a shared store (e.g. Redis)
 * before multi-instance or shared staging deployment.
 */
export class LayeredRateLimiter {
  private readonly cfg: RateLimitConfig;
  private readonly buckets = new Map<string, number[]>();
  private inFlight = 0;
  private globalSpentStroops = 0n;
  private globalReservedStroops = 0n;

  constructor(config: Partial<RateLimitConfig> = {}) {
    this.cfg = {
      ...DEFAULT_RATE_LIMIT_CONFIG,
      ...config,
      maxPerOperation: {
        ...DEFAULT_RATE_LIMIT_CONFIG.maxPerOperation,
        ...(config.maxPerOperation ?? {}),
      },
    };
  }

  private pruneAndCount(key: string, now: number): number {
    const cutoff = now - this.cfg.windowMs;
    const arr = (this.buckets.get(key) ?? []).filter((t) => t > cutoff);
    this.buckets.set(key, arr);
    return arr.length;
  }

  private recordKey(key: string, now: number): void {
    const arr = this.buckets.get(key) ?? [];
    arr.push(now);
    this.buckets.set(key, arr);
  }

  checkAndAcquire(params: {
    clientId: string;
    walletId?: string;
    operation: string;
    estimatedFeeStroops?: bigint;
    now?: number;
  }): { allowed: true; reservedStroops: bigint } | { allowed: false; reason: string } {
    const now = params.now ?? Date.now();
    const reserveAmount =
      params.estimatedFeeStroops && params.estimatedFeeStroops > 0n
        ? params.estimatedFeeStroops
        : 0n;

    if (!params.clientId || params.clientId.trim().length === 0) {
      return { allowed: false, reason: "missing_client_identity" };
    }

    if (this.inFlight >= this.cfg.maxConcurrent) {
      return { allowed: false, reason: "max_concurrent_transactions_reached" };
    }

    if (
      reserveAmount > 0n &&
      this.globalSpentStroops + this.globalReservedStroops + reserveAmount >
        this.cfg.maxGlobalSponsorStroops
    ) {
      return { allowed: false, reason: "global_sponsor_budget_exhausted" };
    }

    const clientKey = `client:${params.clientId}`;
    if (this.pruneAndCount(clientKey, now) >= this.cfg.maxPerClient) {
      return { allowed: false, reason: "client_rate_limit_exceeded" };
    }

    if (params.walletId) {
      const walletKey = `wallet:${params.walletId}`;
      if (this.pruneAndCount(walletKey, now) >= this.cfg.maxPerWallet) {
        return { allowed: false, reason: "wallet_rate_limit_exceeded" };
      }
    }

    const opLimit = this.cfg.maxPerOperation[params.operation] ?? 20;
    const opKey = `op:${params.clientId}:${params.operation}`;
    if (this.pruneAndCount(opKey, now) >= opLimit) {
      return { allowed: false, reason: "operation_rate_limit_exceeded" };
    }

    this.recordKey(clientKey, now);
    if (params.walletId) {
      this.recordKey(`wallet:${params.walletId}`, now);
    }
    this.recordKey(opKey, now);
    this.inFlight += 1;
    this.globalReservedStroops += reserveAmount;
    return { allowed: true, reservedStroops: reserveAmount };
  }

  release(actualFeeStroops = 0n, reservedStroops = 0n): void {
    this.inFlight = Math.max(0, this.inFlight - 1);
    if (reservedStroops > 0n) {
      this.globalReservedStroops =
        this.globalReservedStroops >= reservedStroops
          ? this.globalReservedStroops - reservedStroops
          : 0n;
    }
    if (actualFeeStroops > 0n) {
      this.globalSpentStroops += actualFeeStroops;
    }
  }

  getStats() {
    return {
      inFlight: this.inFlight,
      globalSpentStroops: this.globalSpentStroops,
      globalReservedStroops: this.globalReservedStroops,
      maxGlobalSponsorStroops: this.cfg.maxGlobalSponsorStroops,
    };
  }
}
