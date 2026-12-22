import { execSync, spawn } from "node:child_process";
import path from "node:path";
import { chromium } from "playwright";

const ARTIFACT_DIR =
  "C:\\Users\\nirmi\\.gemini\\antigravity\\brain\\0f7bd6f2-da51-4819-9bd8-3bedbe2119b0";
const CHROME_PATH =
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const EDGE_PATH =
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";

async function waitForUrl(url, timeoutMs = 90_000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

function killTree(pid) {
  if (!pid) return;
  try {
    execSync(`taskkill /F /T /PID ${pid}`, { stdio: "ignore" });
  } catch {
    // ignore if already exited
  }
}

async function checkViewportOverflow(page, width, height) {
  await page.setViewportSize({ width, height });
  await page.waitForTimeout(150);
  return page.evaluate(
    () =>
      document.documentElement.scrollWidth >
      document.documentElement.clientWidth
  );
}

async function main() {
  const backendProc = spawn("npx.cmd", ["tsx", "src/index.ts"], {
    cwd: path.resolve("d:/ORBITGRANT/backend"),
    stdio: ["ignore", "pipe", "pipe"],
    shell: true,
  });
  backendProc.stdout.on("data", (d) => process.stdout.write(`[backend] ${d}`));
  backendProc.stderr.on("data", (d) => process.stderr.write(`[backend:err] ${d}`));

  const webProc = spawn("npm.cmd", ["run", "start"], {
    cwd: path.resolve("d:/ORBITGRANT/web"),
    stdio: ["ignore", "pipe", "pipe"],
    shell: true,
  });
  webProc.stdout.on("data", (d) => process.stdout.write(`[web] ${d}`));
  webProc.stderr.on("data", (d) => process.stderr.write(`[web:err] ${d}`));

  try {
    await waitForUrl("http://127.0.0.1:4000/api/health", 120_000);
    await waitForUrl("http://localhost:3000", 120_000);
    console.log("Backend and Web servers are live.");

    // 1. Verify Edge WebAuthn capability
    const edgeBrowser = await chromium.launch({
      executablePath: EDGE_PATH,
      headless: true,
    });
    const edgePage = await edgeBrowser.newPage({
      viewport: { width: 1280, height: 800 },
    });
    await edgePage.goto("http://localhost:3000", { waitUntil: "networkidle" });
    const edgeHasWebAuthn = await edgePage.evaluate(
      () => typeof window.PublicKeyCredential !== "undefined"
    );
    console.log("Edge WebAuthn PublicKeyCredential available:", edgeHasWebAuthn);
    await edgeBrowser.close();

    // 2. Verify System Dark Preference on first visit + manual override + reload persistence
    const browser = await chromium.launch({
      executablePath: CHROME_PATH,
      headless: true,
    });
    const sysDarkCtx = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      colorScheme: "dark",
    });
    const sysDarkPage = await sysDarkCtx.newPage();
    await sysDarkPage.goto("http://localhost:3000", { waitUntil: "networkidle" });
    const initialSysTheme = await sysDarkPage.evaluate(
      () => document.documentElement.dataset.theme
    );
    if (initialSysTheme !== "dark") {
      throw new Error(`Expected initial system dark theme, got ${initialSysTheme}`);
    }
    // Manual override to light & reload persistence
    await sysDarkPage.getByTestId("theme-toggle").click();
    const afterOverride = await sysDarkPage.evaluate(
      () => document.documentElement.dataset.theme
    );
    await sysDarkPage.reload({ waitUntil: "networkidle" });
    const afterReload = await sysDarkPage.evaluate(
      () => document.documentElement.dataset.theme
    );
    if (afterOverride !== "light" || afterReload !== "light") {
      throw new Error(`Theme persistence failed: ${afterOverride} / ${afterReload}`);
    }
    console.log("System preference + manual override + reload persistence verified.");
    await sysDarkCtx.close();

    // 3. Full E2E on Chrome (Light -> Connected -> Paid -> Dark Mode Switch -> Over-Limit -> Revoked)
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      colorScheme: "light",
    });
    const page = await context.newPage();

    const cdp = await context.newCDPSession(page);
    await cdp.send("WebAuthn.enable");
    await cdp.send("WebAuthn.addVirtualAuthenticator", {
      options: {
        protocol: "ctap2",
        transport: "internal",
        hasResidentKey: true,
        hasUserVerification: true,
        isUserVerified: true,
      },
    });

    await page.goto("http://localhost:3000", { waitUntil: "networkidle" });
    await page.waitForTimeout(400);

    // Keyboard & A11y check
    await page.keyboard.press("Tab");
    const activeTag = await page.evaluate(() => document.activeElement?.tagName);
    const a11yStats = await page.evaluate(() => {
      const buttons = [...document.querySelectorAll("button")];
      const unlabeledButtons = buttons.filter(
        (b) => !b.textContent?.trim() && !b.getAttribute("aria-label")
      );
      const inputs = [...document.querySelectorAll("input")];
      const unlabeledInputs = inputs.filter((i) => {
        const id = i.getAttribute("id");
        return !id || (!document.querySelector(`label[for="${id}"]`) && !i.getAttribute("aria-label"));
      });
      return {
        buttonCount: buttons.length,
        unlabeledButtons: unlabeledButtons.length,
        inputCount: inputs.length,
        unlabeledInputs: unlabeledInputs.length,
      };
    });
    console.log("A11y + Keyboard Tab:", JSON.stringify({ ...a11yStats, firstFocusTag: activeTag }));

    // Step 1: Create Passkey Wallet
    await page.getByRole("button", { name: /CREATE PASSKEY WALLET/i }).click();
    await page.waitForFunction(
      () => {
        const alertEl = document.querySelector('[data-testid="status-error"]');
        if (alertEl?.textContent) return true;
        const el = document.querySelector('[data-testid="wallet-address"]');
        return Boolean(el && el.textContent && el.textContent.startsWith("C"));
      },
      null,
      { timeout: 90_000 }
    );
    const errText = await page.locator('[data-testid="status-error"]').textContent().catch(() => null);
    if (errText) throw new Error(`Create Passkey Wallet failed: ${errText}`);
    const walletAddr = await page.getByTestId("wallet-address").textContent();
    console.log("Passkey Smart Account:", walletAddr);

    // Step 2: Fund +0.50 Testnet USDC
    await page.getByRole("button", { name: /\+0\.50 Testnet USDC/i }).click();
    await page.waitForFunction(
      () => {
        const el = document.querySelector('[data-testid="usdc-balance"]');
        return Boolean(el && el.textContent && el.textContent.includes("0.5000"));
      },
      null,
      { timeout: 90_000 }
    );
    console.log("Funded USDC:", await page.getByTestId("usdc-balance").textContent());

    // Step 3: Generate key & authorize 0.03 USDC grant
    await page.getByRole("button", { name: /Generate Key/i }).click();
    await page.getByRole("button", { name: /Authorize Agent Grant/i }).click();
    await page.waitForFunction(
      () => {
        const err = document.querySelector('[data-testid="status-error"]');
        if (err?.textContent) return true;
        return document.body.textContent?.includes("Rule #1 Enforced") ?? false;
      },
      null,
      { timeout: 90_000 }
    );
    const authErr = await page.locator('[data-testid="status-error"]').textContent().catch(() => null);
    if (authErr) throw new Error(`Authorize Agent Grant failed: ${authErr}`);
    console.log("Agent grant authorized (Rule #1 Enforced).");

    // Step 4: Paid research ($0.02 USDC) in Light Mode
    await page.getByRole("button", { name: /Run Research/i }).click();
    await page.waitForFunction(
      () => {
        const err = document.querySelector('[data-testid="status-error"]');
        if (err?.textContent) return true;
        return Boolean(document.querySelector('[data-testid="research-report"]'));
      },
      null,
      { timeout: 90_000 }
    );
    const payErr = await page.locator('[data-testid="status-error"]').textContent().catch(() => null);
    if (payErr) throw new Error(`Paid research failed: ${payErr}`);
    console.log("Paid research settled!");

    // Capture Light Desktop Screenshot
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(300);
    await page.screenshot({
      path: path.join(ARTIFACT_DIR, "light-desktop.png"),
      fullPage: true,
    });

    // Switch to Midnight Observatory Dark Mode while wallet & agent are connected!
    await page.getByTestId("theme-toggle").click();
    await page.waitForTimeout(350);
    const themeNow = await page.evaluate(
      () => document.documentElement.dataset.theme
    );
    const walletAfterToggle = await page.getByTestId("wallet-address").textContent();
    if (themeNow !== "dark" || walletAfterToggle !== walletAddr) {
      throw new Error("Theme switch affected wallet state or failed to set dark");
    }
    console.log("Switched to dark mode with connected wallet intact.");

    // Step 5: Over-limit second $0.02 USDC payment (must REJECT in dark mode)
    await page.getByRole("button", { name: /Run Research/i }).click();
    await page.waitForFunction(
      () => document.body.textContent?.includes("PAYMENT REJECTED") ?? false,
      null,
      { timeout: 90_000 }
    );
    console.log("Over-limit payment rejected in dark mode.");

    // Step 6: Revoke Agent
    await page.getByRole("button", { name: /Revoke Agent/i }).click();
    await page.waitForFunction(
      () => document.body.textContent?.includes("AGENT REVOKED") ?? false,
      null,
      { timeout: 90_000 }
    );
    console.log("Agent revoked; Owner Rule #0 intact.");

    // Capture Dark Desktop Screenshot
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(350);
    await page.screenshot({
      path: path.join(ARTIFACT_DIR, "dark-desktop.png"),
      fullPage: true,
    });

    // Mobile Dark Mode & Responsive Overflow checks
    const darkOverflows = {
      "430": await checkViewportOverflow(page, 430, 932),
      "390": await checkViewportOverflow(page, 390, 844),
      "375": await checkViewportOverflow(page, 375, 812),
    };
    console.log("Dark mobile overflows:", JSON.stringify(darkOverflows));

    await page.setViewportSize({ width: 390, height: 844 });
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(250);
    await page.screenshot({
      path: path.join(ARTIFACT_DIR, "dark-mobile.png"),
      fullPage: true,
    });

    // Switch back to Light Mode on Mobile and capture light-mobile.png
    await page.getByTestId("theme-toggle").click();
    await page.waitForTimeout(300);
    await page.screenshot({
      path: path.join(ARTIFACT_DIR, "light-mobile.png"),
      fullPage: true,
    });

    // Reduced motion check
    await page.emulateMedia({ reducedMotion: "reduce" });
    const reducedMotionMatch = await page.evaluate(
      () => window.matchMedia("(prefers-reduced-motion: reduce)").matches
    );
    console.log("Reduced motion emulated:", reducedMotionMatch);

    // Storage check: ONLY orbitgrant-theme allowed in localStorage, zero secrets
    const storageKeys = await page.evaluate(() => ({
      ls: Object.keys(localStorage),
      ss: Object.keys(sessionStorage),
      themeVal: localStorage.getItem("orbitgrant-theme"),
    }));
    console.log("Storage keys:", JSON.stringify(storageKeys));
    if (
      storageKeys.ls.some((k) => k !== "orbitgrant-theme") ||
      storageKeys.ss.length > 0
    ) {
      throw new Error(`Unexpected storage keys: ${JSON.stringify(storageKeys)}`);
    }

    await browser.close();
    console.log("ALL STAGE 1.8 DARK MODE & E2E CHECKS PASSED!");
  } finally {
    killTree(backendProc.pid);
    killTree(webProc.pid);
  }
}

main().catch((err) => {
  console.error("E2E FAILED:", err);
  process.exit(1);
});
