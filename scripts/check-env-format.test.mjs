#!/usr/bin/env node
/**
 * Tests for scripts/check-env-format.mjs — the URL-list env format gate (KG-B).
 *
 * Run: node --test scripts/check-env-format.test.mjs
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseEnvExample, URL_LIST_ENVS, validateUrlList } from './check-env-format.mjs';

// --- validateUrlList: the acceptance classes -------------------------------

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

test('http is allowed (localhost dev RPCs are http)', () => {
  const r = validateUrlList('http://127.0.0.1:8545');
  assert.deepEqual(r, { ok: true, urls: ['http://127.0.0.1:8545'] });
});

// --- rejection classes: mutates stored state? No — pure. But each maps to a
// failure mode the client filter drops silently; the gate must reject it.

test('a malformed (unparseable) URL is rejected with its position', () => {
  const r = validateUrlList('https://good.example,not-a-url');
  assert.equal(r.ok, false);
  assert.equal(r.errors.length, 1);
  assert.match(r.errors[0], /not-a-url/);
  assert.match(r.errors[0], /not a parseable URL/);
});

test('non-http(s) schemes are rejected (ftp/js/data), not admitted by URL()', () => {
  // data: URI con coma esImpossible en el formato lista-coma (se parte en 2) — el caso real es un data: sin coma.
  const r = validateUrlList('ftp://files.example,javascript:alert(1),data:text/plain');
  assert.equal(r.ok, false);
  assert.equal(r.errors.length, 3);
  assert.match(r.errors[0], /ftp:/);
  assert.match(r.errors[1], /javascript:/);
  assert.match(r.errors[2], /data:/);
});

test('mixed valid+invalid reports only the invalid entries', () => {
  const r = validateUrlList('https://good.example,https://bad example');
  assert.equal(r.ok, false);
  assert.equal(r.errors.length, 1); // space makes unparseable
  assert.match(r.errors[0], /bad example/);
});

// --- parseEnvExample: the .env.example reader -------------------------------

test('parseEnvExample skips comments and blank lines, strips quotes', () => {
  const vars = parseEnvExample(
    [
      '# comment line',
      '',
      'NEXT_PUBLIC_SAIGON_RPC_URL=https://saigon-testnet.roninchain.com/rpc',
      `NEXT_PUBLIC_SAIGON_RPC_FALLBACK_URLS="https://ronin-saigon.drpc.org"`,
      'MALFORMED-NO-EQ-LINE',
    ].join('\n'),
  );
  assert.equal(vars.NEXT_PUBLIC_SAIGON_RPC_URL, 'https://saigon-testnet.roninchain.com/rpc');
  assert.equal(vars.NEXT_PUBLIC_SAIGON_RPC_FALLBACK_URLS, 'https://ronin-saigon.drpc.org');
  assert.equal(Object.keys(vars).length, 2);
});

// --- the gate contract itself ----------------------------------------------

test('the guarded var list names the fallback env (the KG-B row)', () => {
  assert.ok(URL_LIST_ENVS.includes('NEXT_PUBLIC_SAIGON_RPC_FALLBACK_URLS'));
});

test('the real .env.example values pass the gate', async () => {
  const { readFileSync } = await import('node:fs');
  const source = readFileSync(new URL('../apps/web/.env.example', import.meta.url), 'utf8');
  const vars = parseEnvExample(source);
  const value = vars.NEXT_PUBLIC_SAIGON_RPC_FALLBACK_URLS;
  assert.ok(value !== undefined, 'the env must stay documented in .env.example');
  const r = validateUrlList(value);
  assert.equal(r.ok, true);
});
