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

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

import { test } from 'node:test';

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
  const pkg = JSON.parse(readFileSync(`${ROOT}/package.json`, 'utf8'));
  const devDeps = pkg.devDependencies || {};
  assert.ok(devDeps['@commitlint/cli'], '@commitlint/cli not found in devDependencies');
  assert.ok(
    devDeps['@commitlint/config-conventional'],
    '@commitlint/config-conventional not found in devDependencies',
  );
});

/* ------------------------------------------------------------------ */
/*  6 — commitlint config file exists                                 */
/* ------------------------------------------------------------------ */

test('commitlint config — commitlint.config.ts or .commitlintrc.json', () => {
  const commitlintConfigTs = existsSync(`${ROOT}/commitlint.config.ts`);
  const commitlintRcJson = existsSync(`${ROOT}/.commitlintrc.json`);
  assert.ok(
    commitlintConfigTs || commitlintRcJson,
    'No commitlint config found (expected commitlint.config.ts or .commitlintrc.json at repo root)',
  );
});

/* ------------------------------------------------------------------ */
/*  7 — pre-commit.sh wires in TruffleHog                             */
/* ------------------------------------------------------------------ */

test('pre-commit.sh — TruffleHog wiring', () => {
  const content = readFileSync(`${ROOT}/scripts/hooks/pre-commit.sh`, 'utf8');
  assert.ok(
    content.includes('trufflehog') || content.includes('security-secret-scan'),
    'pre-commit.sh must reference TruffleHog or security-secret-scan',
  );
});

/* ------------------------------------------------------------------ */
/*  8 — pre-push.sh wires in TruffleHog                               */
/* ------------------------------------------------------------------ */

test('pre-push.sh — TruffleHog wiring', () => {
  const content = readFileSync(`${ROOT}/scripts/hooks/pre-push.sh`, 'utf8');
  assert.ok(
    content.includes('trufflehog') || content.includes('security-secret-scan'),
    'pre-push.sh must reference TruffleHog or security-secret-scan',
  );
});

/* ------------------------------------------------------------------ */
/*  9 — package.json simple-git-hooks declares commit-msg + post-merge */
/* ------------------------------------------------------------------ */

test('package.json — simple-git-hooks keys', () => {
  const pkg = JSON.parse(readFileSync(`${ROOT}/package.json`, 'utf8'));
  const hooks = pkg['simple-git-hooks'] || {};
  assert.ok(hooks['commit-msg'], 'simpleGitHooks.commit-msg not defined in package.json');
  assert.ok(hooks['post-merge'], 'simpleGitHooks.post-merge not defined in package.json');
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
      `simple-git-hooks.${name} is not wired in package.json`,
    );
    const script = String(hooks[name]).match(/scripts\/hooks\/([\w-]+\.sh)/)?.[1];
    assert.ok(script, `simple-git-hooks.${name} does not call a scripts/hooks/*.sh file`);
    assert.equal(
      existsSync(`${ROOT}/scripts/hooks/${script}`),
      true,
      `simple-git-hooks.${name} points at missing scripts/hooks/${script}`,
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
    'pre-push.sh must run scripts/check-file-size.mjs (the >400 LoC gate)',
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
    'pre-push.sh must pass the versioned TruffleHog exclude list to the scan',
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
      `install-hooks.mjs reported success but ${name} is missing from ${hooksDir}`,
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
    'install-hooks.mjs must not forward argv.slice(1): simple-git-hooks reads argv[2] as a config path',
  );
});

/* ------------------------------------------------------------------ */
/*  14 — pre-commit.sh includes biome check --staged gate             */
/* ------------------------------------------------------------------ */

test('pre-commit.sh — biome check --staged gate', () => {
  const content = readFileSync(`${ROOT}/scripts/hooks/pre-commit.sh`, 'utf8');
  assert.ok(
    content.includes('biome check --staged'),
    'pre-commit.sh must run "biome check --staged" after PATH bootstrap',
  );
});

/* ------------------------------------------------------------------ */
/*  15 — pre-commit.sh passes .trufflehogignore to TruffleHog         */
/* ------------------------------------------------------------------ */

test('pre-commit.sh — passes .trufflehogignore to TruffleHog', () => {
  const content = readFileSync(`${ROOT}/scripts/hooks/pre-commit.sh`, 'utf8');
  assert.ok(
    content.includes('.trufflehogignore'),
    'pre-commit.sh must pass .trufflehogignore to TruffleHog',
  );
});

/* ------------------------------------------------------------------ */
/*  16 — collect-staged.sh preserves nested paths                   */
/* ------------------------------------------------------------------ */

test('collect-staged.sh — preserves nested directory structure', () => {
  const fs = require('node:fs');
  const relA = 'scripts/hooks/a/fixed.txt';
  const relB = 'scripts/hooks/b/fixed.txt';
  const dest = `${ROOT}/scripts/hooks/.tmp-collect-test-dest`;

  try {
    fs.mkdirSync(`${ROOT}/scripts/hooks/a`, { recursive: true });
    fs.mkdirSync(`${ROOT}/scripts/hooks/b`, { recursive: true });
    fs.writeFileSync(`${ROOT}/${relA}`, 'content-a');
    fs.writeFileSync(`${ROOT}/${relB}`, 'content-b');

    const r = spawnSync(
      'bash',
      [
        '-c',
        `
      source scripts/hooks/collect-staged.sh
      printf '%s\\0' '${relA}' '${relB}' | collect_staged '${dest}'
    `,
      ],
      {
        cwd: ROOT,
        encoding: 'utf8',
        stdio: ['inherit', 'pipe', 'pipe'],
      },
    );
    assert.equal(r.status, 0, `collect_staged failed: ${r.stderr ?? r.stdout ?? ''}`);

    const aExists = existsSync(`${dest}/scripts/hooks/a/fixed.txt`);
    const bExists = existsSync(`${dest}/scripts/hooks/b/fixed.txt`);
    assert.ok(aExists, 'scripts/hooks/a/fixed.txt must exist in destination');
    assert.ok(bExists, 'scripts/hooks/b/fixed.txt must exist in destination');
  } finally {
    fs.rmSync(`${ROOT}/scripts/hooks/a`, { recursive: true, force: true });
    fs.rmSync(`${ROOT}/scripts/hooks/b`, { recursive: true, force: true });
    fs.rmSync(dest, { recursive: true, force: true });
  }
});

/* ------------------------------------------------------------------ */
/*  17 — Biome gate: decision predicate (no eval, no magic string)     */
/*                                                                    */
/*  Regression: the old gate used eval + matched on Biome's error     */
/*  message text, so any file producing *only* warnings would block    */
/*  the commit.  The gate must let Biome's own exit code decide.      */
/* ------------------------------------------------------------------ */

test('Biome gate — uses exit code, not eval or message matching', () => {
  const content = readFileSync(`${ROOT}/scripts/hooks/pre-commit.sh`, 'utf8');
  assert.ok(!content.includes('eval "'), 'Biome gate must not use eval');
  assert.ok(
    content.includes('git diff --cached --name-only --diff-filter=ACM | grep'),
    'Biome gate must filter staged files by extension before running',
  );
  // No executable grep for "No files were processed"
  const lines = content.split('\n');
  const codeLines = lines.filter((l) => {
    const trimmed = l.trim();
    return trimmed.startsWith('#') === false && trimmed !== '';
  });
  const hasMagicStringGrep = codeLines.some(
    (l) => l.includes('grep') && l.includes('No files were processed'),
  );
  assert.ok(
    !hasMagicStringGrep,
    'Biome gate must not grep for "No files were processed" in executable code',
  );
});

/* ------------------------------------------------------------------ */
/*  18 — TruffleHog: NUL-delimited transport (-z flag)                 */
/* ------------------------------------------------------------------ */

test('TruffleHog — uses git diff -z for safe filename transport', () => {
  const content = readFileSync(`${ROOT}/scripts/hooks/pre-commit.sh`, 'utf8');
  assert.ok(
    content.includes('-z') && content.includes('git diff --cached --name-only'),
    'TruffleHog must use git diff -z for NUL-delimited filename transport',
  );
});

/* ------------------------------------------------------------------ */
/*  19 — pre-commit.sh wires in the supply-chain freshness gate       */
/* ------------------------------------------------------------------ */

test('pre-commit.sh — supply-chain freshness gate wiring', () => {
  const content = readFileSync(`${ROOT}/scripts/hooks/pre-commit.sh`, 'utf8');
  assert.ok(
    content.includes('check-new-deps.mjs'),
    'pre-commit.sh must run scripts/hooks/check-new-deps.mjs (supply-chain freshness gate)',
  );
});
