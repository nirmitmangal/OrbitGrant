export interface FriendbotDeps {
  fetchFn?: typeof fetch;
  horizonUrl?: string;
  friendbotUrl?: string;
  maxAttempts?: number;
  baseDelayMs?: number;
  requestTimeoutMs?: number;
}

/**
 * Races an async operation against a bounded timeout (Node 22 compatible).
 */
export async function withTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
  label: string
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          reject(new Error(`STARTUP_TIMEOUT: ${label} exceeded ${timeoutMs}ms`));
        }, timeoutMs);
      }),
    ]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

/**
 * Safely funds a Stellar Testnet account via Friendbot.
 * Checks Horizon account existence BEFORE retrying after any timeout/network error
 * so ambiguous timeouts never trigger duplicate funding. Never retries permanent 4xx errors.
 * Enforces bounded per-request HTTP timeouts via AbortSignal.timeout + withTimeout.
 */
export async function safeFundTestnetAccount(
  publicKey: string,
  deps: FriendbotDeps = {}
): Promise<{ status: "already_funded" | "funded"; attempts: number }> {
  const fetchFn = deps.fetchFn ?? fetch;
  const horizonUrl = deps.horizonUrl ?? "https://horizon-testnet.stellar.org";
  const friendbotUrl = deps.friendbotUrl ?? "https://friendbot.stellar.org";
  const maxAttempts = deps.maxAttempts ?? 3;
  const baseDelayMs = deps.baseDelayMs ?? 1000;
  const requestTimeoutMs = deps.requestTimeoutMs ?? 12_000;

  let lastErr: unknown;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const acctRes = await withTimeout(
        fetchFn(`${horizonUrl}/accounts/${publicKey}`, {
          signal: AbortSignal.timeout(requestTimeoutMs),
        }),
        requestTimeoutMs + 500,
        `Horizon account lookup (${publicKey.slice(0, 8)}...)`
      );
      if (acctRes.ok) {
        return {
          status: attempt === 1 ? "already_funded" : "funded",
          attempts: attempt,
        };
      }
      if (acctRes.status !== 404) {
        throw new Error(`Horizon check failed with HTTP ${acctRes.status}`);
      }

      const fbRes = await withTimeout(
        fetchFn(`${friendbotUrl}?addr=${encodeURIComponent(publicKey)}`, {
          signal: AbortSignal.timeout(requestTimeoutMs),
        }),
        requestTimeoutMs + 500,
        `Friendbot funding (${publicKey.slice(0, 8)}...)`
      );
      if (fbRes.ok) {
        return { status: "funded", attempts: attempt };
      }
      // Permanent 4xx error (e.g. invalid address) — do not retry
      if (fbRes.status >= 400 && fbRes.status < 500 && fbRes.status !== 429) {
        throw new Error(`Friendbot permanent failure: HTTP ${fbRes.status}`);
      }
      lastErr = new Error(`Friendbot transient error: HTTP ${fbRes.status}`);
    } catch (err) {
      if (err instanceof Error && err.message.includes("permanent failure")) {
        throw err;
      }
      lastErr = err;
    }

    if (attempt < maxAttempts) {
      await new Promise((r) => setTimeout(r, baseDelayMs * attempt));
    }
  }

  throw lastErr instanceof Error
    ? lastErr
    : new Error("Friendbot funding failed after bounded retries");
}

/**
 * Polls Soroban RPC for transaction finality with explicit ambiguous-timeout error
 * (never converts an unknown timeout into fake success).
 */
export async function pollTransactionWithVerification<T extends { status: string }>(
  getTransaction: (hash: string) => Promise<T>,
  hash: string,
  maxAttempts = 20,
  intervalMs = 1000
): Promise<T & { status: "SUCCESS" | "FAILED" }> {
  for (let i = 0; i < maxAttempts; i++) {
    const res = await getTransaction(hash);
    if (res.status === "SUCCESS" || res.status === "FAILED") {
      return res as T & { status: "SUCCESS" | "FAILED" };
    }
    await new Promise((r) => setTimeout(r, intervalMs));
  }
  throw new Error(
    `RPC_POLL_TIMEOUT: Transaction ${hash} status remains ambiguous after ${maxAttempts} polls`
  );
}
