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

import { readFileSync } from 'node:fs';
import { spawn, spawnSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(HERE, '..', '..');
const WEB_DIR = resolve(REPO_ROOT, 'apps', 'web');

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

const SAIGON_RPC_URL =
  process.env.SAIGON_RPC_URL ?? 'https://saigon-testnet.roninchain.com/rpc';

const env = {
  ...process.env,
  NEXT_PUBLIC_MOCK_MODE: 'false',
  NEXT_PUBLIC_CHAIN_ID: '202601',
  // Tells proxy.ts CSP to allow localhost connect-src for the wallet bridges
  // (ports 8911/8912 in saigon). NEVER set this in real production.
  // The proxy.ts hard guard requires BOTH flags when isProd=true.
  NEXT_PUBLIC_INTEGRATION_MODE: 'true',
  ALLOW_INTEGRATION_MODE: '1',
  NEXT_PUBLIC_RPC_URL: SAIGON_RPC_URL,
  NEXT_PUBLIC_USDC_ADDRESS: SAIGON_USDC,
  NEXT_PUBLIC_VAULT_ADDRESS: SAIGON_VAULT,
  // Worker (same Node process whether hardhat or saigon E2E) listens on
  // localhost:8080. LiveMatchmaking needs this for queue:join over WS.
  NEXT_PUBLIC_WS_URL: 'ws://localhost:8080',
};

const isWin = process.platform === 'win32';
const nextBin = resolve(
  REPO_ROOT,
  'node_modules',
  '.bin',
  isWin ? 'next.cmd' : 'next',
);

console.log('[start-frontend.saigon] NEXT_PUBLIC_CHAIN_ID:', env.NEXT_PUBLIC_CHAIN_ID);
console.log('[start-frontend.saigon] SAIGON_RPC_URL:', SAIGON_RPC_URL);
console.log('[start-frontend.saigon] NEXT_PUBLIC_USDC_ADDRESS:', env.NEXT_PUBLIC_USDC_ADDRESS);
console.log('[start-frontend.saigon] NEXT_PUBLIC_VAULT_ADDRESS:', env.NEXT_PUBLIC_VAULT_ADDRESS);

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
console.log(`[start-frontend.saigon] next build finished in ${Date.now() - buildStart}ms (status=${buildResult.status})`);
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
