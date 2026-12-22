import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const appRequire = createRequire(import.meta.url);
const x402StellarEntry = appRequire.resolve("@x402/stellar");
const requireFromX402Stellar = createRequire(x402StellarEntry);

const sdkEntryPath = requireFromX402Stellar.resolve("@stellar/stellar-sdk");

function readPackageMeta(startPath: string): { name: string; version: string } {
  let dir = path.dirname(startPath);
  while (true) {
    const candidate = path.join(dir, "package.json");
    if (fs.existsSync(candidate)) {
      const parsed = JSON.parse(fs.readFileSync(candidate, "utf8")) as {
        name?: string;
        version?: string;
      };
      if (parsed.name === "@stellar/stellar-sdk" && parsed.version) {
        return { name: parsed.name, version: parsed.version };
      }
    }
    const parent = path.dirname(dir);
    if (parent === dir) {
      throw new Error(`Could not locate @stellar/stellar-sdk package.json from ${startPath}`);
    }
    dir = parent;
  }
}

export const sdk17Pkg = readPackageMeta(sdkEntryPath);

if (!sdk17Pkg.version.startsWith("17.")) {
  throw new Error(
    `Expected nested @stellar/stellar-sdk v17.x from @x402/stellar, but resolved ${sdk17Pkg.name}@${sdk17Pkg.version}`
  );
}

export const sdk17 = requireFromX402Stellar(
  "@stellar/stellar-sdk"
) as typeof import("@stellar/stellar-sdk");
