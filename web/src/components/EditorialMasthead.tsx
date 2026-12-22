"use client";

import { Moon, Sun } from "lucide-react";
import { useTheme } from "@/components/ThemeProvider";

interface EditorialMastheadProps {
  backendHealthy: boolean | null;
  busy: boolean;
  webAuthnSupported: boolean;
  connected: boolean;
  onCreateWallet: () => void;
  onConnectWallet: () => void;
}

export function EditorialMasthead({
  backendHealthy,
  busy,
  webAuthnSupported,
  connected,
  onCreateWallet,
  onConnectWallet,
}: EditorialMastheadProps) {
  const { theme, toggleTheme } = useTheme();
  const nextLabel =
    theme === "dark" ? "Switch to light mode" : "Switch to dark mode";

  return (
    <header
      style={{
        borderBottom: "2px solid var(--ink)",
        backgroundColor: "var(--paper)",
        color: "var(--ink)",
        paddingTop: 14,
        paddingBottom: 14,
        transition: "background-color 200ms ease, color 200ms ease, border-color 200ms ease",
      }}
    >
      <div
        className="container-editorial"
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 14,
          flexWrap: "wrap",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "baseline",
            gap: 16,
            flexWrap: "wrap",
          }}
        >
          <span
            className="font-display"
            style={{
              fontSize: 30,
              lineHeight: 1,
              textTransform: "uppercase",
              color: "var(--ink)",
            }}
          >
            ORBITGRANT
          </span>
          <span className="mono" style={{ fontSize: 11, color: "var(--ink-muted)" }}>
            STELLAR HACKS / FULL ORBIT
          </span>
          <span
            className="mono"
            style={{
              fontSize: 11,
              fontWeight: 600,
              color: "var(--tech-navy)",
              borderLeft: "1px solid var(--hairline-strong)",
              paddingLeft: 14,
            }}
          >
            ISSUE 026
          </span>
        </div>

        <div
          className="mono"
          style={{
            display: "flex",
            alignItems: "center",
            gap: 12,
            flexWrap: "wrap",
            fontSize: 11,
          }}
        >
          <span style={{ color: "var(--success-teal)", fontWeight: 600 }}>
            STELLAR TESTNET
          </span>
          <span style={{ color: "var(--ink-muted)" }}>
            BACKEND:{" "}
            <strong
              style={{
                color:
                  backendHealthy === true
                    ? "var(--success-teal)"
                    : backendHealthy === false
                      ? "var(--error-rust)"
                      : "var(--ink)",
              }}
            >
              {backendHealthy === null
                ? "CHECKING"
                : backendHealthy
                  ? "READY"
                  : "OFFLINE"}
            </strong>
          </span>

          <button
            type="button"
            className="theme-toggle-btn"
            onClick={toggleTheme}
            aria-label={nextLabel}
            aria-pressed={theme === "dark"}
            title={nextLabel}
            data-testid="theme-toggle"
          >
            {theme === "dark" ? <Sun size={16} /> : <Moon size={16} />}
          </button>

          {!connected && (
            <div style={{ display: "flex", gap: 8 }}>
              <button
                type="button"
                className="btn-editorial btn-editorial-primary"
                disabled={busy || !webAuthnSupported}
                onClick={onCreateWallet}
                style={{ minHeight: 36, padding: "6px 14px", fontSize: 12 }}
              >
                CREATE WALLET
              </button>
              <button
                type="button"
                className="btn-editorial btn-editorial-secondary"
                disabled={busy || !webAuthnSupported}
                onClick={onConnectWallet}
                style={{ minHeight: 36, padding: "6px 14px", fontSize: 12 }}
              >
                CONNECT WALLET
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
