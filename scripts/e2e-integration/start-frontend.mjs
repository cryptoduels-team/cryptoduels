#!/usr/bin/env node
/**
 * Frontend launcher for F2-P0 integration tests.
 *
 * Sets NEXT_PUBLIC_* env vars BEFORE spawning `next dev` so they take
 * precedence over any `.env.local` already in the workspace. This avoids
 * adding a cross-env dev dependency just for the test pipeline.
 */

import { spawn } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(HERE, '..', '..');
const WEB_DIR = resolve(REPO_ROOT, 'apps', 'web');

const env = {
  ...process.env,
  NEXT_PUBLIC_MOCK_MODE: 'false',
  NEXT_PUBLIC_CHAIN_ID: '31337',
  // `localhost` matches frontend CSP `connect-src http://localhost:*`.
  // Hardhat node spawned with `--hostname 0.0.0.0` so both IPv4 and
  // IPv6-resolved localhost work.
  NEXT_PUBLIC_RPC_URL: 'http://localhost:8545',
};

const isWin = process.platform === 'win32';
// Resolve `next` from the monorepo root .bin (pnpm hoists it there).
// Direct invocation preserves env across spawn — pnpm exec wrapping can
// drop NEXT_PUBLIC_* vars on Windows shell paths.
const nextBin = resolve(
  REPO_ROOT,
  'node_modules',
  '.bin',
  isWin ? 'next.cmd' : 'next',
);

console.log('[start-frontend] spawning', nextBin);
console.log('[start-frontend] NEXT_PUBLIC_CHAIN_ID:', env.NEXT_PUBLIC_CHAIN_ID);

const child = spawn(nextBin, ['dev', '--turbopack'], {
  cwd: WEB_DIR,
  env,
  stdio: 'inherit',
  shell: isWin,
});

child.on('exit', (code) => process.exit(code ?? 0));
process.on('SIGTERM', () => child.kill('SIGTERM'));
process.on('SIGINT', () => child.kill('SIGINT'));
