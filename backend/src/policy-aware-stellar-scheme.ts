import type { VerifyResponse } from "@x402/core/types";
import type { FacilitatorStellarSigner } from "@x402/stellar";
import { ExactStellarScheme } from "@x402/stellar/exact/facilitator";

export interface DiagnosticEventTopic {
  type?: string;
  sym?: { toString: () => string };
}

export interface DiagnosticEventLike {
  inSuccessfulContractCall?: boolean;
  event?: {
    type?: { name?: string };
    contractId?: unknown;
    body?: {
      v0?: {
        topics?: DiagnosticEventTopic[];
        data?: unknown;
      };
    };
  };
}

export type ValidateTransferEventsFn = (
  events: unknown[],
  fromAddress: string,
  toAddress: string,
  expectedAmount: bigint | string,
  expectedAsset: string
) => VerifyResponse | undefined;

/**
 * Filters Soroban simulation diagnostic events for `@x402/stellar` 2.34.0
 * (ref: x402-foundation/x402#4788) before delegating to ExactStellarScheme's
 * strict SEP-41 transfer validator.
 *
 * Security invariants (fail-closed):
 * - Ignores unsuccessful diagnostic events (`inSuccessfulContractCall === false`).
 * - Skips non-contract events and non-`transfer` auxiliary events (e.g. `fn_call`,
 *   `verify`, `enforce` from Smart Account / SpendingLimitPolicy).
 * - Never ignores any event whose first topic is `"transfer"`, even if malformed
 *   or from an unexpected contract, so `baseValidate` rejects it.
 */
export function filterAndValidateSimulationEvents(
  events: unknown[],
  fromAddress: string,
  toAddress: string,
  expectedAmount: bigint | string,
  expectedAsset: string,
  baseValidate: ValidateTransferEventsFn
): VerifyResponse | undefined {
  const transferEvents: unknown[] = [];

  for (const raw of events) {
    const diagnosticEvent = raw as DiagnosticEventLike;
    if (diagnosticEvent?.inSuccessfulContractCall === false) {
      continue;
    }

    const event = diagnosticEvent?.event;
    if (!event || event.type?.name !== "contract") {
      continue;
    }

    const topics = event.body?.v0?.topics ?? [];
    const firstTopic = topics[0];
    const isTransferTopic =
      topics.length > 0 &&
      firstTopic?.type === "scvSymbol" &&
      firstTopic?.sym?.toString() === "transfer";

    if (!isTransferTopic) {
      // Auxiliary policy/verifier/account event — safe to skip.
      continue;
    }

    // Any `transfer` event (including malformed or wrong-asset ones) is passed
    // to baseValidate so it fails closed.
    transferEvents.push(raw);
  }

  return baseValidate(
    transferEvents,
    fromAddress,
    toAddress,
    expectedAmount,
    expectedAsset
  );
}

/**
 * Creates an ExactStellarScheme facilitator instance with the policy-aware
 * simulation event filter applied (without mutating node_modules).
 */
export function createPolicyAwareStellarFacilitator(
  signers: FacilitatorStellarSigner[],
  options: {
    maxTransactionFeeStroops: number;
    rpcConfig?: { url?: string; horizonUrl?: string };
    inclusionFeeStroops?: number;
  }
): ExactStellarScheme {
  const scheme = new ExactStellarScheme(signers, {
    maxTransactionFeeStroops: options.maxTransactionFeeStroops,
    rpcConfig: options.rpcConfig,
    inclusionFeeStroops: options.inclusionFeeStroops,
  });

  const protoValidate = (
    ExactStellarScheme.prototype as unknown as {
      validateSimulationEvents: ValidateTransferEventsFn;
    }
  ).validateSimulationEvents;

  (
    scheme as unknown as {
      validateSimulationEvents: ValidateTransferEventsFn;
    }
  ).validateSimulationEvents = function (
    events,
    fromAddress,
    toAddress,
    expectedAmount,
    expectedAsset
  ) {
    return filterAndValidateSimulationEvents(
      events,
      fromAddress,
      toAddress,
      expectedAmount,
      expectedAsset,
      (filtered, from, to, amt, asset) =>
        protoValidate.call(this, filtered, from, to, amt, asset)
    );
  };

  return scheme;
}
