/**
 * Tests for the ECC-adapted guard rules (`.pi/extensions/hooks-guard/ecc-adapted-rules.ts`).
 *
 * Three enforcement patterns ported from ECC's Claude Code hooks
 * (config-protection, block-no-verify, gateguard-fact-force destructive subset),
 * reimplemented against the CryptoDuels extension API with zero ECC code or
 * dependencies (ADR-0020 policy: port the pattern, not the code).
 *
 * Run via `pnpm test:hooks`.
 */
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import {
  findBlockedConfigPath,
  findGitHookBypass,
  findUngatedDestructive,
} from './ecc-adapted-rules.ts';

/* ------------------------------------------------------------------ */
/*  config-guard — lint/format configs are never agent-edited          */
/* ------------------------------------------------------------------ */

describe('findBlockedConfigPath', () => {
  test('eslint config variants are blocked', () => {
    assert.notEqual(findBlockedConfigPath('.eslintrc'), undefined);
    assert.notEqual(findBlockedConfigPath('.eslintrc.js'), undefined);
    assert.notEqual(findBlockedConfigPath('.eslintrc.json'), undefined);
    assert.notEqual(findBlockedConfigPath('.eslintrc.cjs'), undefined);
    assert.notEqual(findBlockedConfigPath('eslint.config.js'), undefined);
    assert.notEqual(findBlockedConfigPath('eslint.config.mjs'), undefined);
    assert.notEqual(findBlockedConfigPath('eslint.config.ts'), undefined);
    assert.notEqual(findBlockedConfigPath('apps/web/eslint.config.mjs'), undefined);
    assert.notEqual(findBlockedConfigPath('Y:\\cryptoduels\\eslint.config.js'), undefined);
  });

  test('prettier, stylelint, commitlint and oxlint configs are blocked', () => {
    assert.notEqual(findBlockedConfigPath('.prettierrc'), undefined);
    assert.notEqual(findBlockedConfigPath('.prettierrc.json'), undefined);
    assert.notEqual(findBlockedConfigPath('prettier.config.cjs'), undefined);
    assert.notEqual(findBlockedConfigPath('.stylelintrc'), undefined);
    assert.notEqual(findBlockedConfigPath('stylelint.config.mjs'), undefined);
    assert.notEqual(findBlockedConfigPath('commitlint.config.js'), undefined);
    assert.notEqual(findBlockedConfigPath('oxlint.config.json'), undefined);
    assert.notEqual(findBlockedConfigPath('apps/web/.prettierrc.toml'), undefined);
  });

  test('documents and ordinary source stay writable', () => {
    assert.equal(findBlockedConfigPath('docs/eslint-guide.md'), undefined);
    assert.equal(
      findBlockedConfigPath('docs/adr/0020-external-skill-upstream-adoption.md'),
      undefined,
    );
    assert.equal(findBlockedConfigPath('apps/worker/src/index.ts'), undefined);
    assert.equal(findBlockedConfigPath('package.json'), undefined);
    assert.equal(findBlockedConfigPath('.pi/extensions/hooks-guard/index.ts'), undefined);
  });

  test('config-like names embedded in other words do not match', () => {
    // "my.eslintrc-backup.old" is not an active config; basename regex must be
    // anchored, not a substring scan.
    assert.equal(findBlockedConfigPath('archive/my-eslint-config.ts'), undefined);
  });
});

/* ------------------------------------------------------------------ */
/*  no-verify-guard — git hooks are never bypassed                     */
/* ------------------------------------------------------------------ */

describe('findGitHookBypass', () => {
  test('--no-verify is blocked on commit and merge', () => {
    assert.notEqual(findGitHookBypass('git commit --no-verify -m "feat: x"'), undefined);
    assert.notEqual(findGitHookBypass('git merge --no-verify origin/main'), undefined);
    assert.notEqual(findGitHookBypass('git commit --no-verify=no-op'), undefined);
  });

  test('core.hooksPath override is blocked (separated and attached -c)', () => {
    assert.notEqual(findGitHookBypass('git -c core.hooksPath=/dev/null commit -m "x"'), undefined);
    assert.notEqual(findGitHookBypass('git -ccore.hooksPath=/dev/null commit -m "x"'), undefined);
  });

  test('chained bypass through && is blocked by the segment splitter upstream', () => {
    // The caller splits segments before dispatching; this pure function still
    // handles a whole-line input defensively.
    assert.notEqual(findGitHookBypass('pnpm build && git commit --no-verify -m "x"'), undefined);
  });

  test('ordinary git commands stay allowed', () => {
    assert.equal(findGitHookBypass('git commit -m "feat: x"'), undefined);
    assert.equal(findGitHookBypass('git status'), undefined);
    assert.equal(findGitHookBypass('git config user.name "a"'), undefined);
    assert.equal(findGitHookBypass('git commit --no- '), undefined); // different flag
  });
});

/* ------------------------------------------------------------------ */
/*  evidence-gate — destructive bash demands prior reads               */
/* ------------------------------------------------------------------ */

describe('findUngatedDestructive', () => {
  test('rm -rf of an unread source path is blocked', () => {
    assert.notEqual(findUngatedDestructive('rm -rf src/legacy', []), undefined);
    assert.notEqual(findUngatedDestructive('rm -rf apps/worker/src/old', []), undefined);
  });

  test('rm -rf is allowed when a read covered the target (file or directory)', () => {
    assert.equal(findUngatedDestructive('rm -rf src/legacy', ['src/legacy/index.ts']), undefined);
    assert.equal(findUngatedDestructive('rm -rf src/legacy/deep/x', ['src/legacy']), undefined);
    // Absolute Windows path normalizes to the same segments.
    assert.equal(
      findUngatedDestructive('rm -rf src/legacy', ['Y:\\cryptoduels\\src\\legacy\\a.ts']),
      undefined,
    );
  });

  test('generated output directories are regenerable and stay ungated', () => {
    assert.equal(findUngatedDestructive('rm -rf node_modules', []), undefined);
    assert.equal(findUngatedDestructive('rm -rf apps/web/.next', []), undefined);
    assert.equal(findUngatedDestructive('rm -rf packages/shared/dist', []), undefined);
    assert.equal(
      findUngatedDestructive('rm -rf contracts/artifacts contracts/cache', []),
      undefined,
    );
    assert.equal(findUngatedDestructive('rm -rf .turbo coverage', []), undefined);
  });

  test('plain rm of an unread file is blocked; a prior read opens it', () => {
    assert.notEqual(findUngatedDestructive('rm src/dead.ts', []), undefined);
    assert.equal(findUngatedDestructive('rm src/dead.ts', ['src/dead.ts']), undefined);
  });

  test('git reset --hard and git clean -f are repo-wide: any session read opens them', () => {
    assert.notEqual(findUngatedDestructive('git reset --hard', []), undefined);
    assert.notEqual(findUngatedDestructive('git clean -fdx', []), undefined);
    assert.equal(
      findUngatedDestructive('git reset --hard', ['apps/worker/src/index.ts']),
      undefined,
    );
    assert.equal(findUngatedDestructive('git clean -fd', ['docs/adr/0020-x.md']), undefined);
  });

  test('git checkout/restore discarding unread paths is blocked', () => {
    assert.notEqual(findUngatedDestructive('git checkout -- src/a.ts', []), undefined);
    assert.notEqual(
      findUngatedDestructive('git restore src/a.ts src/b.ts', ['src/b.ts']),
      undefined,
    );
    assert.equal(findUngatedDestructive('git checkout -- src/a.ts', ['src/a.ts']), undefined);
    assert.equal(
      findUngatedDestructive('git restore src/a.ts src/b.ts', ['src/a.ts', 'src/b.ts']),
      undefined,
    );
  });

  test('whole-tree discard forms require a session read', () => {
    assert.notEqual(findUngatedDestructive('git checkout -- .', []), undefined);
    assert.notEqual(findUngatedDestructive('git restore .', []), undefined);
    assert.equal(findUngatedDestructive('git checkout -- .', ['README.md']), undefined);
  });

  test('read-only and ordinary commands are never gated', () => {
    assert.equal(findUngatedDestructive('git status', []), undefined);
    assert.equal(findUngatedDestructive('pnpm build', []), undefined);
    assert.equal(findUngatedDestructive('git add src/dead.ts', []), undefined);
    assert.equal(findUngatedDestructive('git commit -m "x"', []), undefined);
    assert.equal(findUngatedDestructive('mkdir -p src/new', []), undefined);
  });

  test('flags are not mistaken for targets', () => {
    // `rm -rf -- src/legacy` uses -- to end flags; target must still gate.
    assert.notEqual(findUngatedDestructive('rm -rf -- src/legacy', []), undefined);
  });
});
