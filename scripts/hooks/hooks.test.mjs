/**
 * TDD RED tests for git hooks implementation (commit-msg, post-merge, TruffleHog).
 *
 * All tests must FAIL in the RED state — hooks don't exist yet, package.json
 * isn't wired up. This proves the test harness actually validates behavior
 * instead of passing by omission.
 *
 * Run: node --test scripts/hooks/hooks.test.mjs
 * Expected: non-zero exit code (at least some tests fail).
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';

const ROOT = process.cwd();

/* ------------------------------------------------------------------ */
/*  1 — commit-msg.sh file exists                                     */
/* ------------------------------------------------------------------ */

test('existsSync — scripts/hooks/commit-msg.sh', () => {
  assert.equal(existsSync(`${ROOT}/scripts/hooks/commit-msg.sh`), true);
});

/* ------------------------------------------------------------------ */
/*  2 — post-merge.sh file exists                                     */
/* ------------------------------------------------------------------ */

test('existsSync — scripts/hooks/post-merge.sh', () => {
  assert.equal(existsSync(`${ROOT}/scripts/hooks/post-merge.sh`), true);
});

/* ------------------------------------------------------------------ */
/*  3 — bash syntax check: commit-msg.sh is valid shell               */
/* ------------------------------------------------------------------ */

test('bash syntax check — commit-msg.sh', () => {
  const r = spawnSync('bash', ['-n', `${ROOT}/scripts/hooks/commit-msg.sh`], {
    encoding: 'utf8',
    stdio: ['inherit', 'pipe', 'pipe'],
  });
  assert.equal(r.status, 0, `bash -n failed: ${r.stderr ?? ''}`);
});

/* ------------------------------------------------------------------ */
/*  4 — bash syntax check: post-merge.sh is valid shell               */
/* ------------------------------------------------------------------ */

test('bash syntax check — post-merge.sh', () => {
  const r = spawnSync('bash', ['-n', `${ROOT}/scripts/hooks/post-merge.sh`], {
    encoding: 'utf8',
    stdio: ['inherit', 'pipe', 'pipe'],
  });
  assert.equal(r.status, 0, `bash -n failed: ${r.stderr ?? ''}`);
});

/* ------------------------------------------------------------------ */
/*  5 — package.json has commitlint + TruffleHog in devDependencies   */
/* ------------------------------------------------------------------ */

test('package.json — commitlint devDependencies', () => {
  const pkg = JSON.parse(
    readFileSync(`${ROOT}/package.json`, 'utf8')
  );
  const devDeps = pkg.devDependencies || {};
  assert.ok(
    devDeps['@commitlint/cli'],
    '@commitlint/cli not found in devDependencies'
  );
  assert.ok(
    devDeps['@commitlint/config-conventional'],
    '@commitlint/config-conventional not found in devDependencies'
  );
});

/* ------------------------------------------------------------------ */
/*  6 — commitlint config file exists                                 */
/* ------------------------------------------------------------------ */

test('commitlint config — commitlint.config.ts or .commitlintrc.json', () => {
  const commitlintConfigTs = existsSync(
    `${ROOT}/commitlint.config.ts`
  );
  const commitlintRcJson = existsSync(
    `${ROOT}/.commitlintrc.json`
  );
  assert.ok(
    commitlintConfigTs || commitlintRcJson,
    'No commitlint config found (expected commitlint.config.ts or .commitlintrc.json at repo root)'
  );
});

/* ------------------------------------------------------------------ */
/*  7 — pre-commit.sh wires in TruffleHog                             */
/* ------------------------------------------------------------------ */

test('pre-commit.sh — TruffleHog wiring', () => {
  const content = readFileSync(
    `${ROOT}/scripts/hooks/pre-commit.sh`,
    'utf8'
  );
  assert.ok(
    content.includes('trufflehog') || content.includes('security-secret-scan'),
    'pre-commit.sh must reference TruffleHog or security-secret-scan'
  );
});

/* ------------------------------------------------------------------ */
/*  8 — pre-push.sh wires in TruffleHog                               */
/* ------------------------------------------------------------------ */

test('pre-push.sh — TruffleHog wiring', () => {
  const content = readFileSync(
    `${ROOT}/scripts/hooks/pre-push.sh`,
    'utf8'
  );
  assert.ok(
    content.includes('trufflehog') || content.includes('security-secret-scan'),
    'pre-push.sh must reference TruffleHog or security-secret-scan'
  );
});

/* ------------------------------------------------------------------ */
/*  9 — package.json simple-git-hooks declares commit-msg + post-merge */
/* ------------------------------------------------------------------ */

test('package.json — simple-git-hooks keys', () => {
  const pkg = JSON.parse(
    readFileSync(`${ROOT}/package.json`, 'utf8')
  );
  const hooks = pkg['simple-git-hooks'] || {};
  assert.ok(
    hooks['commit-msg'],
    'simpleGitHooks.commit-msg not defined in package.json'
  );
  assert.ok(
    hooks['post-merge'],
    'simpleGitHooks.post-merge not defined in package.json'
  );
});