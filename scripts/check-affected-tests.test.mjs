/**
 * Tests for scripts/check-affected-tests.mjs — affected-tests gate.
 *
 * Pure-decision tests first (as established by check-file-size.test.mjs),
 * then a thin integration check for the CLI.
 *
 * Why pure-function tests first: the git plumbing (stdin protocol, diff
 * listing, fallback to origin/main) is shell-shaped and fragile on Git Bash
 * for Windows. We test the decision layer exhaustively so the shell layer
 * can stay minimal and obvious.
 */

import assert from 'node:assert/strict';
import { execSync, spawnSync } from 'node:child_process';
import { describe, it } from 'node:test';
import {
  buildPlan,
  classifyChangedFiles,
  fullSuiteCommand,
  isNoTestsFound,
  parsePrePushStdin,
} from './check-affected-tests.mjs';

// ===========================================================================
// parsePrePushStdin
// ===========================================================================

describe('parsePrePushStdin', () => {
  it('parses one valid line', () => {
    const stdin =
      'refs/heads/feature/x abc123def4567890abc123def4567890abc12345 refs/heads/feature/x def4567890abc123def4567890abc123def45678\n';
    const refs = parsePrePushStdin(stdin);
    assert.equal(refs.length, 1);
    assert.equal(refs[0].localRef, 'refs/heads/feature/x');
    assert.equal(refs[0].localSha, 'abc123def4567890abc123def4567890abc12345');
    assert.equal(refs[0].remoteRef, 'refs/heads/feature/x');
    assert.equal(refs[0].remoteSha, 'def4567890abc123def4567890abc123def45678');
    assert.equal(refs[0].isNewBranch, false);
    assert.equal(refs[0].isDelete, false);
  });

  it('handles multiple refs', () => {
    const stdin =
      'refs/heads/a aaa…aaa refs/heads/a bbb…bbb\n' + 'refs/heads/b ccc…ccc refs/heads/b ddd…ddd\n';
    const refs = parsePrePushStdin(stdin);
    assert.equal(refs.length, 2);
  });

  it('detects new branch (all-zeros remote sha)', () => {
    const stdin =
      'refs/heads/new abc123def4567890abc123def4567890abc12345 refs/heads/new 0000000000000000000000000000000000000000\n';
    const refs = parsePrePushStdin(stdin);
    assert.equal(refs.length, 1);
    assert.ok(refs[0].isNewBranch);
  });

  it('detects delete (all-zeros local sha)', () => {
    const stdin =
      'refs/heads/dead 0000000000000000000000000000000000000000 refs/heads/dead abc123def4567890abc123def4567890abc123def45678\n';
    const refs = parsePrePushStdin(stdin);
    assert.equal(refs.length, 1);
    assert.ok(refs[0].isDelete);
  });

  it('ignores blank lines', () => {
    const stdin = '\nrefs/heads/a aaa…aaa refs/heads/a bbb…bbb\n\n';
    const refs = parsePrePushStdin(stdin);
    assert.equal(refs.length, 1);
  });

  it('returns empty array for empty stdin', () => {
    assert.deepEqual(parsePrePushStdin(''), []);
  });

  it('returns empty array for only whitespace', () => {
    assert.deepEqual(parsePrePushStdin('   \n\n  \n'), []);
  });

  it('skips malformed lines (fewer than 4 parts)', () => {
    const stdin = 'refs/heads/a aaa\n';
    const refs = parsePrePushStdin(stdin);
    assert.equal(refs.length, 0);
  });
});

// ===========================================================================
// classifyChangedFiles
// ===========================================================================

describe('classifyChangedFiles', () => {
  it('maps apps/web/** to web', () => {
    const r = classifyChangedFiles(['apps/web/src/App.tsx']);
    assert.equal(r.web.length, 1);
    assert.equal(r.web[0], 'apps/web/src/App.tsx');
  });

  it('maps apps/worker/** to worker', () => {
    const r = classifyChangedFiles(['apps/worker/src/matchmaking.ts']);
    assert.equal(r.worker.length, 1);
  });

  it('maps packages/shared/** to shared', () => {
    const r = classifyChangedFiles(['packages/shared/src/types/duel.ts']);
    assert.equal(r.shared.length, 1);
  });

  it('maps contracts/** to contracts', () => {
    const r = classifyChangedFiles(['contracts/contracts/CryptoDuelsVault.sol']);
    assert.equal(r.contracts.length, 1);
  });

  it('maps test files to their package', () => {
    const r = classifyChangedFiles([
      'apps/web/src/games/chess/ChessGame.test.tsx',
      'apps/worker/src/matchmaking.test.ts',
      'packages/shared/src/types/duel.test.ts',
      'contracts/Calculator.test.ts',
    ]);
    assert.equal(r.web.length, 1);
    assert.equal(r.worker.length, 1);
    assert.equal(r.shared.length, 1);
    assert.equal(r.contracts.length, 1);
  });

  it('puts docs in ignored', () => {
    const r = classifyChangedFiles(['docs/HOOKS-INVENTORY.md', 'docs/runbooks/ci-runners.md']);
    assert.equal(r.ignored.length, 2);
  });

  it('puts .github paths in ignored', () => {
    const r = classifyChangedFiles(['.github/workflows/type-check.yml']);
    assert.equal(r.ignored.length, 1);
  });

  it('puts .pi/skills paths in ignored', () => {
    const r = classifyChangedFiles(['.pi/skills/clean-code/SKILL.md']);
    assert.equal(r.ignored.length, 1);
  });

  it('puts .md files in ignored (only top-level .mds, not under app/prefix)', () => {
    // README.md and CONTRIBUTING.md match the .md regex and are ignored.
    // apps/web/README.md and packages/shared/README.md match the prefix
    // map first (web/shared), so they land in their package bucket, not ignored.
    const r = classifyChangedFiles([
      'README.md',
      'CONTRIBUTING.md',
      'CHANGELOG.md',
      '.github/workflows/ci.md',
    ]);
    assert.equal(r.ignored.length, 4);
  });

  it('puts multiple files in correct buckets', () => {
    const files = [
      'apps/web/src/App.tsx',
      'apps/worker/src/index.ts',
      'packages/shared/src/types/duel.ts',
      'contracts/contracts/GameResolver.sol',
      'docs/guide.md',
      '.github/workflows/ci.yml',
    ];
    const r = classifyChangedFiles(files);
    assert.equal(r.web.length, 1);
    assert.equal(r.worker.length, 1);
    assert.equal(r.shared.length, 1);
    assert.equal(r.contracts.length, 1);
    assert.equal(r.ignored.length, 2);
  });
});

// ===========================================================================
// buildPlan
// ===========================================================================

describe('fullSuiteCommand', () => {
  it('contracts → the hardhat suite', () => {
    assert.deepEqual(fullSuiteCommand('contracts'), ['pnpm', 'exec', 'hardhat', 'test']);
  });

  it('every planned command avoids npx (ENOENT on Windows: npx is npx.cmd)', () => {
    // Regression guard: the contracts step used `npx --no-install`, which
    // execFileSync cannot spawn on Windows because there is no shell to resolve
    // the .cmd shim. The gate then failed instantly with a misleading "FAIL" and
    // blocked the push. Every command must be spawnable as a real executable.
    const plan = buildPlan({
      web: ['apps/web/src/a.ts'],
      worker: ['apps/worker/src/b.ts'],
      shared: ['packages/shared/src/c.ts'],
      contracts: ['contracts/contracts/D.sol'],
      ignored: [],
    });
    assert.ok(plan.length > 0, 'expected a non-empty plan');
    for (const step of plan) {
      assert.notEqual(
        step.command[0],
        'npx',
        `step ${step.pkg} must not spawn npx (ENOENT without a shell on Windows)`,
      );
    }
  });

  it('web / worker / shared → vitest run', () => {
    for (const pkg of ['web', 'worker', 'shared']) {
      assert.deepEqual(fullSuiteCommand(pkg), ['pnpm', 'exec', 'vitest', 'run']);
    }
  });
});

describe('buildPlan', () => {
  it('empty → empty plan', () => {
    const plan = buildPlan({ web: [], worker: [], shared: [], contracts: [], ignored: [] });
    assert.deepEqual(plan, []);
  });

  it('web-only → one step with cwd-relative paths', () => {
    const plan = buildPlan({
      web: ['apps/web/src/ws/state/game-reducer.ts'],
      worker: [],
      shared: [],
      contracts: [],
      ignored: [],
    });
    assert.equal(plan.length, 1);
    assert.equal(plan[0].pkg, 'web');
    assert.ok(plan[0].command.includes('vitest'));
    assert.ok(plan[0].command.includes('related'));
    assert.ok(plan[0].command.includes('--run'));
    // `vitest related` resolves arguments against the package cwd, so the
    // repo-root path MUST be rewritten. Passing the root-relative form used to
    // match no test at all while still exiting 0 on the escalated path.
    assert.ok(plan[0].command.includes('src/ws/state/game-reducer.ts'));
    assert.ok(
      !plan[0].command.includes('apps/web/src/ws/state/game-reducer.ts'),
      'root-relative path must not leak into a package-cwd command',
    );
    // No shared file changed → nothing shared may be injected (an earlier
    // revision passed the bare `../../packages/shared` directory).
    assert.ok(!plan[0].command.some((a) => a.endsWith('packages/shared')));
  });

  it('worker-only → one step', () => {
    const plan = buildPlan({
      web: [],
      worker: ['apps/worker/src/matchmaking.ts'],
      shared: [],
      contracts: [],
      ignored: [],
    });
    assert.equal(plan.length, 1);
    assert.equal(plan[0].pkg, 'worker');
    assert.ok(plan[0].command.includes('vitest'));
    assert.ok(plan[0].command.includes('related'));
    assert.ok(plan[0].command.includes('src/matchmaking.ts'));
  });

  it('shared-only → shared step plus web and worker escalation steps', () => {
    const plan = buildPlan({
      web: [],
      worker: [],
      shared: ['packages/shared/src/types/duel.ts'],
      contracts: [],
      ignored: [],
    });
    assert.equal(plan.length, 3);
    assert.equal(plan[0].pkg, 'shared');
    assert.ok(plan[0].command.includes('vitest'));
    // Escalation: web and worker
    assert.equal(plan[1].pkg, 'web');
    assert.ok(plan[1].command.includes('vitest'));
    assert.equal(plan[2].pkg, 'worker');
    assert.ok(plan[2].command.includes('vitest'));
  });

  it('contracts-only → hardhat test step', () => {
    const plan = buildPlan({
      web: [],
      worker: [],
      shared: [],
      contracts: ['contracts/contracts/CryptoDuelsVault.sol'],
      ignored: [],
    });
    assert.equal(plan.length, 1);
    assert.equal(plan[0].pkg, 'contracts');
    assert.ok(plan[0].command.includes('hardhat'));
    assert.ok(plan[0].command.includes('test'));
  });

  it('multi-package → steps in order: contracts, shared, web, worker', () => {
    const plan = buildPlan({
      web: ['apps/web/src/App.tsx'],
      worker: ['apps/worker/src/index.ts'],
      shared: ['packages/shared/src/types/duel.ts'],
      contracts: ['contracts/contracts/GameResolver.sol'],
      ignored: [],
    });
    // contracts first, then shared (with escalations), then web, then worker
    const pkgs = plan.map((s) => s.pkg);
    assert.ok(pkgs.indexOf('contracts') < pkgs.indexOf('shared'));
    assert.ok(pkgs.indexOf('shared') < pkgs.indexOf('web'));
    assert.ok(pkgs.indexOf('web') < pkgs.indexOf('worker'));
  });
});

// ===========================================================================
// isNoTestsFound
// ===========================================================================

describe('isNoTestsFound', () => {
  it('matches the real Vitest 5 message, which exits with code 0', () => {
    // Regression guard: the gate used to run with `stdio: 'inherit'`, so this
    // text never reached the decision and a changed package could end the gate
    // PASSing with zero tests executed.
    assert.equal(
      isNoTestsFound('No test files found, exiting with code 0\ninclude: src/**/*.test.ts'),
      true,
    );
  });

  it('is safe on undefined and empty output', () => {
    assert.equal(isNoTestsFound(undefined), false);
    assert.equal(isNoTestsFound(''), false);
  });

  it('detects "No test files found"', () => {
    assert.ok(
      isNoTestsFound(
        'TestFilesNotFound\nNo test files found. Paths available to run with --include:',
      ),
    );
  });

  it('detects it in stderr output', () => {
    assert.ok(isNoTestsFound('watching...\nNo test files found'));
  });

  it('returns false when vitest finds tests', () => {
    assert.equal(isNoTestsFound('✓ src/game.test.ts (5 tests) 12ms'), false);
  });

  it('returns false for unrelated messages', () => {
    assert.equal(isNoTestsFound('running 2 tests'), false);
  });

  it('returns false for "No tests found" with different casing', () => {
    // vitest uses exact "No test files found" — this should NOT match
    assert.equal(isNoTestsFound('no test files found.'), false);
  });
});

// ===========================================================================
// Integration: CLI dry-run
// ===========================================================================

describe('check-affected-tests — integration', () => {
  const WORK_DIR = process.cwd();

  function runCli(extraArgs = [], input = undefined) {
    const result = spawnSync('node', ['scripts/check-affected-tests.mjs', ...extraArgs], {
      encoding: 'utf8',
      cwd: WORK_DIR,
      timeout: 30_000,
      ...(input === undefined ? {} : { input }),
    });
    return {
      stdout: result.stdout ?? '',
      stderr: result.stderr ?? '',
      status: result.status ?? -1,
    };
  }

  it('INT.4 — empty stdin (pre-push mode) exits 0 and verifies nothing', () => {
    // Regression guard for the readSync(0) crash: that call shape threw a
    // TypeError, node exited non-zero, and pre-push.sh reported a bogus test
    // failure — blocking every push instead of failing open.
    const { status, stdout, stderr } = runCli([], '');
    assert.equal(status, 0, `expected exit 0, got ${status}: ${stderr}`);
    assert.ok(/nothing to verify/i.test(stdout), `expected "nothing to verify", got: ${stdout}`);
  });

  it('INT.5 — a real pre-push stdin line does not crash the gate', () => {
    const head = execSync('git rev-parse HEAD', { cwd: WORK_DIR, encoding: 'utf8' }).trim();
    const prev = execSync('git rev-parse HEAD~1', { cwd: WORK_DIR, encoding: 'utf8' }).trim();
    const stdin = `refs/heads/main ${head} refs/heads/main ${prev}\n`;
    const { status, stdout, stderr } = runCli(['--dry-run'], stdin);
    assert.equal(status, 0, `expected exit 0, got ${status}: ${stderr}`);
    assert.ok(
      stdout.includes('Affected-tests plan') || /nothing to verify/i.test(stdout),
      `expected a plan or "nothing to verify", got: ${stdout}`,
    );
  });

  it('INT.1 — dry-run with range HEAD~1..HEAD exits 0', () => {
    const { status, stdout } = runCli(['--dry-run', '--range', 'HEAD~1..HEAD']);
    assert.equal(status, 0);
    // Either parseable plan or "nothing to verify"
    assert.ok(
      stdout.includes('Affected-tests plan') || stdout.includes('Nothing to verify'),
      `Expected plan or "nothing to verify", got: ${stdout}`,
    );
  });

  it('INT.2 — empty stdin (no args) exits 0 with "nothing to verify"', () => {
    // The previous version of this test was empty, with a comment claiming
    // spawnSync cannot pipe stdin. It can: the `input` option does exactly that,
    // and runCli already forwards it. An empty test that always passes is the
    // exact failure mode this suite exists to catch.
    const { status, stdout, stderr } = runCli([], '');

    assert.equal(status, 0);
    assert.equal(stdout.trim(), 'Nothing to verify (no source files affected).');
    assert.equal(stderr, '');
  });

  it('INT.3 — dry-run with --files prints plan', () => {
    const { status, stdout } = runCli(['--dry-run', '--files', 'apps/web/src/App.tsx']);
    assert.equal(status, 0);
    assert.ok(stdout.includes('[web]'));
  });
});
