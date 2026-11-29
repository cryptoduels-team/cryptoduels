#!/usr/bin/env node
/**
 * Tests for scripts/check-text-floor.mjs — the text-size floor gate.
 *
 * Run: node --test scripts/check-text-floor.test.mjs (wired as test:text-floor
 * and in the gate-pins ci:local stage).
 */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('./check-text-floor.mjs', import.meta.url));

/** Run the gate with cwd set to a temp fake repo (git commands need a repo). */
function runIn(cwdFiles) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ctf-'));
  fs.mkdirSync(path.join(tmp, 'apps/web/src/lobby'), { recursive: true });
  fs.writeFileSync(path.join(tmp, 'apps/web/src/lobby/widget.tsx'), cwdFiles);
  fs.writeFileSync(path.join(tmp, 'apps/web/src/lobby/widget.test.tsx'), cwdFiles);
  // Init git so rev-parse/ls-files work; the visitor commits the file so
  // `git ls-files -c` lists it.
  const git = (args) => spawnSync('git', args, { cwd: tmp, encoding: 'utf8' });
  git(['init', '-q']);
  git(['add', '-A']);
  git(['-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-qm', 'init']);
  return spawnSync('node', [script], { cwd: tmp, encoding: 'utf8' });
}

test('TF-G.1 — a text-[10px] in production code fails the gate', () => {
  const r = runIn('export const cls = "text-[10px] uppercase";\n');
  assert.equal(r.status, 1, `expected exit 1, got ${r.status}: ${r.stdout} ${r.stderr}`);
  assert.match(r.stderr, /Text-size floor exceeded/);
  assert.match(r.stderr, /widget.tsx/);
});

test('TF-G.2 — an exempt test file (fixture probing small text) passes', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ctf-'));
  fs.mkdirSync(path.join(tmp, 'apps/web/src/lobby'), { recursive: true });
  // Production stays clean; only the exempt test file probes small text.
  fs.writeFileSync(
    path.join(tmp, 'apps/web/src/lobby/widget.tsx'),
    'export const cls = "text-[11px]";\n',
  );
  fs.writeFileSync(
    path.join(tmp, 'apps/web/src/lobby/widget.test.tsx'),
    'export const cls = "text-[10px]";\n',
  );
  const git = (args) => spawnSync('git', args, { cwd: tmp, encoding: 'utf8' });
  git(['init', '-q']);
  git(['add', '-A']);
  git(['-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-qm', 'init']);
  const r = spawnSync('node', [script], { cwd: tmp, encoding: 'utf8' });
  assert.equal(r.status, 0, `expected exit 0, got ${r.status}: ${r.stderr}`);
});
