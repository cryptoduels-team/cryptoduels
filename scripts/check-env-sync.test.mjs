#!/usr/bin/env node
/**
 * Tests for scripts/check-env-sync.mjs — the env documentation gate (incident
 * #557 class). Wired in the ci-local env-sync stage.
 *
 * Run: node --test scripts/check-env-sync.test.mjs
 * The gate accepts `--root <dir>` (JD re-judgment round 2): these tests spawn
 * it against fixture trees and pin the only observable effects — exit code
 * and the named missing var.
 */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const GATE = join(dirname(fileURLToPath(import.meta.url)), 'check-env-sync.mjs');

/**
 * Fixture tree in the shape the gate scans: <root>/apps/worker/src/*.ts,
 * <root>/apps/web/.env.example, <root>/apps/worker/.env.example, and the
 * contracts dirs it expects (empty dirs pass the scan).
 */
function fixtureTree(source, envExample) {
  const dir = mkdtempSync(join(tmpdir(), 'env-sync-'));
  mkdirSync(join(dir, 'apps', 'worker', 'src', 'ws'), { recursive: true });
  mkdirSync(join(dir, 'apps', 'web', 'src'), { recursive: true });
  mkdirSync(join(dir, 'contracts', 'scripts', 'e2e'), { recursive: true });
  mkdirSync(join(dir, 'contracts', 'deploy'), { recursive: true });
  writeFileSync(join(dir, 'apps', 'worker', 'src', 'ws', 'handlers.ts'), source);
  writeFileSync(join(dir, 'apps', 'worker', '.env.example'), envExample);
  writeFileSync(join(dir, 'apps', 'web', '.env.example'), '');
  return dir;
}

/** Spawn the gate against a fixture root; returns { status, stderr, stdout }. */
function runAt(root) {
  const out = spawnSync('node', [GATE, '--root', root], { encoding: 'utf8' });
  return { status: out.status, stderr: out.stderr ?? '', stdout: out.stdout ?? '' };
}

test('a fixture with a missing var exits 1 and NAMES it on stderr', () => {
  const dir = fixtureTree(
    'process.env.MISSING_SOCKET_URL;\nexport {};\n',
    'DOCUMENTED_URL=https://a.example\n',
  );
  try {
    const r = runAt(dir);
    assert.equal(r.status, 1);
    assert.match(r.stderr, /MISSING_SOCKET_URL/);
    assert.match(r.stderr, /FAIL/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('a fully synced fixture exits 0 with PASS', () => {
  const dir = fixtureTree('process.env.DOC_URL;\n', 'DOC_URL=https://a.example\n');
  try {
    const r = runAt(dir);
    assert.equal(r.status, 0, `expected PASS, got:\n${r.stderr}\n${r.stdout}`);
    assert.match(r.stdout, /PASS/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('a fixture where the var is only commented exits 0 with a warning (comment IS documentation)', () => {
  const dir = fixtureTree('process.env.ONLY_COMMENTED;\n', '# ONLY_COMMENTED=https://a.example\n');
  try {
    // check-env-sync documents commented vars as a WARNING, not an error —
    // the key IS documented, so the gate passes; pin that exact contract.
    const r = runAt(dir);
    assert.equal(r.status, 0);
    assert.match(r.stderr, /ONLY_COMMENTED/); // commented-only warning → stderr
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('the real repo tree is currently green', () => {
  const r = spawnSync('node', [GATE], { encoding: 'utf8' });
  assert.equal(r.status, 0, `gate red on the real tree:\n${r.stderr}\n${r.stdout}`);
});

test('the gate module imports cleanly and exports main (no exit on import)', async () => {
  const mod = await import(new URL('check-env-sync.mjs', import.meta.url).href);
  assert.equal(typeof mod.default, 'function', 'main must be exported for the pin suite');
});
