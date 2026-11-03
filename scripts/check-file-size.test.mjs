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

import assert from 'node:assert/strict';
import { execSync, spawnSync } from 'node:child_process';
import { describe, it } from 'node:test';
import {
  EXCLUDED_PATTERNS,
  evaluateFile,
  getThreshold,
  isExcluded,
  isSkillDoc,
  MAX_LOC,
  META_SKILLS,
  parsePrePushStdin,
  SKILL_DOC_MAX_LOC,
  skillDirName,
} from './check-file-size.mjs';
import { PIPELINE_SKILLS } from './skills/validate-skills.mjs';

describe('check-file-size — constants', () => {
  it('MAX_LOC matches the CLAUDE.md convention (400)', () => {
    // Regression guard — silent drift on this constant rewrites a project
    // convention and we want a test failure to surface the change.
    assert.equal(MAX_LOC, 400);
  });

  it('SKILL_DOC_MAX_LOC matches the learn/skill-creator convention (500)', () => {
    assert.equal(SKILL_DOC_MAX_LOC, 500);
  });

  it('EXCLUDED_PATTERNS is a frozen array of RegExp', () => {
    assert.ok(Array.isArray(EXCLUDED_PATTERNS));
    for (const re of EXCLUDED_PATTERNS) {
      assert.ok(re instanceof RegExp, `expected RegExp, got ${typeof re}`);
    }
  });

  it('META_SKILLS is a frozen array derived from PIPELINE_SKILLS (single source of truth)', () => {
    assert.ok(Array.isArray(META_SKILLS));
    assert.ok(META_SKILLS.length > 0);
    assert.ok(META_SKILLS.includes('enterprise-review'));
    assert.ok(META_SKILLS.includes('enforce-skills'));
    // Verify it is derived from the canonical PIPELINE_SKILLS set.
    const canonical = [...PIPELINE_SKILLS];
    assert.deepEqual([...META_SKILLS].sort(), canonical.sort());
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
    assert.equal(isExcluded('contracts/deployments/saigon/CryptoDuelsVault.json'), true);
  });

  it('exempts plain .md outside .pi/skills/', () => {
    assert.equal(isExcluded('docs/compliance.md'), true);
    assert.equal(isExcluded('README.md'), true);
    assert.equal(isExcluded('docs/runbooks/vrf-callback-stuck.md'), true);
  });

  it('exempts .mdx outside .pi/skills/', () => {
    assert.equal(isExcluded('apps/web/content/guide.mdx'), true);
  });

  it('does NOT exempt SKILL.md under .pi/skills/', () => {
    assert.equal(isExcluded('.pi/skills/clean-code/SKILL.md'), false);
    assert.equal(isExcluded('.pi/skills/zod-4/SKILL.md'), false);
  });
});

describe('check-file-size — isSkillDoc', () => {
  it('recognises .pi/skills/<dir>/SKILL.md', () => {
    assert.equal(isSkillDoc('.pi/skills/clean-code/SKILL.md'), true);
    assert.equal(isSkillDoc('.pi/skills/zod-4/SKILL.md'), true);
  });

  it('recognises .pi/skills/<dir>/SKILL.mdx', () => {
    assert.equal(isSkillDoc('.pi/skills/clean-code/SKILL.mdx'), true);
  });

  it('rejects paths outside .pi/skills/', () => {
    assert.equal(isSkillDoc('docs/skills/SKILL.md'), false);
    assert.equal(isSkillDoc('SKILL.md'), false);
  });

  it('rejects non-SKILL.md files under .pi/skills/', () => {
    assert.equal(isSkillDoc('.pi/skills/clean-code/references/rules.yaml'), false);
  });
});

describe('check-file-size — skillDirName', () => {
  it('extracts directory name from skill doc path', () => {
    assert.equal(skillDirName('.pi/skills/clean-code/SKILL.md'), 'clean-code');
    assert.equal(skillDirName('.pi/skills/zod-4/SKILL.md'), 'zod-4');
  });

  it('returns null for non-skill paths', () => {
    assert.equal(skillDirName('docs/SKILL.md'), null);
    assert.equal(skillDirName('.pi/skills/clean-code/references/rules.yaml'), null);
  });
});

describe('check-file-size — getThreshold', () => {
  it('returns Infinity for meta/pipeline skill docs', () => {
    assert.equal(getThreshold('.pi/skills/enterprise-review/SKILL.md'), Infinity);
    assert.equal(getThreshold('.pi/skills/enforce-skills/SKILL.md'), Infinity);
  });

  it('returns 500 for knowledge skill docs', () => {
    assert.equal(getThreshold('.pi/skills/clean-code/SKILL.md'), SKILL_DOC_MAX_LOC);
    assert.equal(getThreshold('.pi/skills/zod-4/SKILL.md'), SKILL_DOC_MAX_LOC);
  });

  it('returns 400 for regular code files', () => {
    assert.equal(getThreshold('apps/worker/src/index.ts'), MAX_LOC);
    assert.equal(getThreshold('packages/shared/src/types.ts'), MAX_LOC);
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

describe('check-file-size — SKILL.md threshold (500)', () => {
  it('flags SKILL.md crossing 500 lines', () => {
    const r = evaluateFile({
      filePath: '.pi/skills/clean-code/SKILL.md',
      currentLoc: 501,
      baselineLoc: null,
    });
    assert.equal(r.status, 'crossed-threshold');
  });

  it('does NOT flag SKILL.md at 480 lines', () => {
    const r = evaluateFile({
      filePath: '.pi/skills/clean-code/SKILL.md',
      currentLoc: 480,
      baselineLoc: null,
    });
    assert.equal(r.status, 'ok');
  });

  it('does NOT flag a meta/pipeline SKILL.md at 856 lines', () => {
    const r = evaluateFile({
      filePath: '.pi/skills/enterprise-review/SKILL.md',
      currentLoc: 856,
      baselineLoc: null,
    });
    assert.equal(r.status, 'ok');
  });

  it('does NOT flag a plain .md at 900 lines (excluded)', () => {
    const r = evaluateFile({
      filePath: 'docs/compliance.md',
      currentLoc: 900,
      baselineLoc: null,
    });
    assert.equal(r.status, 'excluded');
  });

  it('flags SKILL.md crossing from 499 to 501', () => {
    const r = evaluateFile({
      filePath: '.pi/skills/clean-code/SKILL.md',
      currentLoc: 501,
      baselineLoc: 499,
    });
    assert.equal(r.status, 'crossed-threshold');
  });

  it('returns over-but-not-crossed for SKILL.md already over 500', () => {
    const r = evaluateFile({
      filePath: '.pi/skills/clean-code/SKILL.md',
      currentLoc: 600,
      baselineLoc: 550,
    });
    assert.equal(r.status, 'over-but-not-crossed');
  });

  it('meta/pipeline SKILL.md over 500 is ok even with baseline under 500', () => {
    const r = evaluateFile({
      filePath: '.pi/skills/enterprise-review/SKILL.md',
      currentLoc: 856,
      baselineLoc: 400,
    });
    assert.equal(r.status, 'ok');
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

describe('check-file-size — isExcluded: test infrastructure', () => {
  // GGA-rules.md and the clean-code skill both exempt test infrastructure by
  // name. These patterns are what makes that sentence true in code.
  it('exempts the worker test-support directory', () => {
    assert.equal(isExcluded('apps/worker/test-support/mock-redis-store.ts'), true);
    assert.equal(isExcluded('apps/worker/test-support/redis-wire.ts'), true);
  });

  it('exempts the worker tests directory', () => {
    assert.equal(isExcluded('apps/worker/tests/bdd-helpers.ts'), true);
  });

  it('exempts repo-root scripts, as GGA-rules.md and clean-code declare', () => {
    assert.equal(isExcluded('scripts/check-file-size.mjs'), true);
    assert.equal(isExcluded('scripts/hooks/pre-push.sh'), true);
    // Anchored to the repo root: a workspace-level scripts/ dir is shipped
    // code and stays capped.
    assert.equal(isExcluded('apps/worker/src/scripts/thing.ts'), false);
  });

  it('does not exempt a lookalike prefix', () => {
    assert.equal(isExcluded('apps/worker/test-support-extra/thing.ts'), false);
    assert.equal(isExcluded('apps/worker/tests-legacy/thing.ts'), false);
  });
});

describe('check-file-size — a gate that could not measure says so', () => {
  it('UNM.1 — a missing baseline ref is legitimate; an unreadable one is not', async () => {
    const { refExists } = await import('./file-size-baseline.mjs');
    // A brand-new branch has no origin/main to compare against, and that is fine.
    // A ref that DOES resolve but whose blobs cannot be read is a broken gate, and
    // before this change both cases looked identical: silent, and reported as a pass.
    assert.equal(refExists('origin/main'), true);
    assert.equal(refExists('refs/heads/does-not-exist-' + Date.now()), false);
  });

  it('UNM.2 — a full-tree batch is measured, not truncated', async () => {
    const { batchLocAtSha, filesInRef } = await import('./file-size-baseline.mjs');
    // The bug this pins: spawnSync caps stdout at 1 MB by default. A real push
    // measures ~1,800 files, git emits ~15 MB of blob content, the child is
    // SIGTERM-ed mid-stream and every later path parses as undefined. The caller
    // read undefined as "not null, so fine" and skipped it. One file here is not
    // enough to reproduce it; the whole tree is.
    const paths = filesInRef('HEAD').filter((f) => /^(apps|packages|contracts|scripts)\//.test(f));
    assert.ok(paths.length > 1000, `expected a large tree, got ${paths.length} files`);
    const result = batchLocAtSha('HEAD', paths);
    assert.equal(result.measurementFailed, undefined);
    const unmeasured = paths.filter((f) => typeof result.get(f) !== 'number');
    assert.deepEqual(
      unmeasured,
      [],
      `${unmeasured.length} of ${paths.length} paths were never measured`,
    );
  });

  it('UNM.3 — a real ref measures every path it is given', async () => {
    const { batchLocAtSha } = await import('./file-size-baseline.mjs');
    const paths = ['package.json', 'apps/worker/src/logger.ts'];
    const result = batchLocAtSha('HEAD', paths);
    assert.equal(result.measurementFailed, undefined);
    for (const path of paths) {
      assert.equal(typeof result.get(path), 'number', path + ' was not measured');
    }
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
      timeout: 30_000,
    });
    return { stdout: result.stdout, stderr: result.stderr, status: result.status };
  }

  it('INT.1 — empty piped stdin exits 0 silently (no fallback to origin/main)', () => {
    const { stdout, stderr, status } = runWithStdin('');
    assert.equal(status, 0);
    assert.equal(stdout, '');
    assert.equal(stderr, '');
  });

  it('INT.2 — new-branch protocol uses the remote head as baseline and does not block on inherited violations', () => {
    // Simulate a new-branch push: localSha is a real commit, remoteSha is
    // 40 zeros (branch does not exist remotely yet). The differential baseline
    // means files already over the limit in origin/main are
    // over-but-not-crossed, not crossed-threshold, so a new branch is not
    // blocked by inherited violations.
    //
    // This test used to assert `stderr === ''`. That assertion encoded the
    // defect: those violations were invisible as well as non-blocking, so a
    // file at 431 lines was never mentioned anywhere. The contract is "reported
    // and not blocking", which is what is asserted now.
    const localSha = execSync('git rev-parse HEAD', { encoding: 'utf8' }).trim();
    const line = `refs/heads/test ${localSha} refs/heads/test ${'0'.repeat(40)}\n`;
    const { stderr, status } = runWithStdin(line);
    assert.equal(status, 0);
    assert.doesNotMatch(stderr, /BLOCKED/);
    assert.match(stderr, /file\(s\) were already over their limit/);
  });

  // These fixtures are real files, so they must be re-checked whenever those
  // files change size. The previous pair (message.ts over, game-manager.ts
  // under) silently inverted when one was split and the other grew past 400.
  it('INT.3 — manual mode with over-threshold prod file BLOCKS (fail-hard)', () => {
    const { stderr, status } = runWithStdin('', ['apps/worker/src/games/pong/game-manager.ts']);
    assert.equal(status, 1);
    assert.match(stderr, /F3-G7 file-size gate/);
    assert.match(stderr, /game-manager\.ts: \d+ LoC/);
  });

  it('INT.4 — manual mode with under-threshold file emits nothing', () => {
    const { stdout, stderr, status } = runWithStdin('', ['apps/worker/src/games/pong/resolver.ts']);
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
