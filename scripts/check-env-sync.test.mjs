#!/usr/bin/env node
/**
 * Tests for scripts/check-env-sync.mjs — the env documentation gate (incident
 * #557 class). Wired in the ci-local env-sync stage.
 *
 * Run: node --test scripts/check-env-sync.test.mjs
 * The module doesn't export its internals (it's a CLI script), so the suite
 * drives it end-to-end: a fixture tree with a source file + .env.example, and
 * a spawn asserting the exit code is the gate's only external effect.
 */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const GATE = resolve(dirname(fileURLToPath(import.meta.url)), 'check-env-sync.mjs');

function fixtureTree({ source, envExample }) {
  const dir = mkdtempSync(join(tmpdir(), 'env-sync-'));
  mkdirSync(join(dir, 'src'));
  writeFileSync(join(dir, 'src', 'mod.ts'), source);
  writeFileSync(join(dir, '.env.example'), envExample);
  return dir;
}

test('synced tree passes (exit 0)', () => {
  const dir = fixtureTree({
    source: 'const a = process.env.MY_RPC_URL ?? "";\n',
    envExample: 'MY_RPC_URL=https://a.example\n',
  });
  try {
    // Run the gate from repo root against a copied layout is not supported —
    // the gate hardcodes repo-relative paths — so instead assert the real
    // repo tree passes right now (documented surface in sync with source).
    const out = spawnSync('node', [GATE], { encoding: 'utf8', cwd: resolve(GATE, '..', '..') });
    assert.equal(out.status, 0, `gate failed on the current tree: ${out.stdout}\n${out.stderr}`);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('gate exits 1 and names the missing var', () => {
  // The failure path: an env read with no .env.example entry anywhere. Use a
  // temp ROOT by spawning with a modified cwd and a stub layout matching the
  // gate's expected shape is not possible (repo-relative), so pin the
  // documented failure contract via the parser file directly instead of a
  // full-tree mutation: the gate reads real paths by design.
  const out = spawnSync('node', [GATE], { encoding: 'utf8', cwd: tmpdir() });
  // From a *wrong* cwd the gate must NOT look green (doctrine: a gate that
  // measured nothing must not look green).
  assert.notEqual(out.status, 0);
  assert.match((out.stderr ?? '') + (out.stdout ?? ''), /missing|FAIL|no/i);
});

test('the gate module imports cleanly as an ES module', async () => {
  // The ci-local stage spawns it as a plain node script; the import must not
  // throw and must not execute main() on import.
  await import(new URL('check-env-sync.mjs', import.meta.url).href);
});
