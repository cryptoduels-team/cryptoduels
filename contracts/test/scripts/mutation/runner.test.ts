import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { generateMutants } from '../../../scripts/mutation/gambit-cli.js';
import { runMutationCampaign } from '../../../scripts/mutation/mutation-runner.js';
import {
  GambitCliError,
  type Mutant,
  MutationRunnerError,
} from '../../../scripts/mutation/types.js';

/**
 * Detect Gambit availability at module load. Tests that require the real binary
 * are skipped (with a clear message) when it isn't installed — this lets the
 * full suite run on machines without the optional mutation toolchain while
 * still failing loudly in CI/dev when the runner is the unit under test.
 */
function isGambitAvailable(): boolean {
  try {
    const result = spawnSync('gambit', ['help'], { encoding: 'utf8' });
    return result.status === 0;
  } catch {
    return false;
  }
}
const GAMBIT_AVAILABLE = isGambitAvailable();
const SKIP_REASON = GAMBIT_AVAILABLE
  ? false
  : 'gambit binary not in PATH — install with: cargo install --git https://github.com/Certora/gambit.git --locked';

/**
 * E2E tests for L1 (gambit-cli) + L2 (mutation-runner).
 *
 * Strategy:
 *  - L1 tests use the REAL gambit binary against the Calculator fixture.
 *    Pre-requisite: `gambit` available in PATH (cargo install).
 *  - L2 tests use synthetic mutants on a sandbox file + fake test commands
 *    (node -e "process.exit(<code>)") to avoid spinning up Hardhat. This keeps
 *    the runner's contract decoupled from any specific test framework.
 *
 * The `Calculator.test.ts` fixture itself runs as a separate suite under
 * `pnpm hardhat test` — it is NOT consumed by these unit tests of the runner.
 */

const PROJECT_ROOT = path.resolve(import.meta.dirname, '..', '..', '..');
const GAMBIT_OUTPUT_DIR = 'gambit_out';
const GAMBIT_CONFIG = path.join(PROJECT_ROOT, 'gambit-config-fixture.json');

describe('L1 generateMutants (gambit-cli)', () => {
  it('G1 — parses Gambit output into typed Mutant[] with operator + content', {
    skip: SKIP_REASON,
  }, async () => {
    const mutants = await generateMutants({
      configPath: GAMBIT_CONFIG,
      workingDir: PROJECT_ROOT,
      outputDir: GAMBIT_OUTPUT_DIR,
    });

    assert.ok(mutants.length >= 3, `expected >=3 mutants, got ${mutants.length}`);
    for (const m of mutants) {
      assert.equal(typeof m.id, 'string');
      assert.ok(
        m.filePath.endsWith('Calculator.sol'),
        `expected filePath to end with Calculator.sol, got ${m.filePath}`,
      );
      assert.ok(m.originalContent.includes('contract Calculator'));
      assert.ok(m.mutatedContent.length > 0);
      assert.notEqual(
        m.originalContent,
        m.mutatedContent,
        'mutant content must differ from original',
      );
      assert.ok(
        m.operator !== 'unknown',
        `operator should be a real Gambit label, got "${m.operator}"`,
      );
    }
  });

  it('G2 — non-existent binary throws GambitCliError with BINARY_NOT_FOUND', async () => {
    await assert.rejects(
      () =>
        generateMutants({
          configPath: GAMBIT_CONFIG,
          workingDir: PROJECT_ROOT,
          binary: 'gambit-this-does-not-exist-xyz123',
        }),
      (err) => err instanceof GambitCliError && err.code === 'BINARY_NOT_FOUND',
    );
  });
});

describe('L2 runMutationCampaign (mutation-runner)', () => {
  // A fixed sandbox path made these tests fail whenever anything else in the
  // same checkout was executing (the affected-tests gate, a parallel run, a
  // leftover file): the runner reads `git status` on the mutant target and sees
  // a dirty tree, so it refuses with WORKING_TREE_DIRTY instead of the result
  // under test. A per-run temp directory removes the shared state entirely.
  const sandboxFile = path.join(
    mkdtempSync(path.join(tmpdir(), 'mutation-sandbox-')),
    'Sample.txt',
  );
  const ORIGINAL = 'ORIGINAL_CONTENT_LINE_1\nORIGINAL_CONTENT_LINE_2\n';

  before(async () => {
    await mkdir(path.dirname(sandboxFile), { recursive: true });
    await writeFile(sandboxFile, ORIGINAL, 'utf8');
  });

  after(async () => {
    await rm(path.dirname(sandboxFile), { recursive: true, force: true });
  });

  function syntheticMutant(id: string, mutated: string, operator = 'TestOp'): Mutant {
    return {
      id,
      filePath: sandboxFile,
      originalContent: ORIGINAL,
      mutatedContent: mutated,
      operator,
    };
  }

  it('M1 — fake test command exit 1 → all mutants KILLED', async () => {
    const mutants = [syntheticMutant('1', 'MUTATED_1\n'), syntheticMutant('2', 'MUTATED_2\n')];

    const result = await runMutationCampaign({
      mutants,
      targetFile: 'sandbox',
      config: {
        mutantTimeoutMs: 30_000,
        testCommand: ['node', '-e', 'process.exit(1)'],
        testCwd: PROJECT_ROOT,
      },
    });

    assert.equal(result.outcomes.length, 2);
    assert.ok(result.outcomes.every((o) => o.status === 'KILLED'));
  });

  it('M2 — fake test command exit 0 → all mutants SURVIVED', async () => {
    const mutants = [syntheticMutant('1', 'MUTATED_X\n')];

    const result = await runMutationCampaign({
      mutants,
      targetFile: 'sandbox',
      config: {
        mutantTimeoutMs: 30_000,
        testCommand: ['node', '-e', 'process.exit(0)'],
        testCwd: PROJECT_ROOT,
      },
    });

    assert.equal(result.outcomes[0].status, 'SURVIVED');
  });

  it('M3 — fake test command that hangs → INDETERMINATE with timeout reason', async () => {
    const mutants = [syntheticMutant('1', 'MUTATED_HANG\n')];

    const result = await runMutationCampaign({
      mutants,
      targetFile: 'sandbox',
      config: {
        mutantTimeoutMs: 500,
        // setInterval keeps the event loop alive past the timeout
        testCommand: ['node', '-e', 'setInterval(() => {}, 10000)'],
        testCwd: PROJECT_ROOT,
      },
    });

    assert.equal(result.outcomes[0].status, 'INDETERMINATE');
    if (result.outcomes[0].status === 'INDETERMINATE') {
      assert.match(result.outcomes[0].reason, /timeout/i);
    }
  });

  it('M4 — original file is restored exactly after every mutant runs', async () => {
    const mutants = [
      syntheticMutant('1', 'MUTATED_A\n'),
      syntheticMutant('2', 'MUTATED_B\n'),
      syntheticMutant('3', 'MUTATED_C\n'),
    ];

    await runMutationCampaign({
      mutants,
      targetFile: 'sandbox',
      config: {
        mutantTimeoutMs: 30_000,
        testCommand: ['node', '-e', 'process.exit(1)'],
        testCwd: PROJECT_ROOT,
      },
    });

    const finalContent = await readFile(sandboxFile, 'utf8');
    assert.equal(finalContent, ORIGINAL, 'original file must be restored byte-for-byte');
  });

  it('M5 — onProgress callback fires once per mutant with correct index', async () => {
    const mutants = [
      syntheticMutant('a', 'X1\n'),
      syntheticMutant('b', 'X2\n'),
      syntheticMutant('c', 'X3\n'),
    ];

    const calls: Array<{ index: number; total: number; outcomeId: string }> = [];
    await runMutationCampaign({
      mutants,
      targetFile: 'sandbox',
      config: {
        mutantTimeoutMs: 30_000,
        testCommand: ['node', '-e', 'process.exit(1)'],
        testCwd: PROJECT_ROOT,
      },
      onProgress: (index, total, outcome) => {
        calls.push({ index, total, outcomeId: outcome.id });
      },
    });

    assert.equal(calls.length, 3);
    assert.deepEqual(
      calls.map((c) => c.index),
      [0, 1, 2],
    );
    assert.deepEqual(
      calls.map((c) => c.outcomeId),
      ['a', 'b', 'c'],
    );
    assert.ok(calls.every((c) => c.total === 3));
  });

  it('M6 — primary error with successful restore surfaces the PRIMARY error, not RESTORE_FAILED', async () => {
    // Using a non-existent test command → runTestCommand rejects with
    // ENOENT → primaryErr set → restoreFn succeeds → primaryErr rethrown.
    const mutants = [syntheticMutant('err-test', 'ERROR_CONTENT\n')];

    await assert.rejects(
      () =>
        runMutationCampaign({
          mutants,
          targetFile: 'sandbox',
          config: {
            mutantTimeoutMs: 30_000,
            testCommand: ['node-that-does-not-exist-xyz', '-e', 'hello'],
            testCwd: PROJECT_ROOT,
          },
          restoreFn: async (_filePath: string, _content: string) => {
            // successful restore
          },
        }),
      (err) => {
        // restoreFn succeeded → no RESTORE_FAILED → primaryErr is rethrown
        assert.ok(
          !(err instanceof MutationRunnerError && err.code === 'RESTORE_FAILED'),
          'expected PRIMARY error, not RESTORE_FAILED',
        );
        return true;
      },
    );
  });

  it('M7 — failed restore surfaces RESTORE_FAILED; when there was also a primary error, cause carries it', async () => {
    // Inject a restoreFn that throws → RESTORE_FAILED is thrown.
    // The test command is non-existent → primaryErr set via ENOENT.
    // RESTORE_FAILED's `cause` must carry the primary error.
    const restoreFn = async (_filePath: string, _content: string) => {
      throw new Error('ENOSPC — simulated restore failure');
    };

    const mutants = [syntheticMutant('err-restore', 'ERROR_CONTENT\n')];

    await assert.rejects(
      () =>
        runMutationCampaign({
          mutants,
          targetFile: 'sandbox',
          config: {
            mutantTimeoutMs: 30_000,
            testCommand: ['node-that-does-not-exist-xyz', '-e', 'hello'],
            testCwd: PROJECT_ROOT,
          },
          restoreFn,
        }),
      (err) => {
        // Restore fails → RESTORE_FAILED is thrown.
        // There is ALSO a primary error (the ENOENT from runTestCommand).
        // RESTORE_FAILED's `cause` must carry the primary error.
        assert.ok(err instanceof MutationRunnerError, 'expected a MutationRunnerError');
        assert.equal(err.code, 'RESTORE_FAILED', 'expected error code RESTORE_FAILED');
        assert.ok(err.cause instanceof Error, 'expected cause to be an Error');
        assert.match(
          (err.cause as Error).message,
          /not found/,
          'expected cause to carry the primary ENOENT error',
        );
        return true;
      },
    );
  });
});
