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
import { TESTNET_CONFIG } from "./config.js";

export async function fundViaFriendbot(publicKey: string): Promise<void> {
  const res = await fetch(
    `${TESTNET_CONFIG.friendbotUrl}?addr=${encodeURIComponent(publicKey)}`
  );
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Friendbot failed for ${publicKey}: ${res.status} ${body}`);
  }
}

export async function ensureUsdcTrustline(keypair: Keypair): Promise<string> {
  const horizon = new Horizon.Server(TESTNET_CONFIG.horizonUrl);
  const account = await horizon.loadAccount(keypair.publicKey());
  const usdc = new Asset("USDC", TESTNET_CONFIG.usdcIssuer);

  const hasTrustline = account.balances.some(
    (b) =>
      b.asset_type === "credit_alphanum4" &&
      b.asset_code === "USDC" &&
      b.asset_issuer === TESTNET_CONFIG.usdcIssuer
  );
  if (hasTrustline) {
    return "already-exists";
  }

  const tx = new TransactionBuilder(account, {
    fee: BASE_FEE,
    networkPassphrase: TESTNET_CONFIG.networkPassphrase,
  })
    .addOperation(Operation.changeTrust({ asset: usdc }))
    .setTimeout(30)
    .build();

  tx.sign(keypair);
  const result = await horizon.submitTransaction(tx);
  return result.hash;
}

export async function swapXlmForTestnetUsdc(
  keypair: Keypair,
  destUsdcAmount: string,
  maxXlmToSpend = "500"
): Promise<string> {
  const horizon = new Horizon.Server(TESTNET_CONFIG.horizonUrl);
  const account = await horizon.loadAccount(keypair.publicKey());
  const usdc = new Asset("USDC", TESTNET_CONFIG.usdcIssuer);

  const tx = new TransactionBuilder(account, {
    fee: BASE_FEE,
    networkPassphrase: TESTNET_CONFIG.networkPassphrase,
  })
    .addOperation(
      Operation.pathPaymentStrictReceive({
        sendAsset: Asset.native(),
        sendMax: maxXlmToSpend,
        destination: keypair.publicKey(),
        destAsset: usdc,
        destAmount: destUsdcAmount,
        path: [],
      })
    )
    .setTimeout(30)
    .build();

  tx.sign(keypair);
  const result = await horizon.submitTransaction(tx);
  return result.hash;
}

export async function transferUsdcSac(
  senderKeypair: Keypair,
  toAddress: string,
  rawStroops: bigint
): Promise<string> {
  const server = new rpc.Server(TESTNET_CONFIG.rpcUrl);
  const account = await server.getAccount(senderKeypair.publicKey());
  const sac = new Contract(TESTNET_CONFIG.usdcContractId);

  const built = new TransactionBuilder(account, {
    fee: BASE_FEE,
    networkPassphrase: TESTNET_CONFIG.networkPassphrase,
  })
    .addOperation(
      sac.call(
        "transfer",
        nativeToScVal(senderKeypair.publicKey(), { type: "address" }),
        nativeToScVal(toAddress, { type: "address" }),
        nativeToScVal(rawStroops, { type: "i128" })
      )
    )
    .setTimeout(30)
    .build();

  const prepared = await server.prepareTransaction(built);
  prepared.sign(senderKeypair);
  const sendResp = await server.sendTransaction(prepared);
  if (sendResp.status === "ERROR") {
    throw new Error(`SAC transfer sendTransaction failed: ${JSON.stringify(sendResp)}`);
  }
  const txResp = await server.pollTransaction(sendResp.hash, { attempts: 30 });
  if (txResp.status !== "SUCCESS") {
    throw new Error(`SAC transfer failed with status ${txResp.status}`);
  }
  return sendResp.hash;
}

export async function getUsdcBalance(address: string): Promise<bigint> {
  const server = new rpc.Server(TESTNET_CONFIG.rpcUrl);
  const sac = new Contract(TESTNET_CONFIG.usdcContractId);
  // Dummy source account for read-only simulation
  const dummy = Keypair.random().publicKey();
  const simAccount = {
    accountId: () => dummy,
    sequenceNumber: () => "0",
    incrementSequenceNumber: () => {},
  };

  const tx = new TransactionBuilder(simAccount as never, {
    fee: BASE_FEE,
    networkPassphrase: TESTNET_CONFIG.networkPassphrase,
  })
    .addOperation(
      sac.call("balance", nativeToScVal(address, { type: "address" }))
    )
    .setTimeout(30)
    .build();

  const sim = await server.simulateTransaction(tx);
  if (!rpc.Api.isSimulationSuccess(sim) || !sim.result) {
    throw new Error(`Failed to simulate USDC balance for ${address}`);
  }
  const val = scValToNative(sim.result.retval);
  return BigInt(val);
}
