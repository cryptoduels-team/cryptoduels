#!/usr/bin/env node
/**
 * Wrapper para ejecutar `pnpm test:e2e:integration:saigon` cargando las 3
 * private keys desde `.env.integration.saigon.secrets` y pasándolas vía
 * spawn `env:` al child (memoria, no disco).
 *
 * Maneja encoding BOM/UTF-16 que romperían `source` en bash, y garantiza que
 * el child Node de pnpm/playwright reciba las pks en process.env (vs depender
 * de PowerShell -> .NET env block inheritance que está siendo problemática
 * en Warp).
 *
 * Uso:
 *   node scripts/e2e-integration/run-saigon.mjs
 *
 * El script aborta loud si:
 *   - El archivo .secrets no existe
 *   - Alguna de las 3 PRIVATE_KEY_* falta o malformed (no 0x + 64 hex)
 */

import { readFileSync, existsSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(HERE, '..', '..');
const SECRETS_PATH = resolve(REPO_ROOT, '.env.integration.saigon.secrets');

if (!existsSync(SECRETS_PATH)) {
  console.error(`[run-saigon] MISSING ${SECRETS_PATH}`);
  console.error('[run-saigon] Crea el archivo con PRIVATE_KEY_OPERATOR, PRIVATE_KEY_PLAYER_A, PRIVATE_KEY_PLAYER_B antes de continuar.');
  process.exit(1);
}

// Read as buffer first to detect BOM, then decode as UTF-8 stripping BOM if present.
const buf = readFileSync(SECRETS_PATH);
let content;
if (buf.length >= 2 && buf[0] === 0xff && buf[1] === 0xfe) {
  // UTF-16 LE BOM — Windows Notepad "Unicode" default
  content = buf.subarray(2).toString('utf16le');
  console.error('[run-saigon] WARN: archivo en UTF-16 LE — considera re-guardarlo como UTF-8 sin BOM para consistencia.');
} else if (buf.length >= 3 && buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf) {
  // UTF-8 BOM — Windows Notepad UTF-8 default
  content = buf.subarray(3).toString('utf8');
  console.error('[run-saigon] WARN: archivo en UTF-8 with BOM — considera re-guardarlo como UTF-8 sin BOM para consistencia.');
} else {
  content = buf.toString('utf8');
}

const childEnv = { ...process.env };

// Pin Playwright browsers to Z:\DEV\playwright-browsers (out of C:\Users\... default).
// Director chose this location to keep dev artifacts on Z: drive. The path must reach
// the child via env — Playwright reads PLAYWRIGHT_BROWSERS_PATH at launch time.
const PLAYWRIGHT_BROWSERS_PATH = 'Z:\\DEV\\playwright-browsers';
childEnv.PLAYWRIGHT_BROWSERS_PATH ??= PLAYWRIGHT_BROWSERS_PATH;

let loaded = 0;
for (const rawLine of content.split(/\r?\n/)) {
  // Strip inline comments and surrounding whitespace.
  const line = rawLine.replace(/^\s+|\s+$/g, '');
  if (!line || line.startsWith('#')) continue;
  const m = line.match(/^([A-Z_0-9]+)=(.+)$/);
  if (!m) continue;
  // Strip surrounding quotes (Notepad-style) and whitespace from value.
  const name = m[1];
  const value = m[2].trim().replace(/^["']|["']$/g, '');
  childEnv[name] = value;
  loaded += 1;
}

const required = ['PRIVATE_KEY_OPERATOR', 'PRIVATE_KEY_PLAYER_A', 'PRIVATE_KEY_PLAYER_B'];
const PK_RE = /^0x[0-9a-fA-F]{64}$/;
let allOk = true;
for (const name of required) {
  const v = childEnv[name];
  if (!v) {
    console.error(`[run-saigon] MISSING ${name} in .env.integration.saigon.secrets`);
    allOk = false;
  } else if (!PK_RE.test(v)) {
    console.error(`[run-saigon] MALFORMED ${name}: must be 0x + 64 hex chars (got ${v.length} chars, startsWith0x=${v.startsWith('0x')})`);
    allOk = false;
  } else {
    console.error(`[run-saigon] OK ${name} (66 chars, derived address will be checked by globalSetup pre-flight)`);
  }
}
if (!allOk) process.exit(1);
console.error(`[run-saigon] ${loaded} vars loaded · launching pnpm --filter web test:e2e:integration:saigon`);
console.error('---');

const isWin = process.platform === 'win32';
const child = spawn('pnpm', ['--filter', 'web', 'test:e2e:integration:saigon'], {
  cwd: REPO_ROOT,
  env: childEnv,
  stdio: 'inherit',
  shell: isWin,
});
child.on('exit', (code) => process.exit(code ?? 0));
process.on('SIGTERM', () => child.kill('SIGTERM'));
process.on('SIGINT', () => child.kill('SIGINT'));
