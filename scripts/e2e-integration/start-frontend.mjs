#!/usr/bin/env node

/**
 * Frontend launcher for F2-P0 integration tests.
 *
 * Sets NEXT_PUBLIC_* env vars BEFORE spawning `next dev` so they take
 * precedence over any `.env.local` already in the workspace. This avoids
 * adding a cross-env dev dependency just for the test pipeline.
 *
 * Reads `.env.integration` (written by globalSetup) and re-exports
 * `VAULT_ADDRESS` / `USDC_ADDRESS` under the `NEXT_PUBLIC_*` namespace so
 * Next.js bakes them into the client bundle. Without this remap the deposit
 * UI sees empty addresses, the wagmi `allowance` query stays permanently
 * disabled (`enabled: !!USDC_ADDRESS && ...`), and any approve click falls
 * into the "Configuración incompleta" error branch — blocking RED-3/4 UI
 * specs (engram-#1099 superseded → root cause was env propagation here).
 */

import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(HERE, '..', '..');
const WEB_DIR = resolve(REPO_ROOT, 'apps', 'web');
const ENV_INTEGRATION_PATH = resolve(REPO_ROOT, '.env.integration');
const PREPARE_STACK_PATH = resolve(HERE, 'prepare-stack.ts');

/** Parse a KEY=VALUE .env file into an object. */
function readEnvFile(path) {
  if (!existsSync(path)) return {};
  const out = {};
  for (const line of readFileSync(path, 'utf8').split('\n')) {
    const match = line.match(/^([A-Z_0-9]+)=(.+)$/);
    if (match) out[match[1]] = match[2];
  }
  return out;
}

// Playwright runs `webServer` BEFORE `globalSetup` (it waits for `webServer.url`
// to be reachable, THEN runs globalSetup). That means at this point the env
// file doesn't exist yet and globalSetup is blocked waiting for next dev.
// We solve the race by running the deploy ourselves BEFORE spawning next dev:
//   1. Spawn hardhat node (tracked in PID file for globalTeardown)
//   2. Deploy contracts via tsx → write .env.integration
//   3. Read addresses → spawn next dev with NEXT_PUBLIC_*
// globalSetup then sees the env file already present and SKIPS the deploy
// step, doing only worker/bridges/VRF spawn (which still need to run after
// webServer is ready).
console.log('[start-frontend] preparing stack (hardhat node + deploy)...');
const prepareResult = spawnSync(
  process.platform === 'win32' ? 'pnpm.cmd' : 'pnpm',
  ['exec', 'tsx', PREPARE_STACK_PATH],
  {
    cwd: REPO_ROOT,
    stdio: 'inherit',
    shell: process.platform === 'win32',
  },
);
if (prepareResult.status !== 0) {
  console.error('[start-frontend] FATAL: prepare-stack failed with status', prepareResult.status);
  process.exit(prepareResult.status ?? 1);
}

const integrationEnv = readEnvFile(ENV_INTEGRATION_PATH);
if (!integrationEnv.USDC_ADDRESS || !integrationEnv.VAULT_ADDRESS) {
  console.error('[start-frontend] FATAL: prepare-stack ran but env file is incomplete');
  process.exit(1);
}

const env = {
  ...process.env,
  NEXT_PUBLIC_MOCK_MODE: 'false',
  NEXT_PUBLIC_CHAIN_ID: '31337',
  // Tells proxy.ts CSP to allow localhost connect-src even though we run a
  // production build. NEVER set this in real production deployments.
  // The proxy.ts hard guard requires BOTH flags when isProd=true.
  NEXT_PUBLIC_INTEGRATION_MODE: 'true',
  ALLOW_INTEGRATION_MODE: '1',
  // `localhost` matches frontend CSP `connect-src http://localhost:*`.
  // Hardhat node spawned with `--hostname 0.0.0.0` so both IPv4 and
  // IPv6-resolved localhost work.
  NEXT_PUBLIC_RPC_URL: 'http://localhost:8545',
  // Worker listens on PORT (default 8080) sharing WS + HTTP on the same port.
  // The LiveMatchmaking flow needs this to connect for queue:join → match:found
  // (root cause analysis: WebSocketProvider falls back to '' when unset, so
  // `new WebSocket('')` fails and ws.state never reaches 'connected', leaving
  // the spec stuck waiting for "¡oponente encontrado!").
  NEXT_PUBLIC_WS_URL: 'ws://localhost:8080',
  // Remap deploy artifacts → NEXT_PUBLIC_* so Next bakes them into the
  // client. globalSetup writes the addresses without the prefix (worker
  // reads them too). Fallback to current process.env if globalSetup
  // already injected them in-memory.
  NEXT_PUBLIC_USDC_ADDRESS: integrationEnv.USDC_ADDRESS ?? process.env.USDC_ADDRESS ?? '',
  NEXT_PUBLIC_VAULT_ADDRESS: integrationEnv.VAULT_ADDRESS ?? process.env.VAULT_ADDRESS ?? '',
};

const isWin = process.platform === 'win32';
// Resolve `next` from the monorepo root .bin (pnpm hoists it there).
// Direct invocation preserves env across spawn — pnpm exec wrapping can
// drop NEXT_PUBLIC_* vars on Windows shell paths.
const nextBin = resolve(REPO_ROOT, 'node_modules', '.bin', isWin ? 'next.cmd' : 'next');

console.log('[start-frontend] NEXT_PUBLIC_CHAIN_ID:', env.NEXT_PUBLIC_CHAIN_ID);
console.log(
  '[start-frontend] NEXT_PUBLIC_USDC_ADDRESS:',
  env.NEXT_PUBLIC_USDC_ADDRESS || '(empty — globalSetup not run?)',
);
console.log(
  '[start-frontend] NEXT_PUBLIC_VAULT_ADDRESS:',
  env.NEXT_PUBLIC_VAULT_ADDRESS || '(empty — globalSetup not run?)',
);

// Build production bundle, then serve with `next start`. We use the production
// runtime (not `next dev`) because dev mode triggers a React.StrictMode
// double-invocation of useEffect that produces a wagmi v2 `connecting →
// connected → disconnected` cycle, blocking `connectWalletUI` in the
// integration browser (engram-#1102). Production builds don't double-invoke,
// so the wagmi connector settles cleanly.
//
// Cost: cold `next build` adds ~60-90s to webServer boot (warm ~17s when
// .next/ cache survives). The webServer timeout in playwright.integration.
// config.ts is widened to 300s to accommodate this.
console.log('[start-frontend] running `next build` (avoids dev StrictMode disconnect cycle)...');
const buildStart = Date.now();
const buildResult = spawnSync(nextBin, ['build'], {
  cwd: WEB_DIR,
  env,
  stdio: 'inherit',
  shell: isWin,
});
console.log(
  `[start-frontend] next build finished in ${Date.now() - buildStart}ms (status=${buildResult.status})`,
);
if (buildResult.status !== 0) {
  console.error('[start-frontend] FATAL: next build failed with status', buildResult.status);
  process.exit(buildResult.status ?? 1);
}
console.log('[start-frontend] build OK — spawning `next start`...');

const child = spawn(nextBin, ['start', '--port', '3000'], {
  cwd: WEB_DIR,
  env,
  stdio: 'inherit',
  shell: isWin,
});

child.on('exit', (code) => process.exit(code ?? 0));
process.on('SIGTERM', () => child.kill('SIGTERM'));
process.on('SIGINT', () => child.kill('SIGINT'));
