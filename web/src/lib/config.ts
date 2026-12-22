export const WEB_TESTNET_CONFIG = {
  backendUrl:
    process.env.NEXT_PUBLIC_BACKEND_URL ?? "http://127.0.0.1:4000",
  rpcUrl:
    process.env.NEXT_PUBLIC_STELLAR_RPC_URL ??
    "https://soroban-testnet.stellar.org",
  horizonUrl: "https://horizon-testnet.stellar.org",
  friendbotUrl: "https://friendbot.stellar.org",
  network: "stellar:testnet" as const,
  networkPassphrase:
    process.env.NEXT_PUBLIC_STELLAR_NETWORK_PASSPHRASE ??
    "Test SDF Network ; September 2015",
  accountWasmHash:
    process.env.NEXT_PUBLIC_ACCOUNT_WASM_HASH ??
    "1b5f4534a76322da2ad7c745f6900857a6802b0ca79850c35a03561df997785a",
  webauthnVerifierAddress:
    process.env.NEXT_PUBLIC_WEBAUTHN_VERIFIER_ADDRESS ??
    "CC7EKIHQP3TN4CARQDND6CEOY2UXLWWC2X5GHTD5NLAT7BG5GPZIOM3F",
  ed25519VerifierAddress:
    process.env.NEXT_PUBLIC_ED25519_VERIFIER_ADDRESS ??
    "CAAVTMCBXEIBPR64EAASKFXERVPYFZA2JYP5A3BG6PESWEFUJX5IHKN4",
  spendingLimitPolicyAddress:
    process.env.NEXT_PUBLIC_SPENDING_LIMIT_POLICY_ADDRESS ??
    "CABXBYJNZ7IUW4G3D6BND5YCAQF3ASSDMDAOKQQ63UYFSO7WUU2TIP5G",
  usdcContractId:
    process.env.NEXT_PUBLIC_USDC_CONTRACT_ID ??
    "CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA",
  usdcIssuer: "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5",
  usdcDecimals: 7,
} as const;

export function formatUsdcFromStroops(stroops: bigint): string {
  const whole = stroops / 10_000_000n;
  const frac = (stroops % 10_000_000n).toString().padStart(7, "0");
  return `${whole}.${frac.slice(0, 4)}`;
}

export function usdcStringToStroops(usdc: string): bigint {
  const trimmed = usdc.trim();
  if (!/^\d+(\.\d{1,7})?$/.test(trimmed)) {
    throw new Error("Enter a valid positive USDC amount (up to 7 decimals).");
  }
  const [whole, frac = ""] = trimmed.split(".");
  return BigInt(whole) * 10_000_000n + BigInt(frac.padEnd(7, "0"));
}
