import type { NextConfig } from "next";

function resolveBackendConnectSources(): string[] {
  const raw = process.env.NEXT_PUBLIC_BACKEND_URL?.trim();
  const isProd = process.env.NODE_ENV === "production";
  const localDevOrigins = ["http://127.0.0.1:4000", "http://localhost:4000"];

  if (!raw) {
    return localDevOrigins;
  }

  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    throw new Error(
      `Invalid NEXT_PUBLIC_BACKEND_URL "${raw}": must be a valid http(s) URL.`
    );
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error(
      `Invalid NEXT_PUBLIC_BACKEND_URL "${raw}": protocol must be http: or https:.`
    );
  }

  if (parsed.hostname.includes("*")) {
    throw new Error(
      `Invalid NEXT_PUBLIC_BACKEND_URL "${raw}": wildcard hostnames are not permitted.`
    );
  }

  return isProd
    ? [parsed.origin]
    : Array.from(new Set([parsed.origin, ...localDevOrigins]));
}

const backendConnectSources = resolveBackendConnectSources();
const connectSrcDirective = [
  "'self'",
  ...backendConnectSources,
  "https://soroban-testnet.stellar.org",
  "https://horizon-testnet.stellar.org",
  "https://friendbot.stellar.org",
].join(" ");

const nextConfig: NextConfig = {
  reactStrictMode: true,
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          {
            key: "Referrer-Policy",
            value: "strict-origin-when-cross-origin",
          },
          {
            key: "Content-Security-Policy",
            value: `default-src 'self'; script-src 'self' 'unsafe-inline' 'unsafe-eval' 'wasm-unsafe-eval'; worker-src 'self' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src ${connectSrcDirective};`,
          },
        ],
      },
    ];
  },
  webpack: (config) => {
    config.resolve.fallback = {
      ...config.resolve.fallback,
      fs: false,
      net: false,
      tls: false,
    };
    return config;
  },
};

export default nextConfig;
