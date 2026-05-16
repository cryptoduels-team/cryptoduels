#!/usr/bin/env node
/**
 * Frontend launcher for F2-P0 Saigon integration tests.
 *
 * Sets NEXT_PUBLIC_* env vars BEFORE spawning `next dev` so they take precedence
 * over any `.env.local` already in the workspace. Mirrors `start-frontend.mjs`
 * but targets Saigon (chain ID 202601, official RPC).
 *
 * @scope Phase A — minimum env to make the smoke spec pass. Phase B specs will
 *   need wallet bridge ports and additional NEXT_PUBLIC_* config; add here when
 *   Phase B lands so we don't ship dead vars early.
 */

import { spawn } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(HERE, '..', '..');
const WEB_DIR = resolve(REPO_ROOT, 'apps', 'web');

const SAIGON_RPC_URL =
  process.env.SAIGON_RPC_URL ?? 'https://saigon-testnet.roninchain.com/rpc';

const env = {
  ...process.env,
  NEXT_PUBLIC_MOCK_MODE: 'false',
  NEXT_PUBLIC_CHAIN_ID: '202601',
  NEXT_PUBLIC_RPC_URL: SAIGON_RPC_URL,
};

const isWin = process.platform === 'win32';
const nextBin = resolve(
  REPO_ROOT,
  'node_modules',
  '.bin',
  isWin ? 'next.cmd' : 'next',
);

console.log('[start-frontend.saigon] spawning', nextBin);
console.log('[start-frontend.saigon] NEXT_PUBLIC_CHAIN_ID:', env.NEXT_PUBLIC_CHAIN_ID);
console.log('[start-frontend.saigon] SAIGON_RPC_URL:', SAIGON_RPC_URL);

const child = spawn(nextBin, ['dev', '--turbopack'], {
  cwd: WEB_DIR,
  env,
  stdio: 'inherit',
  shell: isWin,
});

child.on('exit', (code) => process.exit(code ?? 0));
process.on('SIGTERM', () => child.kill('SIGTERM'));
process.on('SIGINT', () => child.kill('SIGINT'));
