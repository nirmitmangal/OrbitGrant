import { Networks } from "@stellar/stellar-sdk";

export type OperationFeeCategory =
  | "CREATE_WALLET"
  | "ADD_CONTEXT_RULE"
  | "OWNER_ADMIN_OPERATION"
  | "X402_PAYMENT";

export interface OperationFeePolicy {
  CREATE_WALLET: number;
  ADD_CONTEXT_RULE: number;
  OWNER_ADMIN_OPERATION: number;
  X402_PAYMENT: number;
}

export interface BackendConfig {
  port: number;
  allowedOrigin: string;
  network: "stellar:testnet";
  networkPassphrase: string;
  rpcUrl: string;
  horizonUrl: string;
  usdcContractId: string;
  spendingLimitPolicyAddress: string;
  ed25519VerifierAddress: string;
  webauthnVerifierAddress: string;
  accountWasmHash: string;
  facilitatorSecretKey: string;
  payeePublicKey: string;
  /** Strict ceiling for x402 USDC payment settlement (ExactStellarScheme). */
  maxTransactionFeeStroops: number;
  /** Operation-specific Testnet relayer/facilitator ceilings derived server-side. */
  operationFeeCeilings: OperationFeePolicy;
}

export const TESTNET_DEFAULTS = {
  network: "stellar:testnet" as const,
  networkPassphrase: Networks.TESTNET,
  rpcUrl: "https://soroban-testnet.stellar.org",
  horizonUrl: "https://horizon-testnet.stellar.org",
  usdcContractId: "CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA",
  spendingLimitPolicyAddress:
    "CABXBYJNZ7IUW4G3D6BND5YCAQF3ASSDMDAOKQQ63UYFSO7WUU2TIP5G",
  ed25519VerifierAddress:
    "CAAVTMCBXEIBPR64EAASKFXERVPYFZA2JYP5A3BG6PESWEFUJX5IHKN4",
  webauthnVerifierAddress:
    "CC7EKIHQP3TN4CARQDND6CEOY2UXLWWC2X5GHTD5NLAT7BG5GPZIOM3F",
  accountWasmHash:
    "1b5f4534a76322da2ad7c745f6900857a6802b0ca79850c35a03561df997785a",
  // Operation-specific Testnet fee ceilings (stroops):
  // - X402_PAYMENT: 5,000,000 (0.50 XLM; strict ceiling for normal ~3.88M-3.93M stroops Smart Account transfers)
  // - CREATE_WALLET: 250,000,000 (25.00 XLM; measured CreateContractV2 ~36.53M-171.84M stroops on Testnet)
  // - OWNER_ADMIN_OPERATION: 15,000,000 (1.50 XLM; remove_context_rule / add_signer / remove_signer)
  // - ADD_CONTEXT_RULE: 900,000,000 (90.00 XLM; bounded ceiling covering ~760.50M stroops observed add_context_rule + SpendingLimitPolicy + WebAuthn __check_auth simulation)
  defaultMaxTransactionFeeStroops: 5_000_000,
  hardMaxTransactionFeeCapStroops: 10_000_000,
  operationFeeCeilings: {
    X402_PAYMENT: 5_000_000,
    CREATE_WALLET: 250_000_000,
    OWNER_ADMIN_OPERATION: 15_000_000,
    ADD_CONTEXT_RULE: 900_000_000,
  } satisfies OperationFeePolicy,
} as const;

export function loadBackendConfig(
  env: NodeJS.ProcessEnv = process.env
): BackendConfig {
  const network = env.STELLAR_NETWORK ?? TESTNET_DEFAULTS.network;
  if (network !== "stellar:testnet") {
    throw new Error(
      `Stage 1 is restricted to stellar:testnet only (got "${network}").`
    );
  }

  const maxFeeRaw = Number(
    env.MAX_TRANSACTION_FEE_STROOPS ??
      TESTNET_DEFAULTS.defaultMaxTransactionFeeStroops
  );
  if (
    !Number.isInteger(maxFeeRaw) ||
    maxFeeRaw <= 0 ||
    maxFeeRaw > TESTNET_DEFAULTS.hardMaxTransactionFeeCapStroops
  ) {
    throw new Error(
      `MAX_TRANSACTION_FEE_STROOPS must be an integer between 1 and ${TESTNET_DEFAULTS.hardMaxTransactionFeeCapStroops}`
    );
  }

  const facilitatorSecretKey = env.FACILITATOR_SECRET_KEY ?? "";
  const payeePublicKey = env.PAYEE_PUBLIC_KEY ?? "";

  return {
    port: Number(env.PORT ?? 4000),
    allowedOrigin: env.ALLOWED_ORIGIN ?? "http://127.0.0.1:3000",
    network: "stellar:testnet",
    networkPassphrase: TESTNET_DEFAULTS.networkPassphrase,
    rpcUrl: env.STELLAR_RPC_URL ?? TESTNET_DEFAULTS.rpcUrl,
    horizonUrl: env.STELLAR_HORIZON_URL ?? TESTNET_DEFAULTS.horizonUrl,
    usdcContractId: TESTNET_DEFAULTS.usdcContractId,
    spendingLimitPolicyAddress: TESTNET_DEFAULTS.spendingLimitPolicyAddress,
    ed25519VerifierAddress: TESTNET_DEFAULTS.ed25519VerifierAddress,
    webauthnVerifierAddress: TESTNET_DEFAULTS.webauthnVerifierAddress,
    accountWasmHash: TESTNET_DEFAULTS.accountWasmHash,
    facilitatorSecretKey,
    payeePublicKey,
    maxTransactionFeeStroops: maxFeeRaw,
    operationFeeCeilings: {
      ...TESTNET_DEFAULTS.operationFeeCeilings,
      X402_PAYMENT: maxFeeRaw,
    },
  };
}
