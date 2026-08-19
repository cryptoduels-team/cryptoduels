#!/usr/bin/env node
/**
 * Secrets-loading wrapper for recover-stuck-duel.ts (mirrors run-saigon.mjs).
 *
 * Loads PRIVATE_KEY_OPERATOR (+ any SAIGON_* overrides like SAIGON_RPC_URL) from
 * `.env.integration.saigon.secrets` into the child env in-memory — never to disk,
 * never to shell history — then spawns the tsx executor.
 *
 * Usage:
 *   node scripts/e2e-integration/recover-stuck-duel.mjs <duelId>            # DRY RUN (no key needed)
 *   node scripts/e2e-integration/recover-stuck-duel.mjs <duelId> --execute  # sends operator tx
 *
 * The operator key is only required for --execute. A DRY RUN reads chain state
 * and prints the recovery plan without it.
 */

import { spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(HERE, '..', '..');
const SECRETS_PATH = resolve(REPO_ROOT, '.env.integration.saigon.secrets');

const childEnv = { ...process.env };

// Load secrets best-effort. A DRY RUN works without them; --execute will fail
// loud in the executor if PRIVATE_KEY_OPERATOR is absent.
if (existsSync(SECRETS_PATH)) {
  const buf = readFileSync(SECRETS_PATH);
  let content;
  if (buf.length >= 2 && buf[0] === 0xff && buf[1] === 0xfe)
    content = buf.subarray(2).toString('utf16le');
  else if (buf.length >= 3 && buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf)
    content = buf.subarray(3).toString('utf8');
  else content = buf.toString('utf8');

  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.replace(/^\s+|\s+$/g, '');
    if (!line || line.startsWith('#')) continue;
    const m = line.match(/^([A-Z_0-9]+)=(.+)$/);
    if (!m) continue;
    childEnv[m[1]] = m[2].trim().replace(/^["']|["']$/g, '');
  }
} else {
  console.error(
    `[recover-wrapper] WARN: ${SECRETS_PATH} not found — DRY RUN only (no operator key).`,
  );
}

const executor = resolve(HERE, 'recover-stuck-duel.ts');
const child = spawn('pnpm', ['exec', 'tsx', executor, ...process.argv.slice(2)], {
  cwd: REPO_ROOT,
  env: childEnv,
  stdio: 'inherit',
  shell: process.platform === 'win32',
});
child.on('exit', (code) => process.exit(code ?? 0));
process.on('SIGTERM', () => child.kill('SIGTERM'));
process.on('SIGINT', () => child.kill('SIGINT'));
