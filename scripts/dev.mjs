import { spawn } from "node:child_process";

const children = [];

function start(name, cwd, args) {
  const proc = spawn("npm", args, {
    cwd,
    stdio: "inherit",
    shell: process.platform === "win32",
  });
  proc.on("exit", (code) => {
    if (code && code !== 0) {
      console.error(`[orbitgrant] ${name} exited with code ${code}`);
      cleanup(code);
    }
  });
  children.push(proc);
}

function cleanup(exitCode = 0) {
  for (const child of children) {
    if (!child.killed) {
      child.kill("SIGTERM");
    }
  }
  process.exit(exitCode);
}

process.on("SIGINT", () => cleanup(0));
process.on("SIGTERM", () => cleanup(0));

console.log("[orbitgrant] Starting Backend (127.0.0.1:4000) and Web (localhost:3000)...");
start("backend", "backend", ["run", "dev"]);
start("web", "web", ["run", "dev", "--", "--hostname", "localhost", "--port", "3000"]);
