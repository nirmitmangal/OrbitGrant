import {
  Asset,
  BASE_FEE,
  Contract,
  Horizon,
  Keypair,
  Operation,
  TransactionBuilder,
  nativeToScVal,
  rpc,
  scValToNative,
} from "@stellar/stellar-sdk";
import { IndexedDBStorage, SmartAccountKit } from "smart-account-kit";
import { WEB_TESTNET_CONFIG } from "./config";

export function isBrowserWebAuthnSupported(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.PublicKeyCredential !== "undefined" &&
    typeof navigator !== "undefined" &&
    typeof navigator.credentials !== "undefined"
  );
}

export function createBrowserSmartAccountKit(): SmartAccountKit {
  const rpId =
    typeof window !== "undefined" ? window.location.hostname : "127.0.0.1";

  return new SmartAccountKit({
    rpcUrl: WEB_TESTNET_CONFIG.rpcUrl,
    networkPassphrase: WEB_TESTNET_CONFIG.networkPassphrase,
    accountWasmHash: WEB_TESTNET_CONFIG.accountWasmHash,
    webauthnVerifierAddress: WEB_TESTNET_CONFIG.webauthnVerifierAddress,
    ed25519VerifierAddress: WEB_TESTNET_CONFIG.ed25519VerifierAddress,
    storage: new IndexedDBStorage(),
    rpId,
    rpName: "OrbitGrant Custody",
    relayerUrl: `${WEB_TESTNET_CONFIG.backendUrl}/api/testnet/relayer`,
    indexerUrl: false,
  });
}

export async function getOnChainUsdcBalance(address: string): Promise<bigint> {
  const server = new rpc.Server(WEB_TESTNET_CONFIG.rpcUrl);
  const sac = new Contract(WEB_TESTNET_CONFIG.usdcContractId);
  const dummy = Keypair.random().publicKey();
  const simAccount = {
    accountId: () => dummy,
    sequenceNumber: () => "0",
    incrementSequenceNumber: () => {},
  };

  const tx = new TransactionBuilder(simAccount as never, {
    fee: BASE_FEE,
    networkPassphrase: WEB_TESTNET_CONFIG.networkPassphrase,
  })
    .addOperation(
      sac.call("balance", nativeToScVal(address, { type: "address" }))
    )
    .setTimeout(30)
    .build();

  const sim = await server.simulateTransaction(tx);
  if (!rpc.Api.isSimulationSuccess(sim) || !sim.result) {
    throw new Error("Failed to read on-chain USDC balance.");
  }
  return BigInt(scValToNative(sim.result.retval));
}

/**
 * Funds a Smart Account on Stellar Testnet with 0.50 Testnet USDC using an
 * ephemeral Friendbot-funded keypair + Horizon SDEX XLM->USDC swap + SAC transfer.
 * Strictly for Testnet development; ephemeral keypair is never persisted.
 */
export async function fundSmartAccountWithTestnetUsdc(
  smartAccountId: string,
  amountUsdc = "0.5000000"
): Promise<string> {
  const faucetKp = Keypair.random();
  const fbRes = await fetch(
    `${WEB_TESTNET_CONFIG.friendbotUrl}?addr=${encodeURIComponent(
      faucetKp.publicKey()
    )}`
  );
  if (!fbRes.ok) {
    throw new Error(`Testnet Friendbot failed (${fbRes.status})`);
  }

  const horizon = new Horizon.Server(WEB_TESTNET_CONFIG.horizonUrl);
  const usdc = new Asset("USDC", WEB_TESTNET_CONFIG.usdcIssuer);
  let account = await horizon.loadAccount(faucetKp.publicKey());

  const trustTx = new TransactionBuilder(account, {
    fee: BASE_FEE,
    networkPassphrase: WEB_TESTNET_CONFIG.networkPassphrase,
  })
    .addOperation(Operation.changeTrust({ asset: usdc }))
    .setTimeout(30)
    .build();
  trustTx.sign(faucetKp);
  await horizon.submitTransaction(trustTx);

  account = await horizon.loadAccount(faucetKp.publicKey());
  const swapTx = new TransactionBuilder(account, {
    fee: BASE_FEE,
    networkPassphrase: WEB_TESTNET_CONFIG.networkPassphrase,
  })
    .addOperation(
      Operation.pathPaymentStrictReceive({
        sendAsset: Asset.native(),
        sendMax: "200",
        destination: faucetKp.publicKey(),
        destAsset: usdc,
        destAmount: amountUsdc,
        path: [],
      })
    )
    .setTimeout(30)
    .build();
  swapTx.sign(faucetKp);
  await horizon.submitTransaction(swapTx);

  const server = new rpc.Server(WEB_TESTNET_CONFIG.rpcUrl);
  const rpcAccount = await server.getAccount(faucetKp.publicKey());
  const sac = new Contract(WEB_TESTNET_CONFIG.usdcContractId);
  const stroops = BigInt(Math.round(Number(amountUsdc) * 10_000_000));

  const built = new TransactionBuilder(rpcAccount, {
    fee: BASE_FEE,
    networkPassphrase: WEB_TESTNET_CONFIG.networkPassphrase,
  })
    .addOperation(
      sac.call(
        "transfer",
        nativeToScVal(faucetKp.publicKey(), { type: "address" }),
        nativeToScVal(smartAccountId, { type: "address" }),
        nativeToScVal(stroops, { type: "i128" })
      )
    )
    .setTimeout(30)
    .build();

  const prepared = await server.prepareTransaction(built);
  prepared.sign(faucetKp);
  const sendResp = await server.sendTransaction(prepared);
  if (sendResp.status === "ERROR") {
    throw new Error("Testnet USDC transfer submission failed.");
  }
  const polled = await server.pollTransaction(sendResp.hash, { attempts: 30 });
  if (polled.status !== "SUCCESS") {
    throw new Error(`Testnet USDC transfer failed: ${polled.status}`);
  }
  return sendResp.hash;
}
