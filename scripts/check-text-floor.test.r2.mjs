#!/usr/bin/env node
/**
 * Tests for the text-floor gate's extended fixtures (R2 of the PR #1773 review):
 * TF-G.3 untracked file fail path, TF-G.4 empty listing fail-closed, and the
 * numeric floor semantics (sub-11px, decimals, rem, line-height suffix).
 * Run: node --test scripts/check-text-floor.test.r2.mjs
 */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('./check-text-floor.mjs', import.meta.url));

function fixtureRepo(files) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ctf-r2-'));
  for (const [rel, content] of Object.entries(files)) {
    const abs = path.join(tmp, rel);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, content);
  }
  const git = (args) => spawnSync('git', args, { cwd: tmp, encoding: 'utf8' });
  git(['init', '-q']);
  git(['add', '-A']);
  git(['-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-qm', 'init']);
  return { tmp, git };
}

test('TF-G.3 — an untracked (never committed) violating file fails the gate', () => {
  const { tmp, git } = fixtureRepo({
    'apps/web/src/lobby/widget.tsx': 'export const a = "text-[11px]";\n',
  });
  fs.writeFileSync(
    path.join(tmp, 'apps/web/src/lobby/new-widget.tsx'),
    'export const b = "text-[10px]";\n',
  );
  const r = spawnSync('node', [script], { cwd: tmp, encoding: 'utf8' });
  assert.equal(r.status, 1, `expected 1, got ${r.status}: ${r.stderr}`);
  assert.match(r.stderr, /new-widget\.tsx/);
  void git;
});

test('TF-G.4 — zero listable production files fails closed with the setup message', () => {
  // Repo with git but no apps/web/src content at all.
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ctf-r2-'));
  const git = (args) => spawnSync('git', args, { cwd: tmp, encoding: 'utf8' });
  git(['init', '-q']);
  git(['-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-qm', 'init', '--allow-empty']);
  const r = spawnSync('node', [script], { cwd: tmp, encoding: 'utf8' });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /no production files found/);
});

test('TF-G.5 — 8px violates; 11px passes; 12px passes (numeric band)', () => {
  for (const [value, expected] of [
    ['8px', 1],
    ['11px', 0],
    ['12px', 0],
    ['10.5px', 1],
    ['10.99px', 1],
    ['0.5rem', 1],
    ['0.6875rem', 0],
    ['0.6874rem', 1],
    ['10px/1.5', 1],
    ['11px/1.5', 0],
  ]) {
    const { tmp } = fixtureRepo({
      'apps/web/src/lobby/widget.tsx': `export const a = "text-[${value}]";\n`,
    });
    const r = spawnSync('node', [script], { cwd: tmp, encoding: 'utf8' });
    assert.equal(r.status, expected, `text-[${value}] expected ${expected}, got ${r.status}`);
  }
});
