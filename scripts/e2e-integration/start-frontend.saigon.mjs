#!/usr/bin/env node

/**
 * Frontend launcher for F2-P0 Saigon integration tests.
 *
 * Sets NEXT_PUBLIC_* env vars BEFORE spawning `next dev` so they take precedence
 * over any `.env.local` already in the workspace. Mirrors `start-frontend.mjs`
 * but targets Saigon (chain ID 202601, official RPC).
 *
 * Saigon does NOT need a deploy step (the contracts are already live on the
 * testnet). NEXT_PUBLIC_USDC_ADDRESS / NEXT_PUBLIC_VAULT_ADDRESS come from
 * `@cryptoduels/shared/constants/addresses` — the canonical SSOT. We avoid
 * reading `.env.integration.saigon` here because Playwright launches
 * webServer BEFORE globalSetup.saigon writes that file, and any wait creates
 * a deadlock (the runner gates globalSetup behind webServer ready).
 */

import { spawn, spawnSync } from 'node:child_process';
import { readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(HERE, '..', '..');
const WEB_DIR = resolve(REPO_ROOT, 'apps', 'web');

// Port guard (plain Node — this file cannot import the TS spawn-helpers):
// reap an orphan `next` server still LISTENING on :3000 from an interrupted
// prior run. Playwright would otherwise abort with 'already used' (or worse,
// with reuseExistingServer we would test against a stale bundle whose env
// inlining no longer matches this run). Same rationale as ensurePortFree in
// lib/spawn-helpers.ts — that file is TypeScript and unreachable from here.
const FRONTEND_PORT = 3000;
(function reapFrontendPort() {
  const netstat = spawnSync('netstat', ['-ano'], { encoding: 'utf8', windowsHide: true });
  const out = netstat.stdout ?? '';
  const suffix = `:${FRONTEND_PORT}`;
  const pids = new Set();
  for (const line of out.split(/\r?\n/)) {
    const cols = line.trim().split(/\s+/);
    if (cols.length < 5) continue;
    const [, local, foreign, state, pidStr] = cols;
    if (!local.endsWith(suffix) || Number.isNaN(Number(pidStr))) continue;
    const listening = foreign === '0.0.0.0:0' || foreign === '[::]:0' || state === 'LISTENING';
    if (listening) pids.add(Number(pidStr));
  }
  for (const pid of pids) {
    // Identity check before the tree kill: only reap a process whose command
    // line matches the frontend server. An unrelated app the developer left
    // on :3000 must fail the run loudly, not be silently killed (R2).
    const identity = spawnSync('wmic', ['process', 'where', `ProcessId=${pid}`, 'get', 'CommandLine'], {
      encoding: 'utf8',
      windowsHide: true,
    });
    const cmdLine = (identity.stdout ?? '').toLowerCase();
    if (!cmdLine.includes('next')) {
      throw new Error(
        `[start-frontend.saigon] :${FRONTEND_PORT} is held by pid=${pid} which is not a next server ` +
          `(command line: ${cmdLine.slice(0, 120) || 'unavailable'}). Free the port or stop that process — ` +
          'the guard refuses to kill unknown processes.',
      );
    }
    // biome-ignore lint/suspicious/noConsole: setup trace
    console.log(`[start-frontend.saigon] reaping orphan pid=${pid} holding :${FRONTEND_PORT}`);
    const kill = spawnSync('taskkill', ['/F', '/T', '/PID', String(pid)], { windowsHide: true });
    if (kill.status !== 0) {
      throw new Error(`[start-frontend.saigon] taskkill failed for pid=${pid} (status ${kill.status}).`);
    }
  }
})();

/**
 * Read the canonical Saigon addresses from the shared package without
 * resorting to a runtime TS loader. The file is small and stable; a quick
 * regex over the source is cheaper than spawning tsx just to read constants.
 *
 * Falls back to `undefined` for fields not present so the validation guard
 * below fails loud rather than silently using empty strings.
 */
function readSaigonAddressesFromShared() {
  const sharedPath = resolve(REPO_ROOT, 'packages/shared/src/constants/addresses.ts');
  const source = readFileSync(sharedPath, 'utf8');
  // Capture the saigon block, then extract usdc + vault literal strings.
  const saigonBlock = source.match(/saigon:\s*Object\.freeze[^}]*?\{([\s\S]*?)\}\)/);
  if (!saigonBlock) {
    throw new Error(
      `[start-frontend.saigon] Could not locate saigon block in ${sharedPath}. ` +
        'Constants file shape changed — update the regex here.',
    );
  }
  const body = saigonBlock[1];
  const usdc = body.match(/usdc:\s*'(0x[a-fA-F0-9]{40})'/)?.[1];
  const vault = body.match(/vault:\s*'(0x[a-fA-F0-9]{40})'/)?.[1];
  return { usdc, vault };
}

const { usdc: SAIGON_USDC, vault: SAIGON_VAULT } = readSaigonAddressesFromShared();
if (!SAIGON_USDC || !SAIGON_VAULT) {
  console.error(
    '[start-frontend.saigon] FATAL: shared constants do not declare both saigon.usdc and saigon.vault. ' +
      `usdc=${SAIGON_USDC} vault=${SAIGON_VAULT}`,
  );
  process.exit(1);
}

const SAIGON_RPC_URL = process.env.SAIGON_RPC_URL ?? 'https://saigon-testnet.roninchain.com/rpc';

// @security The frontend RPC must satisfy the production CSP `connect-src`
// allowlist in `apps/web/src/proxy.ts`, which only includes the public Ronin
// node `https://saigon-testnet.roninchain.com`. If `SAIGON_RPC_URL` points
// elsewhere (e.g. the Sky Mavis API gateway with an operator apikey, used by
// the worker for higher rate limits), CSP blocks every wallet UI fetch and the
// approve/deposit flow hangs at "Confirmando aprobación…" — the bug surfaced
// during T28-live execution. Hardcoding the public RPC here decouples the
// frontend (must respect browser CSP) from the worker (may use any RPC).
const FRONTEND_RPC_URL = 'https://saigon-testnet.roninchain.com/rpc';

const env = {
  ...process.env,
  NEXT_PUBLIC_MOCK_MODE: 'false',
  NEXT_PUBLIC_CHAIN_ID: '202601',
  // Tells proxy.ts CSP to allow localhost connect-src for the wallet bridges
  // (ports 8911/8912 in saigon). NEVER set this in real production.
  // The proxy.ts hard guard requires BOTH flags when isProd=true.
  NEXT_PUBLIC_INTEGRATION_MODE: 'true',
  ALLOW_INTEGRATION_MODE: '1',
  NEXT_PUBLIC_RPC_URL: FRONTEND_RPC_URL,
  NEXT_PUBLIC_USDC_ADDRESS: SAIGON_USDC,
  NEXT_PUBLIC_VAULT_ADDRESS: SAIGON_VAULT,
  // Default: the worker the harness spawns on localhost:8080. Override with
  // E2E_WORKER_WS_URL to drive the UI against a deployed worker instead — same UI,
  // same chain, but the socket goes where production players' sockets go.
  NEXT_PUBLIC_WS_URL: process.env.E2E_WORKER_WS_URL ?? 'ws://localhost:8080',
  // Disables the PWA service worker in this harness: the turbopack production
  // build never emits public/sw.js (@serwist/next webpack plugin unavailable —
  // same root cause as the Vercel skip in next.config.mjs), and registering a
  // 404 script crashed the entire layout (Saigon e2e, 2026-11-23).
  NEXT_PUBLIC_E2E: 'true',
};

const isWin = process.platform === 'win32';
const nextBin = resolve(REPO_ROOT, 'node_modules', '.bin', isWin ? 'next.cmd' : 'next');

console.log('[start-frontend.saigon] NEXT_PUBLIC_CHAIN_ID:', env.NEXT_PUBLIC_CHAIN_ID);
console.log('[start-frontend.saigon] SAIGON_RPC_URL:', SAIGON_RPC_URL);
console.log('[start-frontend.saigon] NEXT_PUBLIC_USDC_ADDRESS:', env.NEXT_PUBLIC_USDC_ADDRESS);
console.log('[start-frontend.saigon] NEXT_PUBLIC_VAULT_ADDRESS:', env.NEXT_PUBLIC_VAULT_ADDRESS);

// Write `.env.production.local` BEFORE `next build` so Next.js inlines the
// NEXT_PUBLIC_* vars into client bundles. Passing them via `spawnSync({ env })`
// alone is not sufficient: Next.js' env-inlining inspects .env files (with
// .env.production.local as highest priority for prod builds) AND that file is
// part of the build cache key. Without it, Next.js leaves `process.env.X` as
// raw `process.env.X` reads in the browser bundle (where process.env is empty)
// → IS_INTEGRATION evaluates to false at runtime → tanto-widget's
// getDefaultConfig wins → wallet UI hits the SUNSET skymavis API gateway.
// File is gitignored via .env.*.local and removed on script exit.
const envProdLocal = resolve(WEB_DIR, '.env.production.local');
const envProdLocalContents =
  [
    `NEXT_PUBLIC_MOCK_MODE=${env.NEXT_PUBLIC_MOCK_MODE}`,
    `NEXT_PUBLIC_CHAIN_ID=${env.NEXT_PUBLIC_CHAIN_ID}`,
    `NEXT_PUBLIC_INTEGRATION_MODE=${env.NEXT_PUBLIC_INTEGRATION_MODE}`,
    `NEXT_PUBLIC_RPC_URL=${env.NEXT_PUBLIC_RPC_URL}`,
    `NEXT_PUBLIC_USDC_ADDRESS=${env.NEXT_PUBLIC_USDC_ADDRESS}`,
    `NEXT_PUBLIC_VAULT_ADDRESS=${env.NEXT_PUBLIC_VAULT_ADDRESS}`,
    `NEXT_PUBLIC_WS_URL=${env.NEXT_PUBLIC_WS_URL}`,
    `NEXT_PUBLIC_E2E=${env.NEXT_PUBLIC_E2E}`,
    `ALLOW_INTEGRATION_MODE=${env.ALLOW_INTEGRATION_MODE}`,
  ].join('\n') + '\n';
writeFileSync(envProdLocal, envProdLocalContents, 'utf8');
function cleanupEnvProdLocal() {
  try {
    unlinkSync(envProdLocal);
  } catch {
    // Already removed or never written — non-fatal.
  }
}
process.on('exit', cleanupEnvProdLocal);
process.on('SIGTERM', () => {
  cleanupEnvProdLocal();
  process.exit(0);
});
process.on('SIGINT', () => {
  cleanupEnvProdLocal();
  process.exit(0);
});
console.log('[start-frontend.saigon] wrote .env.production.local for build inlining');

// Production build mode for the same reason as start-frontend.mjs: avoid the
// React.StrictMode double-invocation that triggers the wagmi v2 disconnect
// cycle (engram-#1102). See start-frontend.mjs for the full rationale.
console.log('[start-frontend.saigon] running `next build`...');
const buildStart = Date.now();
const buildResult = spawnSync(nextBin, ['build'], {
  cwd: WEB_DIR,
  env,
  stdio: 'inherit',
  shell: isWin,
});
console.log(
  `[start-frontend.saigon] next build finished in ${Date.now() - buildStart}ms (status=${buildResult.status})`,
);
if (buildResult.status !== 0) {
  console.error('[start-frontend.saigon] FATAL: next build failed with status', buildResult.status);
  process.exit(buildResult.status ?? 1);
}
console.log('[start-frontend.saigon] build OK — spawning `next start`...');

const child = spawn(nextBin, ['start', '--port', '3000'], {
  cwd: WEB_DIR,
  env,
  stdio: 'inherit',
  shell: isWin,
});

child.on('exit', (code) => process.exit(code ?? 0));
process.on('SIGTERM', () => child.kill('SIGTERM'));
process.on('SIGINT', () => child.kill('SIGINT'));
