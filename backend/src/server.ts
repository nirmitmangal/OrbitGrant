import crypto from "node:crypto";
import http from "node:http";
import express from "express";
import cors from "cors";
import { z } from "zod";
import {
  BASE_FEE,
  Keypair,
  Operation,
  Transaction,
  TransactionBuilder,
  rpc as stellarRpc,
  xdr as stellarXdr,
} from "@stellar/stellar-sdk";
import { x402Facilitator } from "@x402/core/facilitator";
import {
  HTTPFacilitatorClient,
  x402ResourceServer,
} from "@x402/core/server";
import { paymentMiddleware } from "@x402/express";
import { createEd25519Signer } from "@x402/stellar";
import { ExactStellarScheme as ExactStellarServerScheme } from "@x402/stellar/exact/server";
import type { BackendConfig } from "./config.js";
import { createPolicyAwareStellarFacilitator } from "./policy-aware-stellar-scheme.js";
import { logStructured } from "./logger.js";
import { LayeredRateLimiter } from "./rate-limiter.js";
import {
  RelayerIdempotencyStore,
  RelayerValidationError,
  assertFeeWithinPolicy,
  extractPreparedFeeDiagnostics,
  parseRelayerXdr,
  resolveFinalChargedFeeStroops,
  validateRelayerOperation,
} from "./relayer-security.js";
import { pollTransactionWithVerification } from "./resilience.js";
import { sdk17 } from "./stellar-sdk-v17.js";

const facilitatorPayloadSchema = z.object({
  paymentPayload: z.record(z.unknown()),
  paymentRequirements: z.record(z.unknown()),
});

const relayerFuncAuthSchema = z.object({
  func: z.string().min(1).max(65536),
  auth: z.array(z.string().min(1).max(65536)).min(1).max(8),
});

export interface BackendServerHandle {
  app: express.Express;
  server: http.Server;
  url: string;
  rateLimiter: LayeredRateLimiter;
  idempotency: RelayerIdempotencyStore;
  close: () => Promise<void>;
}

export interface RelayerRpcClient {
  getLatestLedger(): Promise<{ sequence: number }>;
  getAccount(address: string): Promise<unknown>;
  prepareTransaction(tx: unknown): Promise<unknown>;
  sendTransaction(tx: unknown): Promise<{ status: string; hash: string }>;
  getTransaction(hash: string): Promise<{ status: string; [key: string]: unknown }>;
}

export async function createBackendServer(
  config: BackendConfig,
  options: {
    rateLimiter?: LayeredRateLimiter;
    idempotency?: RelayerIdempotencyStore;
    rpcServer?: RelayerRpcClient;
    port?: number;
  } = {}
): Promise<BackendServerHandle> {
  if (!config.facilitatorSecretKey) {
    throw new Error("FACILITATOR_SECRET_KEY is required");
  }
  if (!config.payeePublicKey) {
    throw new Error("PAYEE_PUBLIC_KEY is required");
  }

  const rateLimiter = options.rateLimiter ?? new LayeredRateLimiter();
  const idempotency = options.idempotency ?? new RelayerIdempotencyStore();

  const app = express();
  app.set("trust proxy", process.env.TRUST_PROXY === "1" ? 1 : false);
  app.disable("x-powered-by");
  app.use((_req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("Cache-Control", "no-store");
    next();
  });
  const configuredOrigins = config.allowedOrigin
    .split(",")
    .map((o) => o.trim().replace(/\/+$/, ""))
    .filter((o) => o.length > 0 && o !== "*");
  const allowedOrigins = Array.from(
    new Set([
      ...configuredOrigins,
      "http://localhost:3000",
      "http://127.0.0.1:3000",
    ])
  );
  app.use(
    cors({
      origin: allowedOrigins,
      methods: ["GET", "POST", "OPTIONS"],
      exposedHeaders: [
        "PAYMENT-REQUIRED",
        "PAYMENT-RESPONSE",
        "X-PAYMENT-RESPONSE",
      ],
    })
  );
  app.use(express.json({ limit: "256kb" }));

  const facilitatorSigner = createEd25519Signer(
    config.facilitatorSecretKey,
    config.network
  );
  const stellarFacilitator = createPolicyAwareStellarFacilitator(
    [facilitatorSigner],
    {
      maxTransactionFeeStroops: config.maxTransactionFeeStroops,
      rpcConfig: {
        url: config.rpcUrl,
        horizonUrl: config.horizonUrl,
      },
    }
  );

  const facilitator = new x402Facilitator().register(
    config.network,
    stellarFacilitator
  );

  app.get("/api/health", (_req, res) => {
    res.json({
      ok: true,
      network: config.network,
      facilitatorReady: true,
      timestamp: new Date().toISOString(),
    });
  });

  app.get("/api/ready", async (_req, res) => {
    try {
      const rpcServer: RelayerRpcClient =
      options.rpcServer ??
      (new sdk17.rpc.Server(config.rpcUrl) as unknown as RelayerRpcClient);
      const latest = await Promise.race([
        rpcServer.getLatestLedger(),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error("RPC_TIMEOUT")), 5000)
        ),
      ]);
      res.json({
        ok: true,
        ready: true,
        network: config.network,
        rpcReachable: true,
        latestLedger: latest.sequence,
        facilitatorReady: true,
        timestamp: new Date().toISOString(),
      });
    } catch {
      res.status(503).json({
        ok: false,
        ready: false,
        network: config.network,
        rpcReachable: false,
        facilitatorReady: true,
        timestamp: new Date().toISOString(),
      });
    }
  });

  app.get("/api/network", (_req, res) => {
    res.json({
      network: config.network,
      networkPassphrase: config.networkPassphrase,
      rpcUrl: config.rpcUrl,
      usdcContractId: config.usdcContractId,
      spendingLimitPolicyAddress: config.spendingLimitPolicyAddress,
      ed25519VerifierAddress: config.ed25519VerifierAddress,
      webauthnVerifierAddress: config.webauthnVerifierAddress,
      accountWasmHash: config.accountWasmHash,
      maxTransactionFeeStroops: config.maxTransactionFeeStroops,
      areFeesSponsored: true,
    });
  });

  app.get("/api/facilitator/supported", (_req, res) => {
    res.json(facilitator.getSupported());
  });

  app.post("/api/facilitator/verify", async (req, res) => {
    const reqId = crypto.randomUUID();
    const start = Date.now();
    const clientId = req.ip || "local";
    const acq = rateLimiter.checkAndAcquire({
      clientId,
      operation: "facilitator_verify",
    });
    if (!acq.allowed) {
      logStructured({
        requestId: reqId,
        operation: "facilitator_verify",
        network: config.network,
        durationMs: Date.now() - start,
        status: "rejected",
        failureCategory: "rate_limit",
        detail: acq.reason,
      });
      res.status(429).json({ isValid: false, invalidReason: acq.reason });
      return;
    }

    try {
      const parsed = facilitatorPayloadSchema.safeParse(req.body);
      if (!parsed.success) {
        logStructured({
          requestId: reqId,
          operation: "facilitator_verify",
          network: config.network,
          durationMs: Date.now() - start,
          status: "rejected",
          failureCategory: "local_validation",
          detail: "Invalid verify request body",
        });
        res.status(400).json({ error: "Invalid verify request body" });
        return;
      }

      if (
        (parsed.data.paymentRequirements as { network?: string }).network !== config.network ||
        (parsed.data.paymentPayload as { accepted?: { network?: string } }).accepted?.network !== config.network
      ) {
        res.status(400).json({
          isValid: false,
          invalidReason: `Unsupported network: expected ${config.network}`,
          error: `Unsupported network: expected ${config.network}`,
        });
        return;
      }

      const result = await facilitator.verify(
        parsed.data.paymentPayload as never,
        parsed.data.paymentRequirements as never
      );
      logStructured({
        requestId: reqId,
        operation: "facilitator_verify",
        network: config.network,
        wallet: result.payer,
        durationMs: Date.now() - start,
        status: result.isValid ? "ok" : "rejected",
        failureCategory: result.isValid ? "success" : "facilitator",
        detail: result.invalidReason,
      });
      res.json(result);
    } catch (err) {
      logStructured({
        requestId: reqId,
        operation: "facilitator_verify",
        network: config.network,
        durationMs: Date.now() - start,
        status: "error",
        failureCategory: "facilitator",
        detail: (err as Error).message,
      });
      res.status(500).json({
        isValid: false,
        invalidReason: "facilitator_verify_error",
      });
    } finally {
      rateLimiter.release();
    }
  });

  app.post("/api/facilitator/settle", async (req, res) => {
    const reqId = crypto.randomUUID();
    const start = Date.now();
    const clientId = req.ip || "local";
    const settleReservedFee = BigInt(config.operationFeeCeilings.X402_PAYMENT);
    const acq = rateLimiter.checkAndAcquire({
      clientId,
      operation: "facilitator_settle",
      estimatedFeeStroops: settleReservedFee,
    });
    if (!acq.allowed) {
      res.status(429).json({ success: false, errorReason: acq.reason });
      return;
    }

    let settleChargedFee = 0n;
    try {
      const parsed = facilitatorPayloadSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: "Invalid settle request body" });
        return;
      }
      if (
        (parsed.data.paymentRequirements as { network?: string }).network !== config.network ||
        (parsed.data.paymentPayload as { accepted?: { network?: string } }).accepted?.network !== config.network
      ) {
        res.status(400).json({
          success: false,
          errorReason: `Unsupported network: expected ${config.network}`,
          error: `Unsupported network: expected ${config.network}`,
        });
        return;
      }

      const result = await facilitator.settle(
        parsed.data.paymentPayload as never,
        parsed.data.paymentRequirements as never
      );
      if (result.success) {
        settleChargedFee = settleReservedFee;
      }
      logStructured({
        requestId: reqId,
        operation: "facilitator_settle",
        operationCategory: "X402_PAYMENT",
        feeCeilingStroops: config.operationFeeCeilings.X402_PAYMENT,
        network: config.network,
        wallet: result.payer,
        txHash: result.transaction,
        durationMs: Date.now() - start,
        status: result.success ? "ok" : "rejected",
        failureCategory: result.success ? "success" : "facilitator",
        detail: result.errorReason,
      });
      res.json(result);
    } catch (err) {
      logStructured({
        requestId: reqId,
        operation: "facilitator_settle",
        network: config.network,
        durationMs: Date.now() - start,
        status: "error",
        failureCategory: "rpc",
        detail: (err as Error).message,
      });
      res.status(500).json({
        success: false,
        errorReason: "facilitator_settle_error",
      });
    } finally {
      rateLimiter.release(settleChargedFee, acq.reservedStroops);
    }
  });

  // Read-only preflight for signed Smart Account Kit admin operations.
  // This validates and prepares the exact signed {func, auth} payload, but
  // never signs, sends, or reserves sponsor spend.
  app.post("/api/testnet/relayer/preflight", async (req, res) => {
    const reqId = crypto.randomUUID();
    const start = Date.now();
    const clientId = req.ip || "local";

    if (req.body && typeof req.body === "object" && "xdr" in req.body) {
      res.status(403).json({
        success: false,
        preflight: true,
        submitted: false,
        error: "Raw XDR fee-bump mode is disabled",
        errorCode: "UNAPPROVED_MODE",
      });
      return;
    }

    const parsed = relayerFuncAuthSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        success: false,
        preflight: true,
        submitted: false,
        error: "Invalid relayer payload",
        errorCode: "INVALID_PARAMS",
      });
      return;
    }

    try {
      parseRelayerXdr(parsed.data.func, parsed.data.auth);
    } catch (err) {
      const diag = err instanceof RelayerValidationError ? err.diagnostics : undefined;
      logStructured({
        requestId: reqId,
        operation: "relayer_preflight_xdr_parse",
        network: config.network,
        durationMs: Date.now() - start,
        status: "rejected",
        failureCategory: "local_validation",
        detail: diag
          ? `decoder=${diag.decoderSdk} field=${diag.field} len=${diag.inputLength} err=${diag.errorCategory}`
          : "INVALID_XDR",
      });
      res.status(400).json({
        success: false,
        preflight: true,
        submitted: false,
        error: "Malformed Soroban XDR in relayer payload",
        errorCode: "INVALID_XDR",
        diagnostics: diag,
      });
      return;
    }

    const rpcServer: RelayerRpcClient =
      options.rpcServer ??
      (new sdk17.rpc.Server(config.rpcUrl) as unknown as RelayerRpcClient);

    let validated;
    try {
      const latest = await rpcServer.getLatestLedger();
      validated = validateRelayerOperation(
        parsed.data.func,
        parsed.data.auth,
        config,
        latest.sequence
      );
    } catch (err) {
      if (err instanceof RelayerValidationError) {
        res.status(err.statusCode).json({
          success: false,
          preflight: true,
          submitted: false,
          error: err.message,
          errorCode: err.code,
        });
        return;
      }
      res.status(502).json({
        success: false,
        preflight: true,
        submitted: false,
        error: "Failed to reach Stellar Testnet RPC",
        errorCode: "RPC_UNAVAILABLE",
      });
      return;
    }

    if (validated.functionName !== "add_context_rule") {
      res.status(403).json({
        success: false,
        preflight: true,
        submitted: false,
        error: "Preflight is currently enabled only for add_context_rule",
        errorCode: "PREFLIGHT_UNSUPPORTED_OPERATION",
      });
      return;
    }

    const acq = rateLimiter.checkAndAcquire({
      clientId,
      walletId: validated.walletAddress,
      operation: "relayer_preflight",
    });
    if (!acq.allowed) {
      res.status(429).json({
        success: false,
        preflight: true,
        submitted: false,
        error: `Preflight rate limit exceeded: ${acq.reason}`,
        errorCode: "RATE_LIMITED",
      });
      return;
    }

    try {
      const sponsorKp = sdk17.Keypair.fromSecret(config.facilitatorSecretKey);
      const account = await rpcServer.getAccount(sponsorKp.publicKey());
      const hostFunction = sdk17.xdr.HostFunction.fromXDR(parsed.data.func, "base64");
      const auth = parsed.data.auth.map((entryB64) =>
        sdk17.xdr.SorobanAuthorizationEntry.fromXDR(entryB64, "base64")
      );

      const built = new sdk17.TransactionBuilder(account as never, {
        fee: sdk17.BASE_FEE,
        networkPassphrase: config.networkPassphrase,
      })
        .addOperation(sdk17.Operation.invokeHostFunction({ func: hostFunction, auth }))
        .setTimeout(60)
        .build();

      // prepareTransaction simulates and estimates resources. No sign/send here.
      const prepared = (await rpcServer.prepareTransaction(built)) as {
        fee: string | number;
        toXDR?: () => string;
        toEnvelope?: () => unknown;
      };
      const feeStroops = Number(prepared.fee);
      if (!Number.isSafeInteger(feeStroops) || feeStroops < 0) {
        throw new Error("INVALID_PREPARED_FEE");
      }

      const feeCeilingStroops = config.operationFeeCeilings[validated.feeCategory];
      const feeDiagnostics = extractPreparedFeeDiagnostics(prepared, feeCeilingStroops);
      const canSubmit = feeStroops <= feeCeilingStroops;

      logStructured({
        requestId: reqId,
        operation: "add_context_rule_preflight",
        operationCategory: validated.feeCategory,
        simulatedFeeStroops: feeStroops,
        feeCeilingStroops,
        feeDiagnostics,
        network: config.network,
        wallet: validated.walletAddress,
        durationMs: Date.now() - start,
        status: canSubmit ? "ok" : "rejected",
        failureCategory: canSubmit ? "success" : "local_validation",
        detail: canSubmit ? "simulation_only" : "fee_ceiling_exceeded",
      });

      res.status(200).json({
        success: true,
        preflight: true,
        submitted: false,
        canSubmit,
        feeStroops,
        feeCeilingStroops,
        feeDiagnostics,
      });
    } catch {
      logStructured({
        requestId: reqId,
        operation: "add_context_rule_preflight",
        operationCategory: validated.feeCategory,
        network: config.network,
        wallet: validated.walletAddress,
        durationMs: Date.now() - start,
        status: "error",
        failureCategory: "rpc",
        detail: "preflight_simulation_failed",
      });
      res.status(502).json({
        success: false,
        preflight: true,
        submitted: false,
        error: "Relayer preflight simulation failed",
        errorCode: "PREFLIGHT_FAILED",
      });
    } finally {
      // Preflight never reserves sponsor spend.
      rateLimiter.release();
    }
  });
  // Hardened Testnet-only SmartAccountKit relayer endpoint
  app.post("/api/testnet/relayer", async (req, res) => {
    const reqId = crypto.randomUUID();
    const start = Date.now();
    const clientId = req.ip || "local";

    if (req.body && typeof req.body === "object" && "xdr" in req.body) {
      logStructured({
        requestId: reqId,
        operation: "relayer_xdr_rejected",
        network: config.network,
        durationMs: Date.now() - start,
        status: "rejected",
        failureCategory: "authorization",
        detail: "Raw XDR fee-bump mode is disabled",
      });
      res.status(403).json({
        success: false,
        error: "Raw XDR fee-bump mode is disabled",
        errorCode: "UNAPPROVED_MODE",
      });
      return;
    }

    const parsed = relayerFuncAuthSchema.safeParse(req.body);
    if (!parsed.success) {
      logStructured({
        requestId: reqId,
        operation: "relayer_invalid_body",
        network: config.network,
        durationMs: Date.now() - start,
        status: "rejected",
        failureCategory: "local_validation",
      });
      res.status(400).json({
        success: false,
        error: "Invalid relayer payload",
        errorCode: "INVALID_PARAMS",
      });
      return;
    }

    try {
      parseRelayerXdr(parsed.data.func, parsed.data.auth);
    } catch (err) {
      const diag =
        err instanceof RelayerValidationError ? err.diagnostics : undefined;
      logStructured({
        requestId: reqId,
        operation: "relayer_xdr_parse",
        network: config.network,
        durationMs: Date.now() - start,
        status: "rejected",
        failureCategory: "local_validation",
        detail: diag
          ? `decoder=${diag.decoderSdk} field=${diag.field} len=${diag.inputLength} err=${diag.errorCategory}`
          : "INVALID_XDR",
      });
      res.status(400).json({
        success: false,
        error:
          err instanceof Error
            ? err.message
            : "Malformed Soroban XDR in relayer payload",
        errorCode: "INVALID_XDR",
        diagnostics: diag,
      });
      return;
    }

    const rpcServer: RelayerRpcClient =
      options.rpcServer ??
      (new sdk17.rpc.Server(config.rpcUrl) as unknown as RelayerRpcClient);
    let validated;
    try {
      const latest = await rpcServer.getLatestLedger();
      validated = validateRelayerOperation(
        parsed.data.func,
        parsed.data.auth,
        config,
        latest.sequence
      );
    } catch (err) {
      if (err instanceof RelayerValidationError) {
        logStructured({
          requestId: reqId,
          operation: "relayer_validate",
          network: config.network,
          durationMs: Date.now() - start,
          status: "rejected",
          failureCategory:
            err.statusCode === 400 ? "local_validation" : "authorization",
          detail: err.code,
        });
        res.status(err.statusCode).json({
          success: false,
          error: err.message,
          errorCode: err.code,
        });
        return;
      }
      res.status(502).json({
        success: false,
        error: "Failed to reach Stellar Testnet RPC",
        errorCode: "RPC_UNAVAILABLE",
      });
      return;
    }

    const acq = rateLimiter.checkAndAcquire({
      clientId,
      walletId: validated.walletAddress,
      operation: validated.kind,
      estimatedFeeStroops: BigInt(config.operationFeeCeilings[validated.feeCategory]),
    });
    if (!acq.allowed) {
      logStructured({
        requestId: reqId,
        operation: validated.functionName,
        operationCategory: validated.feeCategory,
        feeCeilingStroops: config.operationFeeCeilings[validated.feeCategory],
        network: config.network,
        wallet: validated.walletAddress,
        durationMs: Date.now() - start,
        status: "rejected",
        failureCategory: "rate_limit",
        detail: acq.reason,
      });
      res.status(429).json({
        success: false,
        error: `Rate limit exceeded: ${acq.reason}`,
        errorCode: "RATE_LIMITED",
      });
      return;
    }

    const idem = idempotency.begin(
      validated.operationDigest,
      validated.authNonceKey
    );
    if (idem.action === "return_confirmed") {
      rateLimiter.release(0n, acq.reservedStroops);
      logStructured({
        requestId: reqId,
        operation: validated.functionName,
        network: config.network,
        wallet: validated.walletAddress,
        txHash: idem.hash,
        durationMs: Date.now() - start,
        status: "ok",
        failureCategory: "success",
        detail: "idempotent_replay",
      });
      res.json({ success: true, hash: idem.hash, idempotentReplay: true });
      return;
    }
    if (idem.action === "reject_in_flight") {
      rateLimiter.release(0n, acq.reservedStroops);
      res.status(409).json({
        success: false,
        error: "Identical transaction is already in flight",
        errorCode: "CONCURRENT_DUPLICATE",
      });
      return;
    }
    if (idem.action === "reject_replay") {
      rateLimiter.release(0n, acq.reservedStroops);
      logStructured({
        requestId: reqId,
        operation: validated.functionName,
        network: config.network,
        wallet: validated.walletAddress,
        durationMs: Date.now() - start,
        status: "rejected",
        failureCategory: "replay",
        detail: "nonce_replay_detected",
      });
      res.status(409).json({
        success: false,
        error: "Authorization nonce has already been used",
        errorCode: "NONCE_REPLAY",
      });
      return;
    }

    let chargedFee = 0n;
    try {
      const sponsorKp = sdk17.Keypair.fromSecret(config.facilitatorSecretKey);
      const account = await rpcServer.getAccount(sponsorKp.publicKey());
      const hostFunction = sdk17.xdr.HostFunction.fromXDR(
        parsed.data.func,
        "base64"
      );
      const auth = parsed.data.auth.map((entryB64) =>
        sdk17.xdr.SorobanAuthorizationEntry.fromXDR(entryB64, "base64")
      );

      const built = new sdk17.TransactionBuilder(account as never, {
        fee: sdk17.BASE_FEE,
        networkPassphrase: config.networkPassphrase,
      })
        .addOperation(
          sdk17.Operation.invokeHostFunction({
            func: hostFunction,
            auth,
          })
        )
        .setTimeout(60)
        .build();

      // Simulate & prepare BEFORE signing with sponsorKp
      const prepared = (await rpcServer.prepareTransaction(built)) as {
        fee: string | number;
        sign: (kp: unknown) => void;
        toXDR?: () => string;
        toEnvelope?: () => unknown;
      };
      const txFee = Number(prepared.fee);
      const feeCeiling = config.operationFeeCeilings[validated.feeCategory];
      const feeDiagnostics = extractPreparedFeeDiagnostics(prepared, feeCeiling);
      logStructured({
        requestId: reqId,
        operation: `${validated.functionName}_prepared`,
        operationCategory: validated.feeCategory,
        simulatedFeeStroops: txFee,
        feeCeilingStroops: feeCeiling,
        feeDiagnostics,
        network: config.network,
        wallet: validated.walletAddress,
        durationMs: Date.now() - start,
        status: txFee > feeCeiling ? "rejected" : "ok",
        failureCategory: txFee > feeCeiling ? "local_validation" : "success",
      });

      // Enforce server-derived operation-specific fee ceiling (frontend cannot elevate category).
      let opFeeCeiling: number;
      try {
        opFeeCeiling = assertFeeWithinPolicy(txFee, validated.feeCategory, config);
      } catch (feeErr) {
        idempotency.markFailed(
          validated.operationDigest,
          "SIMULATION_FAILED",
          validated.authNonceKey
        );
        const msg = (feeErr as Error).message;
        logStructured({
          requestId: reqId,
          operation: validated.functionName,
          operationCategory: validated.feeCategory,
          simulatedFeeStroops: txFee,
          feeCeilingStroops: feeCeiling,
          feeDiagnostics,
          network: config.network,
          wallet: validated.walletAddress,
          durationMs: Date.now() - start,
          status: "rejected",
          failureCategory: "local_validation",
          detail: msg,
        });
        res.status(400).json({
          success: false,
          error: msg,
          errorCode: "FEE_LIMIT_EXCEEDED",
        });
        return;
      }

      prepared.sign(sponsorKp);
      const sendResp = await rpcServer.sendTransaction(
        prepared as unknown as Transaction
      );
      if (sendResp.status === "ERROR") {
        idempotency.markFailed(
          validated.operationDigest,
          "SIMULATION_FAILED",
          validated.authNonceKey
        );
        res.status(502).json({
          success: false,
          error: "Relayer transaction submission failed",
          errorCode: "SIMULATION_FAILED",
        });
        return;
      }

      // Conservatively default to the declared prepared fee until finality is inspected.
      chargedFee = BigInt(txFee);
      const polled = await pollTransactionWithVerification(
        (h) => rpcServer.getTransaction(h),
        sendResp.hash,
        30,
        1000
      );

      const feeResolution = resolveFinalChargedFeeStroops(
        polled,
        BigInt(txFee)
      );
      chargedFee = feeResolution.chargedFeeStroops;

      if (polled.status !== "SUCCESS") {
        idempotency.markFailed(
          validated.operationDigest,
          "ONCHAIN_FAILED",
          validated.authNonceKey
        );
        logStructured({
          requestId: reqId,
          operation: validated.functionName,
          operationCategory: validated.feeCategory,
          simulatedFeeStroops: txFee,
          reservedFeeStroops: acq.reservedStroops.toString(),
          actualChargedFeeStroops: chargedFee.toString(),
          feeAccountingSource: feeResolution.source,
          feeCeilingStroops: opFeeCeiling,
          network: config.network,
          wallet: validated.walletAddress,
          txHash: sendResp.hash,
          durationMs: Date.now() - start,
          status: "error",
          failureCategory: "rpc",
          detail: `onchain_status=${polled.status}`,
        });
        res.status(502).json({
          success: false,
          error: `Relayer transaction failed: ${polled.status}`,
          errorCode: "ONCHAIN_FAILED",
        });
        return;
      }

      idempotency.markConfirmed(validated.operationDigest, sendResp.hash);
      logStructured({
        requestId: reqId,
        operation: validated.functionName,
        operationCategory: validated.feeCategory,
        simulatedFeeStroops: txFee,
        reservedFeeStroops: acq.reservedStroops.toString(),
        actualChargedFeeStroops: chargedFee.toString(),
        feeAccountingSource: feeResolution.source,
        feeCeilingStroops: opFeeCeiling,
        network: config.network,
        wallet: validated.walletAddress,
        txHash: sendResp.hash,
        durationMs: Date.now() - start,
        status: "ok",
        failureCategory: "success",
      });
      res.json({ success: true, hash: sendResp.hash });
    } catch (err) {
      const msg = (err as Error).message;
      const isSimErr =
        msg.toLowerCase().includes("simulation") ||
        msg.toLowerCase().includes("hosterror") ||
        msg.toLowerCase().includes("auth");
      idempotency.markFailed(
        validated.operationDigest,
        isSimErr ? "SIMULATION_FAILED" : "ONCHAIN_FAILED",
        validated.authNonceKey
      );
      logStructured({
        requestId: reqId,
        operation: validated.functionName,
        network: config.network,
        wallet: validated.walletAddress,
        durationMs: Date.now() - start,
        status: isSimErr ? "rejected" : "error",
        failureCategory: isSimErr ? "authorization" : "rpc",
        detail: msg,
      });
      res.status(isSimErr ? 403 : 502).json({
        success: false,
        error: isSimErr
          ? "Transaction failed on-chain authorization simulation"
          : "Relayer RPC error",
        errorCode: isSimErr ? "SIMULATION_FAILED" : "ONCHAIN_FAILED",
      });
    } finally {
      rateLimiter.release(chargedFee, acq.reservedStroops);
    }
  });

  const bindPort = options.port ?? config.port;
  const bindHost = process.env.HOST ?? "127.0.0.1";
  const server = await new Promise<http.Server>((resolve) => {
    const s = app.listen(bindPort, bindHost, () => resolve(s));
  });
  server.requestTimeout = 30_000;

  const addr = server.address();
  if (!addr || typeof addr === "string") {
    throw new Error("Failed to bind backend server");
  }
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  const facilitatorClient = new HTTPFacilitatorClient({
    url: `${baseUrl}/api/facilitator`,
  });
  const resourceServer = new x402ResourceServer(facilitatorClient).register(
    config.network,
    new ExactStellarServerScheme()
  );

  app.use(
    paymentMiddleware(
      {
        "GET /api/research/report": {
          accepts: [
            {
              scheme: "exact",
              price: "$0.02",
              network: config.network,
              payTo: config.payeePublicKey,
              maxTimeoutSeconds: 60,
            },
          ],
          description: "OrbitGrant Deterministic Stellar Research Report",
          mimeType: "application/json",
        },
      },
      resourceServer
    )
  );

  app.get("/api/research/report", (req, res) => {
    const rawQuery =
      typeof req.query.query === "string"
        ? req.query.query.trim().slice(0, 140)
        : "Stellar Soroban Protocol 27 Smart Account Audit";
    res.json({
      ok: true,
      dataSource: "LIVE",
      reportId: `ORBIT-RES-${Date.now().toString(36).toUpperCase()}`,
      query: rawQuery || "Stellar Soroban Protocol 27 Smart Account Audit",
      summary:
        "Deterministic on-chain telemetry report unlocked via x402 micro-settlement on Stellar Testnet.",
      findings: [
        "Protocol 27 smart accounts bind context_rule_ids into auth_digest to prevent rule-downgrade attacks.",
        "SpendingLimitPolicy enforces rolling ledger-window caps atomically inside __check_auth.",
        "Policy-aware x402 verification isolates SEP-41 transfer events from auxiliary policy events.",
      ],
      priceUsdc: "0.02",
      settledAt: new Date().toISOString(),
    });
  });

  return {
    app,
    server,
    url: baseUrl,
    rateLimiter,
    idempotency,
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      }),
  };
}
