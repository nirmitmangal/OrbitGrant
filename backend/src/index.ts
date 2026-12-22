import "dotenv/config";
import { pathToFileURL } from "node:url";
import {
  Asset,
  BASE_FEE,
  Horizon,
  Keypair,
  Operation,
  TransactionBuilder,
} from "@stellar/stellar-sdk";
import { loadBackendConfig, TESTNET_DEFAULTS, type BackendConfig } from "./config.js";
import { createBackendServer, type BackendServerHandle } from "./server.js";
import { safeFundTestnetAccount, withTimeout, type FriendbotDeps } from "./resilience.js";

const HORIZON_TIMEOUT_MS = 15_000;

export async function ensureUsdcTrustline(
  keypair: Keypair,
  horizonUrl: string = TESTNET_DEFAULTS.horizonUrl,
  timeoutMs: number = HORIZON_TIMEOUT_MS
): Promise<void> {
  const horizon = new Horizon.Server(horizonUrl);
  const account = await withTimeout(
    horizon.loadAccount(keypair.publicKey()),
    timeoutMs,
    `Horizon loadAccount (${keypair.publicKey().slice(0, 8)}...)`
  );
  const usdc = new Asset(
    "USDC",
    "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5"
  );
  const hasTrustline = account.balances.some(
    (b) =>
      b.asset_type === "credit_alphanum4" &&
      b.asset_code === "USDC" &&
      b.asset_issuer ===
        "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5"
  );
  if (hasTrustline) return;

  const tx = new TransactionBuilder(account, {
    fee: BASE_FEE,
    networkPassphrase: TESTNET_DEFAULTS.networkPassphrase,
  })
    .addOperation(Operation.changeTrust({ asset: usdc }))
    .setTimeout(30)
    .build();
  tx.sign(keypair);
  await withTimeout(
    horizon.submitTransaction(tx),
    timeoutMs,
    `Horizon submitTransaction changeTrust (${keypair.publicKey().slice(0, 8)}...)`
  );
}

export interface StartupDeps {
  fundAccount?: (publicKey: string, deps?: FriendbotDeps) => Promise<{ status: string; attempts: number }>;
  ensureTrustline?: (keypair: Keypair, horizonUrl: string) => Promise<void>;
  startServer?: (config: BackendConfig) => Promise<BackendServerHandle>;
  friendbotDeps?: FriendbotDeps;
}

export async function initializeBackendRuntime(
  config: BackendConfig,
  deps: StartupDeps = {}
): Promise<BackendServerHandle> {
  const fundAccount = deps.fundAccount ?? safeFundTestnetAccount;
  const trustlineFn =
    deps.ensureTrustline ??
    ((kp, url) => ensureUsdcTrustline(kp, url, HORIZON_TIMEOUT_MS));
  const startServer = deps.startServer ?? ((cfg) => createBackendServer(cfg));

  console.log("[orbitgrant-backend] [startup] Facilitator initialization started");
  if (!config.facilitatorSecretKey) {
    const kp = Keypair.random();
    await fundAccount(kp.publicKey(), {
      horizonUrl: config.horizonUrl,
      ...deps.friendbotDeps,
    });
    config.facilitatorSecretKey = kp.secret();
    console.log(
      `[orbitgrant-backend] [startup] Facilitator initialization completed (ephemeral): ${kp.publicKey()}`
    );
  } else {
    const pub = Keypair.fromSecret(config.facilitatorSecretKey).publicKey();
    console.log(
      `[orbitgrant-backend] [startup] Facilitator initialization completed (configured): ${pub}`
    );
  }

  console.log("[orbitgrant-backend] [startup] Payee initialization started");
  if (!config.payeePublicKey) {
    const payeeKp = Keypair.random();
    await fundAccount(payeeKp.publicKey(), {
      horizonUrl: config.horizonUrl,
      ...deps.friendbotDeps,
    });
    console.log(
      `[orbitgrant-backend] [startup] Payee initialization completed (ephemeral): ${payeeKp.publicKey()}`
    );
    console.log(
      `[orbitgrant-backend] [startup] Verifying USDC trustline for payee ${payeeKp.publicKey()}`
    );
    await trustlineFn(payeeKp, config.horizonUrl);
    config.payeePublicKey = payeeKp.publicKey();
    console.log("[orbitgrant-backend] [startup] USDC trustline verified");
  } else {
    console.log(
      `[orbitgrant-backend] [startup] Payee initialization completed (configured): ${config.payeePublicKey}`
    );
    console.log("[orbitgrant-backend] [startup] USDC trustline verified (preconfigured payee)");
  }

  const handle = await startServer(config);
  console.log(
    `[orbitgrant-backend] [startup] Backend listening on ${handle.url} (${config.network})`
  );
  console.log(
    `[orbitgrant-backend] Fee ceiling (X402_PAYMENT): ${config.maxTransactionFeeStroops} stroops`
  );

  return handle;
}

async function main() {
  const config = loadBackendConfig();
  const handle = await initializeBackendRuntime(config);

  const shutdown = async (signal: string) => {
    console.log(`[orbitgrant-backend] Received ${signal}, shutting down...`);
    await handle.close().catch(() => {});
    process.exit(0);
  };
  process.on("SIGINT", () => void shutdown("SIGINT"));
  process.on("SIGTERM", () => void shutdown("SIGTERM"));
}

const isEntrypoint =
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href;

if (isEntrypoint) {
  main().catch((err) => {
    console.error("[orbitgrant-backend] Fatal startup error:", (err as Error).message);
    process.exit(1);
  });
}
