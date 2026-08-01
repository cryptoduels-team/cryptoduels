/**
 * Tests for scripts/check-file-size.mjs (F3-G7 file size gate).
 *
 * Mirrors the testing pattern established by check-skip-todo-markers.test.mjs
 * and check-storage-on-dep-bump.test.mjs — node:test + assert + ESM imports,
 * focused on the pure decision functions (isExcluded, evaluateFile) plus a
 * thin integration check for the pre-push stdin parser.
 *
 * Why pure-function tests first: the git plumbing (stdin protocol, diff
 * listing, baseline lookup via `git show <sha>:<path>`) is shell-shaped and
 * fragile on Git Bash for Windows. We test the decision layer exhaustively
 * here so the shell layer can stay minimal and obvious.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { execSync, spawnSync } from 'node:child_process';
import {
  MAX_LOC,
  EXCLUDED_PATTERNS,
  isExcluded,
  evaluateFile,
  parsePrePushStdin,
} from './check-file-size.mjs';

describe('check-file-size — constants', () => {
  it('MAX_LOC matches the CLAUDE.md convention (400)', () => {
    // Regression guard — silent drift on this constant rewrites a project
    // convention and we want a test failure to surface the change.
    assert.equal(MAX_LOC, 400);
  });

  it('EXCLUDED_PATTERNS is a frozen array of RegExp', () => {
    assert.ok(Array.isArray(EXCLUDED_PATTERNS));
    for (const re of EXCLUDED_PATTERNS) {
      assert.ok(re instanceof RegExp, `expected RegExp, got ${typeof re}`);
    }
  });
});

describe('check-file-size — isExcluded', () => {
  it('exempts .test.ts files (director confirmed 2026-05-28)', () => {
    assert.equal(isExcluded('apps/worker/src/games/pong/game-manager.test.ts'), true);
  });

  it('exempts .test.tsx files', () => {
    assert.equal(isExcluded('apps/web/src/games/chess/ChessGame.test.tsx'), true);
  });

  it('exempts .spec.ts files', () => {
    assert.equal(isExcluded('apps/worker/src/spec.spec.ts'), true);
  });

  it('exempts .test.mjs files (script test pattern)', () => {
    assert.equal(isExcluded('scripts/check-file-size.test.mjs'), true);
  });

  it('exempts contracts/scripts/ E2E engineering scripts', () => {
    assert.equal(isExcluded('contracts/scripts/e2e-deposit-test.ts'), true);
  });

  it('exempts .stryker-tmp/ sandboxes', () => {
    assert.equal(isExcluded('apps/web/.stryker-tmp/sandbox-x/src/foo.tsx'), true);
  });

  it('exempts generated/ folders', () => {
    assert.equal(isExcluded('contracts/generated/abis/CryptoDuelsVault.d.ts'), true);
  });

  it('does NOT exempt regular production .ts files', () => {
    assert.equal(isExcluded('apps/worker/src/games/pong/game-manager.ts'), false);
  });

  it('does NOT exempt regular production .tsx files', () => {
    assert.equal(isExcluded('apps/web/src/games/higher-lower/HigherLowerAnimation.tsx'), false);
  });

  it('does NOT exempt .sol contracts', () => {
    assert.equal(isExcluded('contracts/contracts/CryptoDuelsVault.sol'), false);
  });

  it('exempts contracts/deployments/ JSON artifacts (hardhat-deploy output)', () => {
    assert.equal(
      isExcluded('contracts/deployments/saigon/CryptoDuelsVault.json'),
      true,
    );
  });
});

describe('check-file-size — evaluateFile (differential mode)', () => {
  it('returns ok when current LoC is under threshold (no baseline)', () => {
    const r = evaluateFile({ filePath: 'a.ts', currentLoc: 399, baselineLoc: null });
    assert.equal(r.status, 'ok');
  });

  it('returns ok when current LoC exactly equals threshold (boundary)', () => {
    const r = evaluateFile({ filePath: 'a.ts', currentLoc: 400, baselineLoc: null });
    assert.equal(r.status, 'ok');
  });

  it('flags crossed-threshold for a new file over the limit (no baseline)', () => {
    const r = evaluateFile({ filePath: 'a.ts', currentLoc: 401, baselineLoc: null });
    assert.equal(r.status, 'crossed-threshold');
    assert.equal(r.currentLoc, 401);
  });

  it('flags crossed-threshold when push pushes file from <= MAX to > MAX', () => {
    const r = evaluateFile({ filePath: 'a.ts', currentLoc: 405, baselineLoc: 398 });
    assert.equal(r.status, 'crossed-threshold');
  });

  it('returns over-but-not-crossed when file was already over threshold', () => {
    // Pre-existing > 400 file. No warn — differential mode.
    const r = evaluateFile({ filePath: 'a.ts', currentLoc: 500, baselineLoc: 450 });
    assert.equal(r.status, 'over-but-not-crossed');
  });

  it('returns over-but-not-crossed when file shrunk but stayed over threshold', () => {
    const r = evaluateFile({ filePath: 'a.ts', currentLoc: 450, baselineLoc: 500 });
    assert.equal(r.status, 'over-but-not-crossed');
  });

  it('returns ok when push reduced LoC below threshold', () => {
    const r = evaluateFile({ filePath: 'a.ts', currentLoc: 380, baselineLoc: 500 });
    assert.equal(r.status, 'ok');
  });

  it('marks excluded files explicitly', () => {
    const r = evaluateFile({ filePath: 'a.test.ts', currentLoc: 800, baselineLoc: null });
    assert.equal(r.status, 'excluded');
  });
});

describe('check-file-size — parsePrePushStdin', () => {
  it('parses one line: <local-ref> <local-sha> <remote-ref> <remote-sha>', () => {
    const stdin =
      'refs/heads/feature/x abc123def4567890abc123def4567890abc12345 refs/heads/feature/x def4567890abc123def4567890abc123def45678\n';
    const refs = parsePrePushStdin(stdin);
    assert.equal(refs.length, 1);
    assert.equal(refs[0].localSha, 'abc123def4567890abc123def4567890abc12345');
    assert.equal(refs[0].remoteSha, 'def4567890abc123def4567890abc123def45678');
  });

  it('handles new branch push (remote-sha is 40 zeros)', () => {
    const stdin =
      'refs/heads/feature/new abc123def4567890abc123def4567890abc12345 refs/heads/feature/new 0000000000000000000000000000000000000000\n';
    const refs = parsePrePushStdin(stdin);
    assert.equal(refs.length, 1);
    assert.equal(refs[0].isNewBranch, true);
  });

  it('handles delete push (local-sha is 40 zeros) — caller should skip those refs', () => {
    const stdin =
      'refs/heads/feature/dead 0000000000000000000000000000000000000000 refs/heads/feature/dead abc123def4567890abc123def4567890abc12345\n';
    const refs = parsePrePushStdin(stdin);
    assert.equal(refs.length, 1);
    assert.equal(refs[0].isDelete, true);
  });

  it('returns empty array when stdin is empty (manual invocation case)', () => {
    assert.deepEqual(parsePrePushStdin(''), []);
  });

  it('ignores trailing empty lines', () => {
    const stdin =
      'refs/heads/a abc123def4567890abc123def4567890abc12345 refs/heads/a def4567890abc123def4567890abc123def45678\n\n\n';
    const refs = parsePrePushStdin(stdin);
    assert.equal(refs.length, 1);
  });
});

describe('check-file-size — integration (pre-push hook plumbing)', () => {
  // Live-spawn integration: invoke the script as a child process with a
  // simulated pre-push stdin and assert on the rendered failure. Covers the
  // gap the advisor flagged — pure-function tests pass but the git-plumbing
  // path could still be silently broken (wrong stdin handling, fallback
  // triggered when it shouldn't be).
  //
  // The gate is now fail-hard: crossed-threshold files produce exit 1
  // and BLOCKED output. The differential mode prevents pre-existing
  // over-threshold files from blocking pushes that don't change them.

  function runWithStdin(stdin, extraArgs = []) {
    const result = spawnSync('node', ['scripts/check-file-size.mjs', ...extraArgs], {
      input: stdin,
      encoding: 'utf8',
    });
    return { stdout: result.stdout, stderr: result.stderr, status: result.status };
  }

  it('INT.1 — empty piped stdin exits 0 silently (no fallback to origin/main)', () => {
    const { stdout, stderr, status } = runWithStdin('');
    assert.equal(status, 0);
    assert.equal(stdout, '');
    assert.equal(stderr, '');
  });

  it('INT.2 — new-branch protocol uses remote head as baseline, stays silent on pre-existing violators (differential)', () => {
    // Simulate a new-branch push: localSha is a real commit, remoteSha is
    // 40 zeros (branch does not exist remotely yet). The differential
    // baseline fix means pre-existing files in origin/main (message.ts,
    // CryptoDuelsVault.sol) are over-but-not-crossed, not crossed-threshold,
    // so a new branch does not get blocked by inherited violations.
    const localSha = execSync('git rev-parse HEAD', { encoding: 'utf8' }).trim();
    const line = `refs/heads/test ${localSha} refs/heads/test ${'0'.repeat(40)}\n`;
    const { stderr, status } = runWithStdin(line);
    assert.equal(status, 0);
    assert.equal(stderr, '');
  });

  it('INT.3 — manual mode with over-threshold prod file BLOCKS (fail-hard)', () => {
    const { stderr, status } = runWithStdin('', [
      'packages/shared/src/types/message.ts',
    ]);
    assert.equal(status, 1);
    assert.match(stderr, /F3-G7 file-size gate/);
    assert.match(stderr, /message\.ts: \d+ LoC/);
  });

  it('INT.4 — manual mode with under-threshold file emits nothing', () => {
    const { stdout, stderr, status } = runWithStdin('', [
      'apps/worker/src/games/pong/game-manager.ts',
    ]);
    assert.equal(status, 0);
    assert.equal(stdout, '');
    assert.equal(stderr, '');
  });

  it('INT.5 — manual mode with deployment JSON is exempted (no warn)', () => {
    const { stdout, stderr, status } = runWithStdin('', [
      'contracts/deployments/saigon/CryptoDuelsVault.json',
    ]);
    assert.equal(status, 0);
    assert.equal(stdout, '');
    assert.equal(stderr, '');
  });
});