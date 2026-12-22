import crypto from "node:crypto";
import type {
  AuthenticationResponseJSON,
  PublicKeyCredentialCreationOptionsJSON,
  PublicKeyCredentialRequestOptionsJSON,
  RegistrationResponseJSON,
} from "@simplewebauthn/browser";

function toBase64Url(buf: Buffer | Uint8Array): string {
  return Buffer.from(buf)
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

function fromBase64Url(str: string): Buffer {
  const padded = str.replace(/-/g, "+").replace(/_/g, "/");
  const padLen = (4 - (padded.length % 4)) % 4;
  return Buffer.from(padded + "=".repeat(padLen), "base64");
}

/**
 * Node.js P-256 WebAuthn authenticator adapter for SmartAccountKit.
 * Generates genuine secp256r1 keys and signs WebAuthn assertions that are
 * verified on-chain by the Stellar Testnet WebAuthn verifier contract.
 */
export function createNodeWebAuthnAdapter(rpId = "localhost") {
  const { publicKey, privateKey } = crypto.generateKeyPairSync("ec", {
    namedCurve: "prime256v1",
  });

  // Export 65-byte uncompressed secp256r1 public key (0x04 || X || Y)
  const spkiDer = publicKey.export({ format: "der", type: "spki" });
  const rawPubKey = Buffer.from(spkiDer.subarray(-65));
  if (rawPubKey.length !== 65 || rawPubKey[0] !== 0x04) {
    throw new Error("Failed to extract 65-byte uncompressed P-256 public key");
  }

  const credentialId = crypto.randomBytes(32);
  const credentialIdB64Url = toBase64Url(credentialId);
  let signCount = 0;

  return {
    credentialId: credentialIdB64Url,
    publicKey: rawPubKey,

    async startRegistration({
      optionsJSON,
    }: {
      optionsJSON: PublicKeyCredentialCreationOptionsJSON;
      useAutoRegister?: boolean;
    }): Promise<RegistrationResponseJSON> {
      const origin = `https://${optionsJSON.rp?.id ?? rpId}`;
      const clientDataJSON = Buffer.from(
        JSON.stringify({
          type: "webauthn.create",
          challenge: optionsJSON.challenge,
          origin,
          crossOrigin: false,
        }),
        "utf8"
      );

      // Minimal authenticatorData: 32-byte rpIdHash + flags (UP|UV = 0x05) + 4-byte counter
      const rpIdHash = crypto
        .createHash("sha256")
        .update(optionsJSON.rp?.id ?? rpId)
        .digest();
      const flags = Buffer.from([0x05]);
      const counter = Buffer.alloc(4);
      const authData = Buffer.concat([rpIdHash, flags, counter]);

      return {
        id: credentialIdB64Url,
        rawId: credentialIdB64Url,
        type: "public-key",
        authenticatorAttachment: "platform",
        clientExtensionResults: {},
        response: {
          clientDataJSON: toBase64Url(clientDataJSON),
          attestationObject: toBase64Url(Buffer.alloc(0)),
          authenticatorData: toBase64Url(authData),
          publicKey: toBase64Url(rawPubKey),
          publicKeyAlgorithm: -7,
          transports: ["internal"],
        },
      };
    },

    async startAuthentication({
      optionsJSON,
    }: {
      optionsJSON: PublicKeyCredentialRequestOptionsJSON;
      useBrowserAutofill?: boolean;
      verifyBrowserAutofillInput?: boolean;
    }): Promise<AuthenticationResponseJSON> {
      const effectiveRpId = optionsJSON.rpId ?? rpId;
      const origin = `https://${effectiveRpId}`;
      const clientDataJSON = Buffer.from(
        JSON.stringify({
          type: "webauthn.get",
          challenge: optionsJSON.challenge,
          origin,
          crossOrigin: false,
        }),
        "utf8"
      );

      signCount += 1;
      const rpIdHash = crypto.createHash("sha256").update(effectiveRpId).digest();
      const flags = Buffer.from([0x05]); // UP (0x01) | UV (0x04)
      const counter = Buffer.alloc(4);
      counter.writeUInt32BE(signCount, 0);
      const authenticatorData = Buffer.concat([rpIdHash, flags, counter]);

      const clientDataHash = crypto
        .createHash("sha256")
        .update(clientDataJSON)
        .digest();
      const signedData = Buffer.concat([authenticatorData, clientDataHash]);

      // Node's crypto.sign with "sha256" hashes signedData and produces DER ECDSA signature
      const signature = crypto.sign("sha256", signedData, privateKey);

      return {
        id: credentialIdB64Url,
        rawId: credentialIdB64Url,
        type: "public-key",
        authenticatorAttachment: "platform",
        clientExtensionResults: {},
        response: {
          clientDataJSON: toBase64Url(clientDataJSON),
          authenticatorData: toBase64Url(authenticatorData),
          signature: toBase64Url(signature),
          userHandle: toBase64Url(fromBase64Url(credentialIdB64Url)),
        },
      };
    },
  };
}
