import "dotenv/config";
import {
  Asset,
  BASE_FEE,
  Horizon,
  Keypair,
  Operation,
  TransactionBuilder,
} from "@stellar/stellar-sdk";
import { loadBackendConfig, TESTNET_DEFAULTS } from "./config.js";
import { createBackendServer } from "./server.js";
import { safeFundTestnetAccount } from "./resilience.js";

async function ensureUsdcTrustline(keypair: Keypair) {
  const horizon = new Horizon.Server(TESTNET_DEFAULTS.horizonUrl);
  const account = await horizon.loadAccount(keypair.publicKey());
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
  await horizon.submitTransaction(tx);
}

async function main() {
  const config = loadBackendConfig();

  if (!config.facilitatorSecretKey) {
    const kp = Keypair.random();
    await safeFundTestnetAccount(kp.publicKey());
    config.facilitatorSecretKey = kp.secret();
    console.log(
      `[orbitgrant-backend] Generated ephemeral Testnet facilitator: ${kp.publicKey()}`
    );
  }
  if (!config.payeePublicKey) {
    const payeeKp = Keypair.random();
    await safeFundTestnetAccount(payeeKp.publicKey());
    await ensureUsdcTrustline(payeeKp);
    config.payeePublicKey = payeeKp.publicKey();
    console.log(
      `[orbitgrant-backend] Generated ephemeral Testnet payee: ${payeeKp.publicKey()}`
    );
  }

  const handle = await createBackendServer(config);
  console.log(`[orbitgrant-backend] Listening on ${handle.url} (${config.network})`);
  console.log(
    `[orbitgrant-backend] Fee ceiling: ${config.maxTransactionFeeStroops} stroops`
  );

  const shutdown = async (signal: string) => {
    console.log(`[orbitgrant-backend] Received ${signal}, shutting down...`);
    await handle.close().catch(() => {});
    process.exit(0);
  };
  process.on("SIGINT", () => void shutdown("SIGINT"));
  process.on("SIGTERM", () => void shutdown("SIGTERM"));
}

main().catch((err) => {
  console.error("[orbitgrant-backend] Fatal startup error:", err.message);
  process.exit(1);
});
