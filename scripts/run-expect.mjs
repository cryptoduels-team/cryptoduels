// Local Expect (expect-cli) runner — zero CI minutes, zero cloud.
// Starts the web dev server (unless already up), runs an adversarial Expect
// pass with OpenCode, and always stops the server it started.
//
// Usage:
//   pnpm expect -m "<adversarial instruction>" [extra expect-cli tui flags]
//   pnpm expect -- --help          # passthrough to `expect-cli tui --help`
//
// Env: EXPECT_PORT (default 3000), EXPECT_INSTRUCTION (alternative to -m).
import { spawn } from "node:child_process";
import { createConnection } from "node:net";

const PORT = Number(process.env.EXPECT_PORT ?? 3000);
const BASE_URL = `http://localhost:${PORT}`;
const isWin = process.platform === "win32";
const READY_TIMEOUT_MS = 120_000;

const passthrough = process.argv.slice(2).filter((a) => a !== "--");
const userArgs = [...passthrough];
if (process.env.EXPECT_INSTRUCTION && !userArgs.includes("-m")) {
  userArgs.push("-m", process.env.EXPECT_INSTRUCTION);
}
if (!userArgs.includes("-a")) userArgs.push("-a", "opencode");
if (!userArgs.includes("-u")) userArgs.push("-u", BASE_URL);
if (!userArgs.includes("--browser-mode")) userArgs.push("--browser-mode", "headless");

const status = (msg) => process.stdout.write(`[run-expect] ${msg}\n`);

function isUp(port) {
  return new Promise((resolve) => {
    const s = createConnection(port, "127.0.0.1");
    const done = (up) => { s.destroy(); resolve(up); };
    s.setTimeout(2000, () => done(false));
    s.once("connect", () => done(true));
    s.once("error", () => done(false));
  });
}

async function waitReady(deadline) {
  while (Date.now() < deadline) {
    if (await isUp(PORT)) return true;
    await new Promise((r) => setTimeout(r, 500));
  }
  return false;
}

function winQuote(arg) {
  return /^[\w\-=./:@%+]+$/.test(arg) ? arg : `"${arg.replace(/"/g, '\\"')}"`;
}

function run(cmd, args, { inherit = true } = {}) {
  // Local developer tool: argv comes from the operator's own shell (same trust
  // boundary), winQuote() double-quotes every metacharacter, and shell:true is
  // required on win32 because Node 22 refuses to spawn .cmd shims (EINVAL).
  const stdio = inherit ? "inherit" : "ignore";
  if (isWin) {
    // nosemgrep:javascript.lang.security.detect-child-process.detect-child-process — justified above
    const line = [cmd, ...args.map(winQuote)].join(" ");
    return spawn(line, { shell: true, stdio });
  }
  // POSIX: pass argv as an array (no shell, no quoting); detached gives the
  // child its own process group so killTree targets the child, never us.
  return spawn(cmd, args, { stdio, detached: true });
}

function killTree(child) {
  if (!child || child.exitCode !== null) return;
  if (isWin) {
    spawn("taskkill", ["/pid", String(child.pid), "/T", "/F"], { shell: false });
  } else {
    try { process.kill(-child.pid, "SIGTERM"); } catch { child.kill("SIGTERM"); }
  }
}

if (userArgs.includes("--help") || userArgs.includes("-h")) {
  const child = run("expect-cli", ["tui", ...userArgs]);
  process.exit(await new Promise((resolve) => child.once("close", resolve)));
}

let devServer = null;
let ownsServer = false;
let exitCode = 1;

try {
  if (await isUp(PORT)) {
    status(`port ${PORT} already up — reusing existing server`);
  } else {
    status("starting dev server: pnpm --filter web dev");
    devServer = run("pnpm", ["--filter", "web", "dev"], { inherit: false });
    ownsServer = true;
    const ready = await waitReady(Date.now() + READY_TIMEOUT_MS);
    if (!ready) throw new Error(`dev server not ready on ${BASE_URL} after ${READY_TIMEOUT_MS / 1000}s`);
    status(`dev server ready on ${BASE_URL}`);
  }

  status("running expect-cli (OpenCode adversarial)…");
  const expect = run("expect-cli", ["tui", ...userArgs]);
  for (const sig of ["SIGINT", "SIGTERM"]) {
    process.on(sig, () => { killTree(expect); killTree(devServer); process.exit(130); });
  }
  exitCode = await new Promise((resolve) => expect.once("close", resolve));
} finally {
  if (ownsServer) {
    status("stopping dev server");
    killTree(devServer);
  }
}

status(`done (exit ${exitCode})`);
process.exit(exitCode);
