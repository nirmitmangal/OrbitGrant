"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { MotionConfig } from "motion/react";
import { Keypair, rpc } from "@stellar/stellar-sdk";
import {
  decodePaymentResponseHeader,
  wrapFetchWithPayment,
  x402Client,
} from "@x402/fetch";
import { ExactStellarScheme } from "@x402/stellar/exact/client";
import {
  Ed25519Signer,
  LEDGERS_PER_HOUR,
  SmartAccountKit,
  createCallContractContext,
  createSpendingLimitParams,
} from "smart-account-kit";
import { AlertTriangle, RefreshCw } from "lucide-react";
import {
  WEB_TESTNET_CONFIG,
  usdcStringToStroops,
} from "@/lib/config";
import {
  createBrowserSmartAccountKit,
  fundSmartAccountWithTestnetUsdc,
  getOnChainUsdcBalance,
  isBrowserWebAuthnSupported,
} from "@/lib/stellar-client";
import { createSmartAccountX402Signer } from "@/lib/smart-account-x402-signer";
import { EditorialMasthead } from "@/components/EditorialMasthead";
import { HeroObservatory } from "@/components/HeroObservatory";
import { WalletConstellation } from "@/components/WalletConstellation";
import { DelegatedAuthoritySection } from "@/components/DelegatedAuthoritySection";
import { MissionDispatchSection } from "@/components/MissionDispatchSection";
import { FlightLogTimeline } from "@/components/FlightLogTimeline";
import type {
  DispatchStepIndex,
  FlightLogEntry,
  OrbitalEventPulse,
  ResearchReport,
} from "@/types/orbitgrant";

interface PendingAgentAuthorization {
  func: string;
  auth: string[];
}

interface RelayerPreflightResponse {
  success: true;
  preflight: true;
  submitted: false;
  canSubmit: boolean;
  feeStroops: number;
  feeCeilingStroops: number;
}

function formatXlmFromStroops(stroops: number): string {
  return `${(stroops / 10_000_000).toFixed(4)} XLM`;
}

function agentKpAddressPrefix(publicKey: string | null): string {
  return publicKey ? `${publicKey.slice(0, 6)}...` : "agent";
}
export default function OrbitGrantPage() {
  const kitRef = useRef<SmartAccountKit | null>(null);
  // Ephemeral in-memory agent keypair ONLY — never stored in localStorage/sessionStorage/backend
  const agentKeypairRef = useRef<Keypair | null>(null);

  const [webAuthnSupported, setWebAuthnSupported] = useState(true);
  const [backendHealthy, setBackendHealthy] = useState<boolean | null>(null);
  const [maxFeeStroops, setMaxFeeStroops] = useState<number>(5_000_000);

  const [walletAddress, setWalletAddress] = useState<string | null>(null);
  const [credentialId, setCredentialId] = useState<string | null>(null);
  const [usdcBalanceStroops, setUsdcBalanceStroops] = useState<bigint>(0n);
  const [currentLedger, setCurrentLedger] = useState<number | null>(null);

  const [agentPublicKey, setAgentPublicKey] = useState<string | null>(null);
  const [agentRuleId, setAgentRuleId] = useState<number | null>(null);
  const [wasRevoked, setWasRevoked] = useState<boolean>(false);
  const [ownerRulePresent, setOwnerRulePresent] = useState<boolean>(false);
  const [spendingLimitStroops, setSpendingLimitStroops] = useState<bigint>(0n);
  const [spentStroops, setSpentStroops] = useState<bigint>(0n);
  const [validUntilLedger, setValidUntilLedger] = useState<number | null>(null);
  const [pendingAgentAuthorization, setPendingAgentAuthorization] = useState<PendingAgentAuthorization | null>(null);
  const [preflightFeeStroops, setPreflightFeeStroops] = useState<number | null>(null);
  const [preflightCeilingStroops, setPreflightCeilingStroops] = useState<number | null>(null);
  const [preflightState, setPreflightState] = useState<"passed" | "blocked" | null>(null);

  const [allowanceInput, setAllowanceInput] = useState("0.03");
  const [expiryLedgersInput, setExpiryLedgersInput] = useState("500");
  const [researchQuery, setResearchQuery] = useState(
    "Stellar Protocol 27 Smart Account x402 Spending Limits"
  );

  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [dispatchError, setDispatchError] = useState<string | null>(null);
  const [dispatchStep, setDispatchStep] = useState<DispatchStepIndex>(0);
  const [orbitalPulse, setOrbitalPulse] = useState<OrbitalEventPulse>("idle");

  const [latestReport, setLatestReport] = useState<ResearchReport | null>(null);
  const [latestTxHash, setLatestTxHash] = useState<string | null>(null);
  const [flightLog, setFlightLog] = useState<FlightLogEntry[]>([]);

  const appendLog = useCallback((entry: Omit<FlightLogEntry, "id" | "timestamp">) => {
    setFlightLog((prev) => [
      {
        ...entry,
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        timestamp: new Date().toISOString(),
      },
      ...prev,
    ]);
  }, []);

  const triggerPulse = useCallback((pulse: OrbitalEventPulse) => {
    setOrbitalPulse(pulse);
    setTimeout(() => setOrbitalPulse("idle"), 2400);
  }, []);

  const refreshOnChainState = useCallback(async () => {
    const kit = kitRef.current;
    if (!kit || !kit.isConnected || !kit.contractId) return;

    const rpcServer = new rpc.Server(WEB_TESTNET_CONFIG.rpcUrl);
    const [bal, latest, rules] = await Promise.all([
      getOnChainUsdcBalance(kit.contractId),
      rpcServer.getLatestLedger(),
      kit.rules.list(),
    ]);

    setUsdcBalanceStroops(bal);
    setCurrentLedger(latest.sequence);
    setOwnerRulePresent(rules.some((r) => r.id === 0));

    const agentRules = rules.filter(
      (r) =>
        r.id !== 0 &&
        r.context_type.tag === "CallContract" &&
        r.context_type.values?.[0] === WEB_TESTNET_CONFIG.usdcContractId
    );
    const activeRule = agentRules[agentRules.length - 1] ?? null;

    if (!activeRule) {
      setAgentRuleId(null);
      setSpendingLimitStroops(0n);
      setSpentStroops(0n);
      setValidUntilLedger(null);
      return;
    }

    setAgentRuleId(activeRule.id);
    setWasRevoked(false);
    setValidUntilLedger(activeRule.valid_until ?? null);

    try {
      const policyClient = kit.policyClients.spendingLimit(
        WEB_TESTNET_CONFIG.spendingLimitPolicyAddress
      );
      const data = await policyClient.getSpendingLimitData(activeRule.id);
      setSpendingLimitStroops(BigInt(data.spending_limit));
      const totalSpent = data.spending_history.reduce(
        (acc, item) => acc + BigInt(item.amount),
        0n
      );
      setSpentStroops(totalSpent);
    } catch {
      setSpendingLimitStroops(0n);
      setSpentStroops(0n);
    }
  }, []);

  useEffect(() => {
    setWebAuthnSupported(isBrowserWebAuthnSupported());
    kitRef.current = createBrowserSmartAccountKit();

    fetch(`${WEB_TESTNET_CONFIG.backendUrl}/api/network`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error("Backend offline"))))
      .then((data) => {
        setBackendHealthy(true);
        if (typeof data.maxTransactionFeeStroops === "number") {
          setMaxFeeStroops(data.maxTransactionFeeStroops);
        }
      })
      .catch(() => setBackendHealthy(false));
  }, []);

  async function runAgentAuthorizationPreflight(
    payload: PendingAgentAuthorization
  ): Promise<RelayerPreflightResponse> {
    const response = await fetch(
      `${WEB_TESTNET_CONFIG.backendUrl}/api/testnet/relayer/preflight`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      }
    );
    const body = await response.json() as Partial<RelayerPreflightResponse> & {
      error?: string;
      errorCode?: string;
    };
    if (
      !response.ok || body.success !== true || body.preflight !== true ||
      body.submitted !== false || typeof body.canSubmit !== "boolean" ||
      typeof body.feeStroops !== "number" || typeof body.feeCeilingStroops !== "number"
    ) {
      throw new Error(body.error ?? body.errorCode ?? "Fee preflight failed.");
    }
    return body as RelayerPreflightResponse;
  }
  async function handleCreatePasskeyWallet() {
    setStatusError(null);
    if (!webAuthnSupported) {
      setStatusError("Browser WebAuthn is not supported in this environment.");
      return;
    }
    setBusyAction("Creating passkey smart account on Stellar Testnet...");
    try {
      const kit = kitRef.current ?? createBrowserSmartAccountKit();
      kitRef.current = kit;
      const res = await kit.createWallet("OrbitGrant Custody", "owner-passkey", {
        autoSubmit: true,
      });
      if (!res.submitResult?.success) {
        const msg =
          res.submitResult?.success === false
            ? res.submitResult.error.message
            : "Smart wallet deployment failed.";
        throw new Error(msg);
      }
      setWalletAddress(res.contractId);
      setCredentialId(res.credentialId);
      appendLog({
        dataSource: "LIVE",
        category: "WALLET CREATED",
        summary: `Created passkey smart account ${res.contractId.slice(0, 8)}...`,
        txHash: res.submitResult.hash,
        network: WEB_TESTNET_CONFIG.network,
      });
      await refreshOnChainState();
    } catch (err) {
      setStatusError((err as Error).message);
    } finally {
      setBusyAction(null);
    }
  }

  async function handleConnectPasskeyWallet() {
    setStatusError(null);
    if (!webAuthnSupported) {
      setStatusError("Browser WebAuthn is not supported in this environment.");
      return;
    }
    setBusyAction("Authenticating existing passkey...");
    try {
      const kit = kitRef.current ?? createBrowserSmartAccountKit();
      kitRef.current = kit;
      const res = await kit.connectWallet({ prompt: true });
      if (!res) {
        throw new Error("Passkey authentication cancelled or no wallet found.");
      }
      setWalletAddress(res.contractId);
      setCredentialId(res.credentialId);
      appendLog({
        dataSource: "LIVE",
        category: "WALLET CREATED",
        summary: `Connected passkey smart account ${res.contractId.slice(0, 8)}...`,
        network: WEB_TESTNET_CONFIG.network,
      });
      await refreshOnChainState();
    } catch (err) {
      setStatusError((err as Error).message);
    } finally {
      setBusyAction(null);
    }
  }

  async function handleFundTestnetUsdc() {
    if (!walletAddress) return;
    setStatusError(null);
    setBusyAction("Funding smart account with 0.50 Testnet USDC...");
    try {
      const txHash = await fundSmartAccountWithTestnetUsdc(walletAddress, "0.5000000");
      appendLog({
        dataSource: "LIVE",
        category: "WALLET FUNDED",
        summary: "Funded smart account with 0.50 Testnet USDC",
        txHash,
        recipient: walletAddress,
        amountUsdc: "0.50",
        network: WEB_TESTNET_CONFIG.network,
      });
      await refreshOnChainState();
    } catch (err) {
      setStatusError((err as Error).message);
    } finally {
      setBusyAction(null);
    }
  }

  function handleGenerateAgentKey() {
    setPendingAgentAuthorization(null);
    setPreflightFeeStroops(null);
    setPreflightCeilingStroops(null);
    setPreflightState(null);
    const kp = Keypair.random();
    agentKeypairRef.current = kp;
    setAgentPublicKey(kp.publicKey());
    setStatusError(null);
  }

  async function handleRegisterAgentGrant() {
    const kit = kitRef.current;
    const agentKp = agentKeypairRef.current;
    if (!kit || !walletAddress || !agentKp) {
      setStatusError("Connect wallet and generate an ephemeral agent key first.");
      return;
    }
    setStatusError(null);
    setPendingAgentAuthorization(null);
    setPreflightFeeStroops(null);
    setPreflightCeilingStroops(null);
    setPreflightState(null);
    setBusyAction("Signing the grant and checking its fee (nothing will be submitted yet)...");
    try {
      const limitStroops = usdcStringToStroops(allowanceInput);
      const expiryOffset = Math.max(20, Math.min(17280, Number(expiryLedgersInput) || 500));
      const rpcServer = new rpc.Server(WEB_TESTNET_CONFIG.rpcUrl);
      const latest = await rpcServer.getLatestLedger();
      const validUntil = latest.sequence + expiryOffset;
      const agentSigner = Ed25519Signer.fromSecret(agentKp.secret(), WEB_TESTNET_CONFIG.ed25519VerifierAddress);
      const spendingParams = kit.convertPolicyParams(
        "spending_limit", createSpendingLimitParams(limitStroops, LEDGERS_PER_HOUR)
      );
      const addTx = await kit.rules.add(
        createCallContractContext(WEB_TESTNET_CONFIG.usdcContractId),
        "Agent USDC Cap",
        [agentSigner.signer],
        new Map([[WEB_TESTNET_CONFIG.spendingLimitPolicyAddress, spendingParams]]),
        validUntil
      );

      // SmartAccountKit signAdmin() signs auth entries with the passkey but does not submit.
      const signedTx = await kit.signAdmin(addTx);
      const operation = signedTx.built?.operations?.[0];
      if (!operation || operation.type !== "invokeHostFunction") {
        throw new Error("Signed grant did not contain an invokeHostFunction operation.");
      }
      const payload: PendingAgentAuthorization = {
        func: operation.func.toXdr("base64"),
        auth: (operation.auth ?? []).map((entry) => entry.toXdr("base64")),
      };
      if (payload.auth.length === 0) throw new Error("Signed grant has no authorization entries.");

      const preflight = await runAgentAuthorizationPreflight(payload);
      setPreflightFeeStroops(preflight.feeStroops);
      setPreflightCeilingStroops(preflight.feeCeilingStroops);
      if (!preflight.canSubmit) {
        setPreflightState("blocked");
        throw new Error(
          `Preflight blocked: estimated fee ${formatXlmFromStroops(preflight.feeStroops)} exceeds the policy ceiling ${formatXlmFromStroops(preflight.feeCeilingStroops)}. Nothing was submitted.`
        );
      }
      setPendingAgentAuthorization(payload);
      setPreflightState("passed");
      setStatusError(null);
    } catch (err) {
      setStatusError((err as Error).message);
    } finally {
      setBusyAction(null);
    }
  }

  async function handleConfirmAgentGrant() {
    const kit = kitRef.current;
    const pending = pendingAgentAuthorization;
    if (!kit?.relayer || !pending) {
      setStatusError("No preflight-approved grant is waiting for confirmation.");
      return;
    }
    setStatusError(null);
    setBusyAction("Rechecking the fee and submitting the approved grant...");
    let blockedByFreshPreflight = false;
    try {
      // The quote can change after the first simulation. Recheck immediately before send.
      const latestPreflight = await runAgentAuthorizationPreflight(pending);
      setPreflightFeeStroops(latestPreflight.feeStroops);
      setPreflightCeilingStroops(latestPreflight.feeCeilingStroops);
      if (!latestPreflight.canSubmit) {
        blockedByFreshPreflight = true;
        setPreflightState("blocked");
        setPendingAgentAuthorization(null);
        throw new Error(
          `Submission stopped: refreshed estimate ${formatXlmFromStroops(latestPreflight.feeStroops)} exceeds ceiling ${formatXlmFromStroops(latestPreflight.feeCeilingStroops)}. Nothing was submitted.`
        );
      }

      // Actual submit route repeats validation, fresh simulation and the 900M policy check.
      const result = await kit.relayer.send(pending.func, pending.auth);
      if (!result.success || !result.hash) {
        throw new Error(result.error ?? result.errorCode ?? "Relayer submission failed.");
      }

      setPendingAgentAuthorization(null);
      setPreflightState(null);
      await refreshOnChainState();
      appendLog({
        dataSource: "LIVE",
        category: "AGENT AUTHORIZED",
        summary: `Registered agent ${agentKpAddressPrefix(agentPublicKey)} with ${allowanceInput} USDC cap`,
        txHash: result.hash,
        amountUsdc: allowanceInput,
        network: WEB_TESTNET_CONFIG.network,
      });
    } catch (err) {
      setPendingAgentAuthorization(null);
      if (!blockedByFreshPreflight) setPreflightState(null);
      setStatusError((err as Error).message);
    } finally {
      setBusyAction(null);
    }
  }

  function handleCancelAgentPreflight() {
    setPendingAgentAuthorization(null);
    setPreflightFeeStroops(null);
    setPreflightCeilingStroops(null);
    setPreflightState(null);
  }
  async function handleRevokeAgentGrant() {
    setPendingAgentAuthorization(null);
    setPreflightState(null);
    const kit = kitRef.current;
    if (!kit || agentRuleId === null) return;
    setStatusError(null);
    setBusyAction("Verifying owner recovery rule and revoking agent...");
    try {
      const rules = await kit.rules.list();
      const hasOwnerRule = rules.some((r) => r.id === 0 && r.signers.length > 0);
      if (!hasOwnerRule) {
        throw new Error(
          "Recovery safety check failed: Owner management rule #0 is missing. Aborting removal to prevent account lockout."
        );
      }

      const removeTx = await kit.rules.remove(agentRuleId);
      const submitRes = await kit.signAndSubmitAdmin(removeTx);
      if (!submitRes.success) {
        throw new Error(submitRes.error.message);
      }

      const removedId = agentRuleId;
      setWasRevoked(true);
      triggerPulse("agent_revoked");
      await refreshOnChainState();
      appendLog({
        dataSource: "LIVE",
        category: "AGENT REVOKED",
        summary: `Revoked agent ContextRule #${removedId} (Owner Rule #0 intact)`,
        txHash: submitRes.hash,
        network: WEB_TESTNET_CONFIG.network,
      });
    } catch (err) {
      setStatusError((err as Error).message);
    } finally {
      setBusyAction(null);
    }
  }

  async function handleRunPaidResearch() {
    const agentKp = agentKeypairRef.current;
    if (!walletAddress || !agentKp || agentRuleId === null) {
      setStatusError(
        "Requires connected smart account, in-memory agent key, and active on-chain grant."
      );
      return;
    }
    setStatusError(null);
    setDispatchError(null);
    setDispatchStep(2);
    setBusyAction("Executing x402 paid research request ($0.02 USDC)...");

    try {
      const agentSigner = Ed25519Signer.fromSecret(
        agentKp.secret(),
        WEB_TESTNET_CONFIG.ed25519VerifierAddress
      );
      const x402Signer = createSmartAccountX402Signer({
        smartAccountAddress: walletAddress,
        agentEd25519Signer: agentSigner,
        contextRuleIds: [agentRuleId],
      });

      setDispatchStep(3);
      const client = new x402Client().register(
        WEB_TESTNET_CONFIG.network,
        new ExactStellarScheme(x402Signer)
      );
      const fetchWithPay = wrapFetchWithPayment(fetch, client);
      const url = `${WEB_TESTNET_CONFIG.backendUrl}/api/research/report?query=${encodeURIComponent(
        researchQuery
      )}`;

      setDispatchStep(4);
      const res = await fetchWithPay(url);

      if (!res.ok) {
        const errBody = await res.text();
        throw new Error(`HTTP ${res.status}: ${errBody}`);
      }

      const report = (await res.json()) as ResearchReport;
      setLatestReport(report);
      setDispatchStep(5);

      const header =
        res.headers.get("payment-response") ??
        res.headers.get("x-payment-response");
      const settlement = header ? decodePaymentResponseHeader(header) : null;
      setLatestTxHash(settlement?.transaction ?? null);

      triggerPulse("payment_settled");
      await refreshOnChainState();
      appendLog({
        dataSource: "LIVE",
        category: "PAYMENT SETTLED",
        summary: `Settled x402 research purchase (${report.reportId})`,
        txHash: settlement?.transaction,
        recipient: "Backend Payee (x402)",
        amountUsdc: report.priceUsdc,
        networkFeeStroops: `Sponsored (<= ${maxFeeStroops} cap)`,
        network: settlement?.network ?? WEB_TESTNET_CONFIG.network,
      });
    } catch (err) {
      const reason = (err as Error).message;
      setStatusError(reason);
      setDispatchError(reason);
      triggerPulse("payment_rejected");
      appendLog({
        dataSource: "LIVE",
        category: "PAYMENT REJECTED",
        summary: "Agent x402 payment rejected at authority boundary",
        amountUsdc: "0.02",
        network: WEB_TESTNET_CONFIG.network,
        failureReason: reason,
      });
    } finally {
      setBusyAction(null);
    }
  }

  return (
    <MotionConfig reducedMotion="user">
      <EditorialMasthead
        backendHealthy={backendHealthy}
        busy={busyAction !== null}
        webAuthnSupported={webAuthnSupported}
        connected={Boolean(walletAddress)}
        onCreateWallet={handleCreatePasskeyWallet}
        onConnectWallet={handleConnectPasskeyWallet}
      />

      {(busyAction || statusError) && (
        <div className="container-editorial" style={{ paddingTop: 14 }}>
          {busyAction && (
            <div
              role="status"
              style={{
                padding: "10px 14px",
                border: "1px solid var(--ink)",
                backgroundColor: "var(--signal-yellow)",
                color: "var(--ink)",
                display: "flex",
                alignItems: "center",
                gap: 10,
                fontSize: 13,
                fontWeight: 500,
              }}
            >
              <RefreshCw size={15} />
              <span>{busyAction}</span>
            </div>
          )}
          {statusError && (
            <div
              role="alert"
              data-testid="status-error"
              style={{
                marginTop: busyAction ? 8 : 0,
                padding: "10px 14px",
                border: "1px solid var(--error-rust)",
                backgroundColor: "var(--error-soft)",
                color: "var(--error-rust)",
                display: "flex",
                alignItems: "flex-start",
                gap: 10,
                fontSize: 13,
              }}
            >
              <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
              <span>{statusError}</span>
            </div>
          )}
        </div>
      )}

      <main>
        <HeroObservatory
          connected={Boolean(walletAddress)}
          agentActive={agentRuleId !== null}
          revoked={wasRevoked && agentRuleId === null}
          spendingLimitStroops={spendingLimitStroops}
          spentStroops={spentStroops}
          pulse={orbitalPulse}
          busy={busyAction !== null}
          webAuthnSupported={webAuthnSupported}
          onCreateWallet={handleCreatePasskeyWallet}
          onConnectWallet={handleConnectPasskeyWallet}
        />

        <WalletConstellation
          walletAddress={walletAddress}
          usdcBalanceStroops={usdcBalanceStroops}
          credentialId={credentialId}
          ownerRulePresent={ownerRulePresent}
          network={WEB_TESTNET_CONFIG.network}
          busy={busyAction !== null}
          onFundUsdc={handleFundTestnetUsdc}
          onRefresh={refreshOnChainState}
        />

        <DelegatedAuthoritySection
          walletAddress={walletAddress}
          agentPublicKey={agentPublicKey}
          agentRuleId={agentRuleId}
          spendingLimitStroops={spendingLimitStroops}
          spentStroops={spentStroops}
          validUntilLedger={validUntilLedger}
          currentLedger={currentLedger}
          allowanceInput={allowanceInput}
          expiryLedgersInput={expiryLedgersInput}
          busy={busyAction !== null}
          onAllowanceChange={(value) => {
            setAllowanceInput(value);
            setPendingAgentAuthorization(null);
            setPreflightState(null);
          }}
          onExpiryChange={(value) => {
            setExpiryLedgersInput(value);
            setPendingAgentAuthorization(null);
            setPreflightState(null);
          }}
          onGenerateAgentKey={handleGenerateAgentKey}
          onAuthorizeAgent={handleRegisterAgentGrant}
          onConfirmAgent={handleConfirmAgentGrant}
          onCancelPreflight={handleCancelAgentPreflight}
          preflightState={preflightState}
          preflightFeeStroops={preflightFeeStroops}
          preflightCeilingStroops={preflightCeilingStroops}
          onRevokeAgent={handleRevokeAgentGrant}
        />

        <MissionDispatchSection
          researchQuery={researchQuery}
          onQueryChange={setResearchQuery}
          dispatchStep={dispatchStep}
          latestReport={latestReport}
          latestTxHash={latestTxHash}
          dispatchError={dispatchError}
          canDispatch={
            Boolean(walletAddress) &&
            Boolean(agentPublicKey) &&
            agentRuleId !== null &&
            backendHealthy !== false
          }
          busy={busyAction !== null}
          onRunDispatch={handleRunPaidResearch}
        />

        <FlightLogTimeline
          entries={flightLog}
          maxFeeStroops={maxFeeStroops}
        />
      </main>
    </MotionConfig>
  );
}
