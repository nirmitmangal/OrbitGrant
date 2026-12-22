import { describe, it, expect } from "vitest";
import { Keypair } from "@stellar/stellar-sdk";
import { createEd25519Signer } from "@x402/stellar";
import {
  createPolicyAwareStellarFacilitator,
  filterAndValidateSimulationEvents,
} from "../src/policy-aware-stellar-scheme.js";
import { loadBackendConfig, TESTNET_DEFAULTS } from "../src/config.js";

const USDC_ASSET = TESTNET_DEFAULTS.usdcContractId;
const OTHER_ASSET = "CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC";
const PAYER = "CATVJ2OVNHHD7FPTUC72RQIWR7BWDW3A2NOADIYWTJHDA2DJ3Z3QEYKU";
const PAYEE = "GAF4I2DNNCA4AXHP4VHYGRIQUCN3XV73E6S7CHIW36BN6HHJLBGJ2O46";
const WRONG_PARTY = "GB6MXVXFAVMOBJKH4KZ7RSWYBGHEC3IKZNLORDSUJVRU7LUW7OIJFCRT";

function makeSymbolEvent(
  name: string,
  opts: {
    asset?: string;
    from?: string;
    to?: string;
    amount?: bigint;
    inSuccessfulContractCall?: boolean;
    malformed?: boolean;
  } = {}
) {
  const topics = opts.malformed
    ? [{ type: "scvSymbol", sym: { toString: () => name } }]
    : [
        { type: "scvSymbol", sym: { toString: () => name } },
        opts.from ?? PAYER,
        opts.to ?? PAYEE,
      ];
  return {
    inSuccessfulContractCall: opts.inSuccessfulContractCall ?? true,
    event: {
      type: { name: "contract" },
      contractId: opts.asset ?? USDC_ASSET,
      body: {
        v0: {
          topics,
          data: opts.amount ?? 200_000n,
        },
      },
    },
  };
}

// Strict mock of ExactStellarScheme.validateSimulationEvents
function mockStrictBaseValidate(
  events: unknown[],
  fromAddress: string,
  toAddress: string,
  expectedAmount: bigint | string,
  expectedAsset: string
) {
  const parsed: Array<{ from: string; to: string; amount: bigint }> = [];
  for (const raw of events as Array<{
    event: {
      contractId?: string;
      body: { v0: { topics: Array<{ type: string; sym?: { toString: () => string } }>; data: bigint } };
    };
  }>) {
    const topics = raw.event.body.v0.topics;
    const topic0 = topics[0];
    if (
      topics.length < 3 ||
      topic0?.type !== "scvSymbol" ||
      topic0.sym?.toString() !== "transfer"
    ) {
      return {
        isValid: false,
        invalidReason: "invalid_exact_stellar_payload_event_not_transfer",
        payer: fromAddress,
      };
    }
    if (!raw.event.contractId) {
      return {
        isValid: false,
        invalidReason: "invalid_exact_stellar_payload_event_missing_contract_id",
        payer: fromAddress,
      };
    }
    if (raw.event.contractId !== expectedAsset) {
      return {
        isValid: false,
        invalidReason: "invalid_exact_stellar_payload_event_wrong_asset",
        payer: fromAddress,
      };
    }
    parsed.push({
      from: topics[1] as unknown as string,
      to: topics[2] as unknown as string,
      amount: raw.event.body.v0.data,
    });
  }
  if (parsed.length === 0) {
    return {
      isValid: false,
      invalidReason: "invalid_exact_stellar_payload_no_transfer_events",
      payer: fromAddress,
    };
  }
  if (parsed.length > 1) {
    return {
      isValid: false,
      invalidReason: "invalid_exact_stellar_payload_multiple_transfers",
      payer: fromAddress,
    };
  }
  const ev = parsed[0];
  if (ev.from !== fromAddress) {
    return {
      isValid: false,
      invalidReason: "invalid_exact_stellar_payload_event_wrong_from",
      payer: fromAddress,
    };
  }
  if (ev.to !== toAddress) {
    return {
      isValid: false,
      invalidReason: "invalid_exact_stellar_payload_event_wrong_to",
      payer: fromAddress,
    };
  }
  if (ev.amount !== BigInt(expectedAmount)) {
    return {
      isValid: false,
      invalidReason: "invalid_exact_stellar_payload_event_wrong_amount",
      payer: fromAddress,
    };
  }
  return undefined;
}

describe("PolicyAwareStellarScheme — 10 Adversarial Event Filter Tests", () => {
  it("1. allows fn_call event before valid transfer", () => {
    const res = filterAndValidateSimulationEvents(
      [makeSymbolEvent("fn_call"), makeSymbolEvent("transfer")],
      PAYER,
      PAYEE,
      200_000n,
      USDC_ASSET,
      mockStrictBaseValidate
    );
    expect(res).toBeUndefined();
  });

  it("2. allows verify event before valid transfer", () => {
    const res = filterAndValidateSimulationEvents(
      [makeSymbolEvent("verify"), makeSymbolEvent("transfer")],
      PAYER,
      PAYEE,
      200_000n,
      USDC_ASSET,
      mockStrictBaseValidate
    );
    expect(res).toBeUndefined();
  });

  it("3. allows enforce event before valid transfer", () => {
    const res = filterAndValidateSimulationEvents(
      [makeSymbolEvent("enforce"), makeSymbolEvent("transfer")],
      PAYER,
      PAYEE,
      200_000n,
      USDC_ASSET,
      mockStrictBaseValidate
    );
    expect(res).toBeUndefined();
  });

  it("4. rejects when only a failed diagnostic transfer event exists", () => {
    const res = filterAndValidateSimulationEvents(
      [makeSymbolEvent("transfer", { inSuccessfulContractCall: false })],
      PAYER,
      PAYEE,
      200_000n,
      USDC_ASSET,
      mockStrictBaseValidate
    );
    expect(res?.isValid).toBe(false);
    expect(res?.invalidReason).toBe(
      "invalid_exact_stellar_payload_no_transfer_events"
    );
  });

  it("5. rejects transfer event from wrong token contract", () => {
    const res = filterAndValidateSimulationEvents(
      [makeSymbolEvent("transfer", { asset: OTHER_ASSET })],
      PAYER,
      PAYEE,
      200_000n,
      USDC_ASSET,
      mockStrictBaseValidate
    );
    expect(res?.isValid).toBe(false);
    expect(res?.invalidReason).toBe(
      "invalid_exact_stellar_payload_event_wrong_asset"
    );
  });

  it("6. rejects transfer event with wrong sender", () => {
    const res = filterAndValidateSimulationEvents(
      [makeSymbolEvent("transfer", { from: WRONG_PARTY })],
      PAYER,
      PAYEE,
      200_000n,
      USDC_ASSET,
      mockStrictBaseValidate
    );
    expect(res?.isValid).toBe(false);
    expect(res?.invalidReason).toBe(
      "invalid_exact_stellar_payload_event_wrong_from"
    );
  });

  it("7. rejects transfer event with wrong recipient", () => {
    const res = filterAndValidateSimulationEvents(
      [makeSymbolEvent("transfer", { to: WRONG_PARTY })],
      PAYER,
      PAYEE,
      200_000n,
      USDC_ASSET,
      mockStrictBaseValidate
    );
    expect(res?.isValid).toBe(false);
    expect(res?.invalidReason).toBe(
      "invalid_exact_stellar_payload_event_wrong_to"
    );
  });

  it("8. rejects transfer event with wrong amount", () => {
    const res = filterAndValidateSimulationEvents(
      [makeSymbolEvent("transfer", { amount: 100_000n })],
      PAYER,
      PAYEE,
      200_000n,
      USDC_ASSET,
      mockStrictBaseValidate
    );
    expect(res?.isValid).toBe(false);
    expect(res?.invalidReason).toBe(
      "invalid_exact_stellar_payload_event_wrong_amount"
    );
  });

  it("9. rejects multiple transfer events", () => {
    const res = filterAndValidateSimulationEvents(
      [makeSymbolEvent("transfer"), makeSymbolEvent("transfer")],
      PAYER,
      PAYEE,
      200_000n,
      USDC_ASSET,
      mockStrictBaseValidate
    );
    expect(res?.isValid).toBe(false);
    expect(res?.invalidReason).toBe(
      "invalid_exact_stellar_payload_multiple_transfers"
    );
  });

  it("10. rejects when no valid transfer event is present", () => {
    const res = filterAndValidateSimulationEvents(
      [makeSymbolEvent("enforce")],
      PAYER,
      PAYEE,
      200_000n,
      USDC_ASSET,
      mockStrictBaseValidate
    );
    expect(res?.isValid).toBe(false);
    expect(res?.invalidReason).toBe(
      "invalid_exact_stellar_payload_no_transfer_events"
    );
  });

  it("11. fails closed on malformed transfer event", () => {
    const res = filterAndValidateSimulationEvents(
      [makeSymbolEvent("transfer", { malformed: true })],
      PAYER,
      PAYEE,
      200_000n,
      USDC_ASSET,
      mockStrictBaseValidate
    );
    expect(res?.isValid).toBe(false);
    expect(res?.invalidReason).toBe(
      "invalid_exact_stellar_payload_event_not_transfer"
    );
  });
});

describe("Facilitator Fee Safety & Testnet Config", () => {
  it("enforces bounded Testnet-only network and fee ceiling", () => {
    expect(() =>
      loadBackendConfig({ STELLAR_NETWORK: "stellar:pubnet" })
    ).toThrow(/restricted to stellar:testnet/);

    expect(() =>
      loadBackendConfig({ MAX_TRANSACTION_FEE_STROOPS: "0" })
    ).toThrow(/MAX_TRANSACTION_FEE_STROOPS/);

    expect(() =>
      loadBackendConfig({ MAX_TRANSACTION_FEE_STROOPS: "999999999" })
    ).toThrow(/MAX_TRANSACTION_FEE_STROOPS/);

    const valid = loadBackendConfig({ MAX_TRANSACTION_FEE_STROOPS: "1500000" });
    expect(valid.maxTransactionFeeStroops).toBe(1_500_000);
  });

  it("configures ExactStellarScheme with bounded maxTransactionFeeStroops", () => {
    const signer = createEd25519Signer(
      Keypair.random().secret(),
      "stellar:testnet"
    );
    const scheme = createPolicyAwareStellarFacilitator([signer], {
      maxTransactionFeeStroops: 1_500_000,
    });
    expect(scheme.maxTransactionFeeStroops).toBe(1_500_000);
    expect(scheme.areFeesSponsored).toBe(true);
  });
});
