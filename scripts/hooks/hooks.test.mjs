/**
 * Wiring tests for git hooks (commit-msg, post-merge, TruffleHog).
 *
 * All tests must PASS against the installed state — they verify file
 * presence, bash syntax validity, and package.json wiring. Run via:
 *
 *   node --test scripts/hooks/hooks.test.mjs
 *
 * Expected: zero failures. A failure here means a hook script was
 * deleted, corrupted, or unwired from package.json.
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

/* ------------------------------------------------------------------ */
/*  10 — every declared hook is wired (not just commit-msg/post-merge) */
/* ------------------------------------------------------------------ */

test('package.json — all four hooks are wired', () => {
  const pkg = JSON.parse(readFileSync(`${ROOT}/package.json`, 'utf8'));
  const hooks = pkg['simple-git-hooks'] || {};
  for (const name of ['pre-commit', 'pre-push', 'commit-msg', 'post-merge']) {
    assert.equal(
      typeof hooks[name],
      'string',
      `simple-git-hooks.${name} is not wired in package.json`
    );
    const script = String(hooks[name]).match(/scripts\/hooks\/([\w-]+\.sh)/)?.[1];
    assert.ok(script, `simple-git-hooks.${name} does not call a scripts/hooks/*.sh file`);
    assert.equal(
      existsSync(`${ROOT}/scripts/hooks/${script}`),
      true,
      `simple-git-hooks.${name} points at missing scripts/hooks/${script}`
    );
  }
});

/* ------------------------------------------------------------------ */
/*  11 — pre-push wires the >400 LoC file-size gate (F3-G7)            */
/* ------------------------------------------------------------------ */

test('pre-push.sh — file-size gate wiring', () => {
  const content = readFileSync(`${ROOT}/scripts/hooks/pre-push.sh`, 'utf8');
  assert.ok(
    content.includes('check-file-size.mjs'),
    'pre-push.sh must run scripts/check-file-size.mjs (the >400 LoC gate)'
  );
});

/* ------------------------------------------------------------------ */
/*  11b — the TruffleHog scan uses the versioned exclude list          */
/*                                                                    */
/*  Without it the scan walks ~8 GB of build caches (4m33s), which is  */
/*  what pushes people to bypass the hooks.                            */
/* ------------------------------------------------------------------ */

test('pre-push.sh — TruffleHog exclude list is wired and present', () => {
  const content = readFileSync(`${ROOT}/scripts/hooks/pre-push.sh`, 'utf8');
  assert.ok(
    content.includes('trufflehog-excludes.txt'),
    'pre-push.sh must pass the versioned TruffleHog exclude list to the scan'
  );
  const excludes = `${ROOT}/scripts/hooks/trufflehog-excludes.txt`;
  assert.equal(existsSync(excludes), true, 'scripts/hooks/trufflehog-excludes.txt is missing');
  const patterns = readFileSync(excludes, 'utf8');
  for (const dir of ['node_modules', '.turbo', '.next', 'dist']) {
    assert.ok(patterns.includes(dir), `exclude list must cover ${dir}`);
  }
});

/* ------------------------------------------------------------------ */
/*  12 — the installer actually installs hooks                        */
/*                                                                    */
/*  Regression guard: install-hooks.mjs used to forward its own path  */
/*  to simple-git-hooks (argv.slice(1)), which read it as a custom    */
/*  config, found no hook keys, and DELETED every installed hook      */
/*  while printing success. Verified against the resolved hooks dir   */
/*  so it also holds inside a git worktree (hooks live in the common  */
/*  dir there).                                                       */
/* ------------------------------------------------------------------ */

function resolvedHooksDir() {
  const r = spawnSync('git', ['rev-parse', '--git-path', 'hooks'], {
    cwd: ROOT,
    encoding: 'utf8',
  });
  assert.equal(r.status, 0, 'git rev-parse --git-path hooks failed');
  const raw = r.stdout.trim();
  return raw.startsWith('/') || /^[A-Za-z]:/.test(raw) ? raw : `${ROOT}/${raw}`;
}

test('install-hooks.mjs — installs every hook it reports as set', () => {
  const r = spawnSync(process.execPath, [`${ROOT}/scripts/hooks/install-hooks.mjs`], {
    cwd: ROOT,
    encoding: 'utf8',
  });
  assert.equal(r.status, 0, `install-hooks.mjs failed: ${r.stderr ?? ''}`);
  const hooksDir = resolvedHooksDir();
  for (const name of ['pre-commit', 'pre-push', 'commit-msg', 'post-merge']) {
    assert.equal(
      existsSync(`${hooksDir}/${name}`),
      true,
      `install-hooks.mjs reported success but ${name} is missing from ${hooksDir}`
    );
  }
});

/* ------------------------------------------------------------------ */
/*  13 — installer forwards only real CLI arguments                   */
/* ------------------------------------------------------------------ */

test('install-hooks.mjs — does not forward its own script path to the CLI', () => {
  const content = readFileSync(`${ROOT}/scripts/hooks/install-hooks.mjs`, 'utf8');
  assert.ok(
    !content.includes('process.argv.slice(1)'),
    'install-hooks.mjs must not forward argv.slice(1): simple-git-hooks reads argv[2] as a config path'
  );
});