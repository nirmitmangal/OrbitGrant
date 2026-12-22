import http from "node:http";
import express from "express";
import {
  HTTPFacilitatorClient,
  x402ResourceServer,
} from "@x402/core/server";
import { paymentMiddleware } from "@x402/express";
import { ExactStellarScheme } from "@x402/stellar/exact/server";
import { TESTNET_CONFIG } from "./config.js";

export interface X402TestServerHandle {
  url: string;
  server: http.Server;
  close: () => Promise<void>;
}

export async function startX402TestServer(options: {
  payTo: string;
  price?: string;
  facilitatorUrl?: string;
  network?: `${string}:${string}`;
}): Promise<X402TestServerHandle> {
  const app = express();
  const facilitatorClient = new HTTPFacilitatorClient({
    url: options.facilitatorUrl ?? TESTNET_CONFIG.facilitatorUrl,
  });

  const resourceServer = new x402ResourceServer(facilitatorClient).register(
    options.network ?? TESTNET_CONFIG.caip2Network,
    new ExactStellarScheme()
  );

  const price = options.price ?? "$0.02";

  app.use(
    paymentMiddleware(
      {
        "GET /api/premium-grant-data": {
          accepts: [
            {
              scheme: "exact",
              price,
              network: options.network ?? TESTNET_CONFIG.caip2Network,
              payTo: options.payTo,
              maxTimeoutSeconds: 60,
            },
          ],
          description: "OrbitGrant Stage 0 x402 paid resource",
          mimeType: "application/json",
        },
      },
      resourceServer
    )
  );

  app.get("/api/premium-grant-data", (_req, res) => {
    res.json({
      ok: true,
      grantId: "ORBIT-STAGE0-001",
      message: "Paid via Stellar Smart Account + x402!",
      timestamp: new Date().toISOString(),
    });
  });

  const server = await new Promise<http.Server>((resolve) => {
    const s = app.listen(0, "127.0.0.1", () => resolve(s));
  });

  const addr = server.address();
  if (!addr || typeof addr === "string") {
    throw new Error("Failed to bind Express x402 test server");
  }

  return {
    url: `http://127.0.0.1:${addr.port}`,
    server,
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      }),
  };
}
