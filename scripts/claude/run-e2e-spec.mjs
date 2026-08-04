#!/usr/bin/env node
/**
 * Minimal runner: loads .env.integration.saigon.secrets then spawns
 * `pnpm exec playwright test --config=... <specFilter>`.
 * Args: node run-e2e-spec.mjs <specFilter> <logFile>
 * Usage: invoked by claude agent for E2E runs. Read-only against source.
 */
import { readFileSync, openSync, closeSync, accessSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(HERE, '..', '..');
const SECRETS_PATH = resolve(REPO_ROOT, '.env.integration.saigon.secrets');

// argv[2]: space-separated playwright args (e.g. "04-full-duel --list")
// argv[3]: optional log file path
const extraArgs = (process.argv[2] ?? '').split(' ').filter(Boolean);
const logFile = process.argv[3] ?? '';

const buf = readFileSync(SECRETS_PATH);
let content;
if (buf[0] === 0xEF && buf[1] === 0xBB && buf[2] === 0xBF) {
  content = buf.subarray(3).toString('utf8');
} else if (buf[0] === 0xFF && buf[1] === 0xFE) {
  content = buf.subarray(2).toString('utf16le');
} else {
  content = buf.toString('utf8');
}

const childEnv = { ...process.env };
// PLAYWRIGHT_BROWSERS_PATH propagates from the environment when set (set it
// system-wide to wherever the browsers live); never hardcode a drive letter.

for (const rawLine of content.split(/\r?\n/)) {
  const line = rawLine.trim();
  if (!line || line.startsWith('#')) continue;
  const m = line.match(/^([A-Z_0-9]+)=(.+)$/);
  if (!m) continue;
  childEnv[m[1]] = m[2].trim().replace(/^["']|["']$/g, '');
}

const playwrightArgs = ['test', '--config=playwright.integration.saigon.config.ts', ...extraArgs];

// Invoke pnpm via its corepack JS entry + node.exe — shell:false safe, no CWE-78 risk.
// Resolve corepack's pnpm.js relative to the node binary actually running this
// script (portable across machines/drives). PNPM_COREPACK_JS can be overridden
// for portability; if corepack is absent next to node, fall back to `pnpm` on PATH.
let PNPM_COREPACK_JS =
  process.env.PNPM_COREPACK_JS ??
  resolve(dirname(process.execPath), 'node_modules', 'corepack', 'dist', 'pnpm.js');
try {
  accessSync(PNPM_COREPACK_JS);
} catch {
  PNPM_COREPACK_JS = ''; // corepack not co-located — fall back to `pnpm` on PATH
}
const nodeBin = process.execPath; // absolute path to node.exe — always available
const args = PNPM_COREPACK_JS
  ? [PNPM_COREPACK_JS, 'exec', 'playwright', ...playwrightArgs]
  : ['exec', 'playwright', ...playwrightArgs];
const spawnBin = PNPM_COREPACK_JS ? nodeBin : 'pnpm';
const isWin = process.platform === 'win32';

// Open log file synchronously so the fd is available before spawn (spawn requires
// a real fd in the stdio array — a WriteStream without an opened fd is invalid).
let logFd = null;
const stdio = logFile
  ? (() => { logFd = openSync(logFile, 'w'); return ['ignore', logFd, logFd]; })()
  : 'inherit';

console.error(`[run-e2e-spec] spawning: ${nodeBin} ${args.join(' ')}`);
console.error(`[run-e2e-spec] log: ${logFile || 'inherited'}`);

const child = spawn(spawnBin, args, {
  cwd: resolve(REPO_ROOT, 'apps', 'web'),
  env: childEnv,
  stdio,
  shell: false,
});

child.on('exit', (code) => {
  if (logFd !== null) closeSync(logFd);
  console.error(`[run-e2e-spec] exited with code ${code}`);
  process.exit(code ?? 0);
});
process.on('SIGTERM', () => child.kill('SIGTERM'));
process.on('SIGINT', () => child.kill('SIGINT'));
