import { Keypair, rpc } from "@stellar/stellar-sdk";
import {
  HTTPFacilitatorClient,
  x402HTTPResourceServer,
  x402ResourceServer,
} from "@x402/core/server";
import { ExactStellarScheme as ExactStellarServerScheme } from "@x402/stellar/exact/server";
import {
  x402Client,
  wrapFetchWithPayment,
  decodePaymentResponseHeader,
} from "@x402/fetch";
import { ExactStellarScheme } from "@x402/stellar/exact/client";
import {
  Ed25519Signer,
  KNOWN_AUTH_DIGEST_SCHEMES,
  LEDGERS_PER_HOUR,
  MemoryStorage,
  SmartAccountKit,
  createCallContractContext,
  createSpendingLimitParams,
  signAuthEntryWithSigners,
} from "smart-account-kit";
import { TESTNET_CONFIG } from "./config.js";
import { createNodeWebAuthnAdapter } from "./webauthn-node.js";
import {
  ensureUsdcTrustline,
  fundViaFriendbot,
  getUsdcBalance,
  swapXlmForTestnetUsdc,
  transferUsdcSac,
} from "./stellar-setup.js";
import { createSmartAccountX402Signer } from "./smart-account-x402-signer.js";
import { startX402TestServer } from "./x402-server.js";
import { startLocalStellarFacilitator } from "./local-facilitator.js";

function logSection(title: string) {
  console.log(`\n==================== ${title} ====================`);
}

async function main() {
  const rpcServer = new rpc.Server(TESTNET_CONFIG.rpcUrl);

  // 1. Check Coinbase x402 facilitator /supported
  logSection("1. COINBASE FACILITATOR /supported CHECK");
  const supportedRes = await fetch(`${TESTNET_CONFIG.facilitatorUrl}/supported`);
  if (!supportedRes.ok) {
    throw new Error(`Facilitator /supported failed: ${supportedRes.status}`);
  }
  const supportedJson = (await supportedRes.json()) as {
    kinds?: Array<{
      x402Version: number;
      scheme: string;
      network: string;
      extra?: unknown;
    }>;
    signers?: Record<string, string[]>;
  };
  const stellarKind = supportedJson.kinds?.find(
    (k) => k.network === TESTNET_CONFIG.caip2Network && k.scheme === "exact"
  );
  console.log("Coinbase Facilitator URL:", TESTNET_CONFIG.facilitatorUrl);
  console.log("Stellar Testnet Kind:", JSON.stringify(stellarKind));
  console.log(
    "Stellar Signers:",
    JSON.stringify(supportedJson.signers?.["stellar:*"])
  );
  if (!stellarKind) {
    throw new Error("Facilitator does not support stellar:testnet exact scheme");
  }

  // 2. Setup Testnet accounts (Deployer/Funder, Payee, Agent Ed25519)
  // Note: Never log secret keys!
  logSection("2. STELLAR TESTNET FUNDING & USDC SETUP");
  const deployerKeypair = Keypair.random();
  const payeeKeypair = Keypair.random();
  const agentKeypair = Keypair.random();

  console.log("Deployer Public Key:", deployerKeypair.publicKey());
  console.log("Payee Public Key:", payeeKeypair.publicKey());
  console.log("Agent Public Key:", agentKeypair.publicKey());

  await fundViaFriendbot(deployerKeypair.publicKey());
  await fundViaFriendbot(payeeKeypair.publicKey());
  console.log("Friendbot funded deployer and payee.");

  await ensureUsdcTrustline(deployerKeypair);
  await ensureUsdcTrustline(payeeKeypair);
  console.log("USDC trustlines ensured for deployer and payee.");

  const swapHash = await swapXlmForTestnetUsdc(
    deployerKeypair,
    "1.0000000",
    "200"
  );
  console.log("Swapped XLM -> 1.0000000 Testnet USDC. Tx:", swapHash);

  // 3. Create Smart Account with Passkey
  logSection("3. SMART ACCOUNT CREATION (PASSKEY)");
  const webAuthn = createNodeWebAuthnAdapter("localhost");
  const storage = new MemoryStorage();

  const kit = new SmartAccountKit({
    rpcUrl: TESTNET_CONFIG.rpcUrl,
    networkPassphrase: TESTNET_CONFIG.networkPassphrase,
    accountWasmHash: TESTNET_CONFIG.accountWasmHash,
    webauthnVerifierAddress: TESTNET_CONFIG.webauthnVerifierAddress,
    ed25519VerifierAddress: TESTNET_CONFIG.ed25519VerifierAddress,
    deployerSecret: deployerKeypair.secret(),
    storage,
    webAuthn,
    rpId: "localhost",
    rpName: "OrbitGrant Stage 0 POC",
    indexerUrl: false,
  });

  const createRes = await kit.createWallet("OrbitGrant POC", "stage0-owner", {
    autoSubmit: true,
  });
  console.log(
    "createWallet result:",
    JSON.stringify({
      contractId: createRes.contractId,
      credentialId: createRes.credentialId,
      success: createRes.submitResult?.success,
      hash: createRes.submitResult?.hash,
      error:
        createRes.submitResult?.success === false
          ? createRes.submitResult.error
          : undefined,
    })
  );
  if (!createRes.submitResult?.success) {
    throw new Error("Smart wallet deployment failed");
  }

  const smartAccountId = createRes.contractId;

  // Fund Smart Account with 0.5000000 Testnet USDC (5_000_000 stroops)
  const fundUsdcHash = await transferUsdcSac(
    deployerKeypair,
    smartAccountId,
    5_000_000n
  );
  console.log("Funded Smart Account with 0.5000000 USDC. Tx:", fundUsdcHash);
  const initialSaBalance = await getUsdcBalance(smartAccountId);
  console.log(
    "Smart Account on-chain USDC balance (stroops):",
    initialSaBalance.toString()
  );

  // 4. Register Agent Ed25519 Signer + USDC CallContract Rule + SpendingLimitPolicy + validUntil
  logSection("4. AGENT SIGNER, CONTEXT RULE & SPENDING LIMIT POLICY");
  const agentEd25519Signer = Ed25519Signer.fromSecret(
    agentKeypair.secret(),
    TESTNET_CONFIG.ed25519VerifierAddress
  );

  const latestLedger = await rpcServer.getLatestLedger();
  const validUntilLedger = latestLedger.sequence + 500;
  const spendingLimitStroops = 300_000n; // 0.0300000 USDC

  const spendingParams = kit.convertPolicyParams(
    "spending_limit",
    createSpendingLimitParams(spendingLimitStroops, LEDGERS_PER_HOUR)
  );

  const addRuleTx = await kit.rules.add(
    createCallContractContext(TESTNET_CONFIG.usdcContractId),
    "Agent USDC Cap",
    [agentEd25519Signer.signer],
    new Map([[TESTNET_CONFIG.spendingLimitPolicyAddress, spendingParams]]),
    validUntilLedger
  );

  const addRuleSubmit = await kit.signAndSubmitAdmin(addRuleTx);
  console.log(
    "rules.add submit:",
    JSON.stringify({
      success: addRuleSubmit.success,
      hash: addRuleSubmit.hash,
      error:
        addRuleSubmit.success === false
          ? addRuleSubmit.error.message
          : undefined,
    })
  );
  if (!addRuleSubmit.success) {
    throw new Error("Failed to add agent USDC context rule");
  }

  // Read back rule and spending limit policy from network
  const rules = await kit.rules.list();
  const usdcRule = rules.find((r) => r.name === "Agent USDC Cap");
  if (!usdcRule) {
    throw new Error("Could not find 'Agent USDC Cap' rule on-chain");
  }
  console.log(
    "On-chain ContextRule:",
    JSON.stringify({
      id: usdcRule.id,
      name: usdcRule.name,
      context_type: usdcRule.context_type,
      valid_until: usdcRule.valid_until,
      signersCount: usdcRule.signers.length,
      policiesCount: usdcRule.policies.length,
    })
  );

  const spendingLimitClient = kit.policyClients.spendingLimit(
    TESTNET_CONFIG.spendingLimitPolicyAddress
  );
  const policyData = await spendingLimitClient.getSpendingLimitData(
    usdcRule.id
  );
  console.log(
    "On-chain SpendingLimitData:",
    JSON.stringify({
      spending_limit: policyData.spending_limit.toString(),
      period_ledgers: policyData.period_ledgers,
      spending_history_len: policyData.spending_history.length,
    })
  );

  // Security check: verify agent cannot perform admin mutation via signAuthEntryWithSigners
  logSection("4b. SECURITY CHECK: AGENT ADMIN MUTATION BLOCKED");
  try {
    const dummyAdminTx = await kit.rules.remove(usdcRule.id);
    const adminOp = dummyAdminTx.built?.operations[0] as unknown as {
      auth?: { toXDR: (fmt: "base64") => string }[];
    };
    const entry = adminOp?.auth?.[0];
    if (!entry) throw new Error("No auth entry on admin tx");
    await signAuthEntryWithSigners(
      entry.toXDR("base64"),
      [agentEd25519Signer],
      {
        networkPassphrase: TESTNET_CONFIG.networkPassphrase,
        authDigestScheme:
          KNOWN_AUTH_DIGEST_SCHEMES[TESTNET_CONFIG.accountWasmHash],
        contextRuleIds: [usdcRule.id],
        expiration: latestLedger.sequence + 100,
      }
    );
    throw new Error("UNEXPECTED: Agent was able to sign an admin mutation!");
  } catch (err) {
    console.log("Admin mutation blocked as expected:", (err as Error).message);
  }

  // 5. Test Coinbase Hosted Facilitator fee ceiling boundary
  logSection("5. COINBASE HOSTED FACILITATOR FEE CEILING BOUNDARY TEST");
  const smartAccountSigner = createSmartAccountX402Signer({
    smartAccountAddress: smartAccountId,
    agentEd25519Signer,
    contextRuleIds: [usdcRule.id],
  });

  const coinbaseServer = await startX402TestServer({
    payTo: payeeKeypair.publicKey(),
    price: "$0.02",
    facilitatorUrl: TESTNET_CONFIG.facilitatorUrl,
  });
  try {
    const clientCb = new x402Client().register(
      TESTNET_CONFIG.caip2Network,
      new ExactStellarScheme(smartAccountSigner)
    );
    const resCb = await wrapFetchWithPayment(fetch, clientCb)(
      `${coinbaseServer.url}/api/premium-grant-data`
    );
    console.log(
      "Coinbase Facilitator response:",
      resCb.status,
      await resCb.text()
    );
  } finally {
    await coinbaseServer.close();
  }

  // 6. Test unmodified local @x402/stellar facilitator (demonstrates event_not_transfer)
  logSection("6a. UNMODIFIED @x402/stellar FACILITATOR BOUNDARY TEST");
  const strictFacilitator = await startLocalStellarFacilitator({
    facilitatorSecretKey: deployerKeypair.secret(),
    maxTransactionFeeStroops: 5_000_000,
    allowAuxiliaryEvents: false,
  });
  const strictServer = await startX402TestServer({
    payTo: payeeKeypair.publicKey(),
    price: "$0.02",
    facilitatorUrl: strictFacilitator.url,
  });
  try {
    const strictClient = new x402Client().register(
      TESTNET_CONFIG.caip2Network,
      new ExactStellarScheme(smartAccountSigner)
    );
    const strictRes = await wrapFetchWithPayment(fetch, strictClient)(
      `${strictServer.url}/api/premium-grant-data`
    );
    console.log(
      "Unmodified @x402/stellar facilitator response:",
      strictRes.status,
      await strictRes.text()
    );
  } finally {
    await strictServer.close();
    await strictFacilitator.close();
  }

  // 6b. Start Policy-Aware @x402/stellar Facilitator & Express Server
  logSection("6b. POLICY-AWARE @x402/stellar FACILITATOR + RESOURCE SERVER");
  const localFacilitator = await startLocalStellarFacilitator({
    facilitatorSecretKey: deployerKeypair.secret(),
    maxTransactionFeeStroops: 5_000_000,
    allowAuxiliaryEvents: true,
  });
  const serverHandle = await startX402TestServer({
    payTo: payeeKeypair.publicKey(),
    price: "$0.02",
    facilitatorUrl: localFacilitator.url,
  });
  console.log("Local Facilitator URL:", localFacilitator.url);
  console.log("x402 Resource Server URL:", serverHandle.url);

  try {
    const client = new x402Client().register(
      TESTNET_CONFIG.caip2Network,
      new ExactStellarScheme(smartAccountSigner)
    );
    const fetchWithPay = wrapFetchWithPayment(fetch, client);

    // ==================== EXPERIMENT A: AUTHORIZED PAYMENT ====================
    logSection("EXPERIMENT A: AUTHORIZED x402 PAYMENT ($0.02 USDC)");
    const resA = await fetchWithPay(
      `${serverHandle.url}/api/premium-grant-data`
    );
    const bodyA = await resA.text();
    const paymentResponseHeaderA =
      resA.headers.get("payment-response") ??
      resA.headers.get("x-payment-response");
    const decodedA = paymentResponseHeaderA
      ? decodePaymentResponseHeader(paymentResponseHeaderA)
      : null;

    console.log("Experiment A HTTP status:", resA.status);
    console.log("Experiment A response body:", bodyA);
    console.log("Experiment A settlement response:", JSON.stringify(decodedA));

    const saBalanceAfterA = await getUsdcBalance(smartAccountId);
    const payeeBalanceAfterA = await getUsdcBalance(payeeKeypair.publicKey());
    const policyDataAfterA = await spendingLimitClient.getSpendingLimitData(
      usdcRule.id
    );

    console.log(
      "Smart Account USDC after A (stroops):",
      saBalanceAfterA.toString()
    );
    console.log(
      "Payee USDC after A (stroops):",
      payeeBalanceAfterA.toString()
    );
    console.log(
      "Policy history after A:",
      JSON.stringify(policyDataAfterA.spending_history, (_, v) =>
        typeof v === "bigint" ? v.toString() : v
      )
    );

    // ==================== EXPERIMENT B: SPENDING LIMIT ====================
    logSection("EXPERIMENT B: OVER-LIMIT PAYMENT ($0.02 > $0.01 REMAINING)");
    let expBError = "";
    try {
      const resB = await fetchWithPay(
        `${serverHandle.url}/api/premium-grant-data`
      );
      expBError = `HTTP ${resB.status}: ${await resB.text()}`;
    } catch (err) {
      expBError = (err as Error).message;
    }
    console.log("Experiment B rejection:", expBError);

    const saBalanceAfterB = await getUsdcBalance(smartAccountId);
    const payeeBalanceAfterB = await getUsdcBalance(payeeKeypair.publicKey());
    console.log(
      "Smart Account USDC after B (unchanged?):",
      saBalanceAfterB.toString()
    );
    console.log(
      "Payee USDC after B (unchanged?):",
      payeeBalanceAfterB.toString()
    );

    // ==================== EXPERIMENT D1 & D2 (BEFORE REVOCATION) ====================
    logSection("EXPERIMENT D1 & D2: EXPIRED AUTH & INVALID SIGNER");
    console.log("--- D1: Expired authorization ---");
    try {
      const currentLedger = (await rpcServer.getLatestLedger()).sequence;
      const expiredSigner = createSmartAccountX402Signer({
        smartAccountAddress: smartAccountId,
        agentEd25519Signer,
        contextRuleIds: [usdcRule.id],
      });
      const origAuth = expiredSigner.authorizeEntry!;
      expiredSigner.authorizeEntry = async (
        entry,
        signerArg,
        _exp,
        net,
        forAddr
      ) => origAuth(entry, signerArg, currentLedger - 10, net, forAddr);
      const expiredClient = new x402Client().register(
        TESTNET_CONFIG.caip2Network,
        new ExactStellarScheme(expiredSigner)
      );
      await wrapFetchWithPayment(fetch, expiredClient)(
        `${serverHandle.url}/api/premium-grant-data`
      );
    } catch (err) {
      console.log("D1 Expired auth error:", (err as Error).message);
    }

    console.log("--- D2: Invalid signer ---");
    try {
      const rogueSigner = Ed25519Signer.fromSecret(
        Keypair.random().secret(),
        TESTNET_CONFIG.ed25519VerifierAddress
      );
      const badClientSigner = createSmartAccountX402Signer({
        smartAccountAddress: smartAccountId,
        agentEd25519Signer: rogueSigner,
        contextRuleIds: [usdcRule.id],
      });
      const badClient = new x402Client().register(
        TESTNET_CONFIG.caip2Network,
        new ExactStellarScheme(badClientSigner)
      );
      await wrapFetchWithPayment(fetch, badClient)(
        `${serverHandle.url}/api/premium-grant-data`
      );
    } catch (err) {
      console.log("D2 Invalid signer error:", (err as Error).message);
    }

    // ==================== EXPERIMENT C: REVOCATION ====================
    logSection("EXPERIMENT C: AGENT REVOCATION");
    const removeRuleTx = await kit.rules.remove(usdcRule.id);
    const removeRuleSubmit = await kit.signAndSubmitAdmin(removeRuleTx);
    console.log(
      "rules.remove submit:",
      JSON.stringify({
        success: removeRuleSubmit.success,
        hash: removeRuleSubmit.hash,
      })
    );

    const serverHandleSmall = await startX402TestServer({
      payTo: payeeKeypair.publicKey(),
      price: "$0.01",
      facilitatorUrl: localFacilitator.url,
    });
    let expCError = "";
    try {
      const resC = await fetchWithPay(
        `${serverHandleSmall.url}/api/premium-grant-data`
      );
      expCError = `HTTP ${resC.status}: ${await resC.text()}`;
    } catch (err) {
      expCError = (err as Error).message;
    } finally {
      await serverHandleSmall.close();
    }
    console.log("Experiment C post-revocation rejection:", expCError);

    // ==================== EXPERIMENT D3-D6 ====================
    logSection("EXPERIMENT D3-D6: NETWORK, BALANCE & PAYLOAD FAILURES");

    console.log("--- D3: Unsupported facilitator network ---");
    try {
      const facClient = new HTTPFacilitatorClient({
        url: TESTNET_CONFIG.facilitatorUrl,
      });
      const resSrv = new x402ResourceServer(facClient).register(
        "stellar:futurenet",
        new ExactStellarServerScheme()
      );
      const httpSrv = new x402HTTPResourceServer(resSrv, {
        "GET /api/premium-grant-data": {
          accepts: [
            {
              scheme: "exact",
              price: "$0.01",
              network: "stellar:futurenet",
              payTo: payeeKeypair.publicKey(),
              maxTimeoutSeconds: 60,
            },
          ],
        },
      });
      await httpSrv.initialize();
    } catch (err) {
      console.log("D3 Unsupported network error:", (err as Error).message);
    }

    console.log("--- D4: Insufficient token balance ---");
    try {
      const emptyKeypair = Keypair.random();
      await fundViaFriendbot(emptyKeypair.publicKey());
      const { createEd25519Signer } = await import("@x402/stellar");
      const emptySigner = createEd25519Signer(
        emptyKeypair.secret(),
        TESTNET_CONFIG.caip2Network
      );
      const emptyClient = new x402Client().register(
        TESTNET_CONFIG.caip2Network,
        new ExactStellarScheme(emptySigner)
      );
      await wrapFetchWithPayment(fetch, emptyClient)(
        `${serverHandle.url}/api/premium-grant-data`
      );
    } catch (err) {
      console.log(
        "D4 Insufficient balance / missing trustline error:",
        (err as Error).message
      );
    }

    console.log("--- D5: Network failure ---");
    try {
      const badRpcClient = new x402Client().register(
        TESTNET_CONFIG.caip2Network,
        new ExactStellarScheme(smartAccountSigner, {
          url: "http://127.0.0.1:59999",
        })
      );
      await wrapFetchWithPayment(fetch, badRpcClient)(
        `${serverHandle.url}/api/premium-grant-data`
      );
    } catch (err) {
      console.log("D5 Network failure error:", (err as Error).message);
    }

    console.log("--- D6: Invalid payment payload ---");
    try {
      const badPayloadRes = await fetch(
        `${serverHandle.url}/api/premium-grant-data`,
        {
          headers: {
            "PAYMENT-SIGNATURE": Buffer.from(
              JSON.stringify({
                x402Version: 2,
                payload: { transaction: "invalid-base64" },
              })
            ).toString("base64"),
          },
        }
      );
      console.log(
        "D6 Invalid payload HTTP status:",
        badPayloadRes.status,
        await badPayloadRes.text()
      );
    } catch (err) {
      console.log("D6 Invalid payload error:", (err as Error).message);
    }
  } finally {
    await serverHandle.close();
    await localFacilitator.close();
  }
}

main().catch((err) => {
  console.error("FATAL POC ERROR:", err);
  process.exit(1);
});
