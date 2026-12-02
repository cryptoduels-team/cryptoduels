#!/usr/bin/env node
/**
 * Tests for scripts/check-env-format.mjs — the URL-list env format gate (KG-B).
 *
 * Run: node --test scripts/check-env-format.test.mjs
 * The suite drives runGate() through fixture trees (temp dirs), so the gate's
 * only external effect — the exit code — is pinned, not just the parsers.
 */
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { parseEnvExample, runGate, URL_LIST_ENVS, validateUrlList } from './check-env-format.mjs';

// --- validateUrlList: acceptance classes ------------------------------------

test('unset / empty value is valid (the env is optional)', () => {
  assert.deepEqual(validateUrlList(undefined), { ok: true, urls: [] });
  assert.deepEqual(validateUrlList(''), { ok: true, urls: [] });
  assert.deepEqual(validateUrlList('   '), { ok: true, urls: [] });
});

test('a single valid https URL passes', () => {
  const r = validateUrlList('https://ronin-saigon.drpc.org');
  assert.deepEqual(r, { ok: true, urls: ['https://ronin-saigon.drpc.org'] });
});

test('a comma-separated list survives whitespace and stray commas', () => {
  const r = validateUrlList(' https://a.example , ,https://b.example,');
  assert.deepEqual(r, { ok: true, urls: ['https://a.example', 'https://b.example'] });
});

test('http is allowed (localhost dev RPCs are http); IPv6/userinfo/ports pass', () => {
  for (const url of [
    'http://127.0.0.1:8545',
    'http://[::1]:8545',
    'https://u:pw@rpc.example:8545/x?q=1#frag',
  ]) {
    assert.deepEqual(validateUrlList(url), { ok: true, urls: [url] });
  }
});

// --- rejection classes (each maps to a silent client drop) ------------------

test('a malformed (unparseable) URL is rejected with its text', () => {
  const r = validateUrlList('https://good.example,not-a-url');
  assert.equal(r.ok, false);
  assert.equal(r.errors.length, 1);
  assert.match(r.errors[0], /not-a-url/);
  assert.match(r.errors[0], /not a parseable URL/);
});

test('non-http(s) schemes are rejected (ftp/js/data): URL() alone would admit them', () => {
  const r = validateUrlList('ftp://files.example,javascript:alert(1),data:text/plain');
  assert.equal(r.ok, false);
  assert.equal(r.errors.length, 3);
  assert.match(r.errors[0], /ftp:/);
  assert.match(r.errors[1], /javascript:/);
  assert.match(r.errors[2], /data:/);
});

test('a non-string value fails the gate instead of crashing it', () => {
  // validateUrlList(undefined,…) IS valid (optional env) — the crash class is
  // a non-string NON-undefined, e.g. a number from a yielded map.
  const r = validateUrlList(42);
  assert.equal(r.ok, false);
  assert.match(r.errors[0], /not a string/);
});

// --- parseEnvExample: the .env.example reader (dotenv-compatible shapes) ----

test('skips comments and blanks, tolerates = inside values', () => {
  const vars = parseEnvExample(
    [
      '# comment line',
      '',
      'NEXT_PUBLIC_SAIGON_RPC_URL=https://saigon-testnet.roninchain.com/rpc',
      'PASSWORD=hunter2=equals=inside',
    ].join('\n'),
  );
  assert.equal(vars.NEXT_PUBLIC_SAIGON_RPC_URL, 'https://saigon-testnet.roninchain.com/rpc');
  assert.equal(vars.PASSWORD, 'hunter2=equals=inside');
});

test('strips a matched quote pair; asymmetric quotes stay visible to the gate', () => {
  const vars = parseEnvExample('A="https://good.example"\nB="bad-value');
  assert.equal(vars.A, 'https://good.example');
  assert.equal(vars.B, '"bad-value'); // gate will fail this — intentional
});

test('strips an export prefix and an unquoted inline comment tail', () => {
  const vars = parseEnvExample('export KEY_A=https://a.example\nKEY_B=https://b.example # prod');
  assert.equal(vars.KEY_A, 'https://a.example');
  assert.equal(vars.KEY_B, 'https://b.example');
});

test('CRLF line endings are handled', () => {
  const vars = parseEnvExample('KEY_A=https://a.example\r\nKEY_B=https://b.example\r\n');
  assert.deepEqual(vars, { KEY_A: 'https://a.example', KEY_B: 'https://b.example' });
});

test('duplicate keys: last wins (dotenv semantics)', () => {
  const vars = parseEnvExample('KEY_A=first\nKEY_A=second');
  assert.equal(vars.KEY_A, 'second');
});

// --- runGate: the external effect (fixture trees, temp dirs) ----------------

function fixtureTree(files) {
  const dir = mkdtempSync(join(tmpdir(), 'env-format-'));
  for (const [rel, content] of Object.entries(files)) {
    const path = join(dir, rel);
    mkdirSync(join(path, '..'), { recursive: true });
    writeFileSync(path, content);
  }
  return dir;
}

test('malformed documented value: runGate returns ≥1 failure', () => {
  const dir = fixtureTree({
    'apps/web/.env.example': 'NEXT_PUBLIC_SAIGON_RPC_FALLBACK_URLS=https://good,htp://typo\n',
  });
  try {
    assert.ok(runGate(dir) >= 1);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('clean tree: zero failures', () => {
  const dir = fixtureTree({
    'apps/web/.env.example': 'NEXT_PUBLIC_SAIGON_RPC_FALLBACK_URLS=https://a.example\n',
    'apps/worker/.env.example': 'RONIN_RPC_FALLBACK_URLS=https://b.example\n',
  });
  try {
    assert.equal(runGate(dir), 0);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('worker list with a wss entry would fail the rpc scheme set (mismatch guard)', () => {
  const dir = fixtureTree({
    'apps/web/.env.example': 'NEXT_PUBLIC_SAIGON_RPC_FALLBACK_URLS=,\n',
    'apps/worker/.env.example': 'RONIN_RPC_FALLBACK_URLS=wss://saigon.example\n',
  });
  try {
    assert.ok(runGate(dir) >= 1);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('no file readable: the gate measures nothing and must NOT look green', () => {
  const dir = mkdtempSync(join(tmpdir(), 'env-format-empty-')); // no apps/ inside
  try {
    assert.ok(runGate(dir) >= 1);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

// --- the gate contract itself ------------------------------------------------

test('the guarded list names both fallback envs (web + worker)', () => {
  assert.deepEqual(URL_LIST_ENVS.map((e) => e.key).sort(), [
    'NEXT_PUBLIC_SAIGON_RPC_FALLBACK_URLS',
    'RONIN_RPC_FALLBACK_URLS',
  ]);
});

test('the real .env.example values pass the gate', () => {
  const failures = runGate(); // repo root, resolved from the module location
  assert.equal(failures, 0);
});
