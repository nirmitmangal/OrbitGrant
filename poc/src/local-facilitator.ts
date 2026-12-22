import http from "node:http";
import express from "express";
import { Address, xdr } from "@stellar/stellar-sdk";
import { x402Facilitator } from "@x402/core/facilitator";
import { createEd25519Signer } from "@x402/stellar";
import { ExactStellarScheme } from "@x402/stellar/exact/facilitator";
import { TESTNET_CONFIG } from "./config.js";

export interface LocalFacilitatorHandle {
  url: string;
  close: () => Promise<void>;
}

/**
 * Starts a local x402 facilitator using @x402/stellar/exact/facilitator.
 * Set `allowAuxiliaryEvents: true` to patch `validateSimulationEvents` so it
 * ignores auxiliary Soroban contract events (such as OpenZeppelin
 * SpendingLimitPolicy events emitted during __check_auth) while still strictly
 * validating the expected SEP-41 `transfer` event.
 */
export async function startLocalStellarFacilitator(options: {
  facilitatorSecretKey: string;
  maxTransactionFeeStroops?: number;
  allowAuxiliaryEvents?: boolean;
}): Promise<LocalFacilitatorHandle> {
  const app = express();
  app.use(express.json({ limit: "1mb" }));

  const signer = createEd25519Signer(
    options.facilitatorSecretKey,
    TESTNET_CONFIG.caip2Network
  );

  const stellarFacilitator = new ExactStellarScheme([signer], {
    maxTransactionFeeStroops: options.maxTransactionFeeStroops ?? 5_000_000,
  });

  if (options.allowAuxiliaryEvents) {
    const origValidate = (
      ExactStellarScheme.prototype as unknown as {
        validateSimulationEvents: (
          events: unknown[],
          fromAddress: string,
          toAddress: string,
          expectedAmount: string,
          expectedAsset: string
        ) => unknown;
      }
    ).validateSimulationEvents;

    (
      stellarFacilitator as unknown as {
        validateSimulationEvents: (
          events: unknown[],
          fromAddress: string,
          toAddress: string,
          expectedAmount: string,
          expectedAsset: string
        ) => unknown;
      }
    ).validateSimulationEvents = function (
      events,
      fromAddress,
      toAddress,
      expectedAmount,
      expectedAsset
    ) {
      const transferEvents: unknown[] = [];
      for (const diagnosticEvent of events as Array<{
        event: {
          type: { name: string };
          body: {
            v0: {
              topics: Array<{ type: string; sym: { toString: () => string } }>;
            };
          };
          contractId?: unknown;
        };
      }>) {
        try {
          const event = diagnosticEvent.event;
          if (event.type.name !== "contract") {
            continue;
          }
          const body = event.body.v0;
          const topics = body.topics;
          const topic = topics[0];
          if (
            topics.length < 3 ||
            topic.type !== "scvSymbol" ||
            topic.sym.toString() !== "transfer"
          ) {
            continue;
          }
          transferEvents.push(diagnosticEvent);
        } catch {
          continue;
        }
      }
      if (transferEvents.length === 0) {
        return {
          isValid: false,
          invalidReason: "invalid_exact_stellar_payload_no_transfer_event",
          payer: fromAddress,
        };
      }
      return origValidate.call(
        this,
        transferEvents,
        fromAddress,
        toAddress,
        expectedAmount,
        expectedAsset
      );
    };
  }

  const facilitator = new x402Facilitator().register(
    TESTNET_CONFIG.caip2Network,
    stellarFacilitator
  );

  app.get("/supported", (_req, res) => {
    res.json(facilitator.getSupported());
  });

  app.post("/verify", async (req, res) => {
    try {
      const { paymentPayload, paymentRequirements } = req.body ?? {};
      const result = await facilitator.verify(
        paymentPayload,
        paymentRequirements
      );
      res.json(result);
    } catch (err) {
      res.status(500).json({
        isValid: false,
        invalidReason: "facilitator_verify_error",
        invalidMessage: (err as Error).message,
      });
    }
  });

  app.post("/settle", async (req, res) => {
    try {
      const { paymentPayload, paymentRequirements } = req.body ?? {};
      const result = await facilitator.settle(
        paymentPayload,
        paymentRequirements
      );
      res.json(result);
    } catch (err) {
      res.status(500).json({
        success: false,
        errorReason: "facilitator_settle_error",
        errorMessage: (err as Error).message,
      });
    }
  });

  const server = await new Promise<http.Server>((resolve) => {
    const s = app.listen(0, "127.0.0.1", () => resolve(s));
  });

  const addr = server.address();
  if (!addr || typeof addr === "string") {
    throw new Error("Failed to bind local x402 facilitator");
  }

  return {
    url: `http://127.0.0.1:${addr.port}`,
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      }),
  };
}
