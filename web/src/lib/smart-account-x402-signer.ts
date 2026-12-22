import { Networks } from "@stellar/stellar-sdk";
import type { ClientStellarSigner } from "@x402/stellar";
import {
  Ed25519Signer,
  KNOWN_AUTH_DIGEST_SCHEMES,
  signAuthEntryWithSigners,
} from "smart-account-kit";
import { WEB_TESTNET_CONFIG } from "./config";

export interface SmartAccountX402SignerOptions {
  smartAccountAddress: string;
  agentEd25519Signer: Ed25519Signer;
  contextRuleIds: number[];
  accountWasmHash?: string;
}

/**
 * Creates a @x402/stellar ClientStellarSigner backed by a Stellar Smart Account
 * and an authorized ephemeral Ed25519 agent signer.
 *
 * Bridges @x402/stellar (SDK v17) and smart-account-kit (SDK v14) via
 * canonical base64 XDR strings.
 */
export function createSmartAccountX402Signer(
  options: SmartAccountX402SignerOptions
): ClientStellarSigner {
  const wasmHash = (
    options.accountWasmHash ?? WEB_TESTNET_CONFIG.accountWasmHash
  ).toLowerCase();
  const authDigestScheme = KNOWN_AUTH_DIGEST_SCHEMES[wasmHash];
  if (!authDigestScheme) {
    throw new Error(
      `Unknown auth digest scheme for account WASM hash: ${wasmHash}`
    );
  }

  const authorizeEntry: NonNullable<ClientStellarSigner["authorizeEntry"]> =
    async (
      entry,
      _signer,
      validUntilLedgerSeq,
      networkPassphrase = Networks.TESTNET
    ) => {
      const entryAny = entry as unknown as {
        toXdr: (format: "base64") => string;
      };
      const EntryClass = entry.constructor as unknown as {
        fromXdr: (input: string, format: "base64") => typeof entry;
      };
      const entryB64 = entryAny.toXdr("base64");
      const signedB64 = await signAuthEntryWithSigners(
        entryB64,
        [options.agentEd25519Signer],
        {
          networkPassphrase,
          authDigestScheme,
          contextRuleIds: options.contextRuleIds,
          expiration: validUntilLedgerSeq,
        }
      );
      return EntryClass.fromXdr(signedB64, "base64");
    };

  return {
    address: options.smartAccountAddress,
    async signAuthEntry() {
      throw new Error(
        "Direct signAuthEntry is not used for Smart Accounts; authorizeEntry override must be called."
      );
    },
    authorizeEntry,
  };
}
