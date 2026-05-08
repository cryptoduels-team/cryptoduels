/**
 * L2 — Mutation runner: orchestrates per-mutant backup/swap/test/restore.
 *
 * Crash-safety guarantees:
 *   1. Original file is ALWAYS restored — `try { swap; test } finally { restore }`
 *   2. SIGINT/SIGTERM during a run restores the in-flight file before exiting
 *   3. Hard timeout per mutant kills the test child process and classifies INDETERMINATE
 *
 * The runner is agnostic about how mutants are produced — it consumes Mutant[]
 * from any L1 (Gambit, Vertigo-rs, hand-crafted). This is the swap point.
 */

import { spawn } from 'node:child_process';
import { writeFile } from 'node:fs/promises';
import { classifyExitCode } from './result-classifier.js';
import {
  MutationRunnerError,
  type Mutant,
  type MutantOutcome,
  type RunResult,
  type RunnerConfig,
} from './types.js';

export interface RunMutationCampaignOptions {
  mutants: readonly Mutant[];
  config: RunnerConfig;
  /** Target file label for the report header (e.g. "contracts/CryptoDuelsVault.sol"). */
  targetFile: string;
  /** Optional progress callback — called after each mutant completes. */
  onProgress?: (index: number, total: number, outcome: MutantOutcome) => void;
}

export async function runMutationCampaign(
  opts: RunMutationCampaignOptions,
): Promise<RunResult> {
  const startedAt = new Date();
  const outcomes: MutantOutcome[] = [];

  // SIGINT/SIGTERM safety: track the in-flight mutant so we can restore it
  // on Ctrl+C or kill. The handler is removed when the campaign finishes.
  let inFlight: Mutant | null = null;
  const restoreInFlightAndExit = async (signal: NodeJS.Signals) => {
    if (inFlight !== null) {
      try {
        await writeFile(inFlight.filePath, inFlight.originalContent, 'utf8');
      } catch {
        // Best effort — even if restore fails, we must exit.
      }
    }
    process.removeListener('SIGINT', sigintHandler);
    process.removeListener('SIGTERM', sigtermHandler);
    process.exit(128 + (signal === 'SIGINT' ? 2 : 15));
  };
  const sigintHandler = () => {
    void restoreInFlightAndExit('SIGINT');
  };
  const sigtermHandler = () => {
    void restoreInFlightAndExit('SIGTERM');
  };
  process.once('SIGINT', sigintHandler);
  process.once('SIGTERM', sigtermHandler);

  try {
    for (let i = 0; i < opts.mutants.length; i++) {
      const mutant = opts.mutants[i];
      inFlight = mutant;
      const outcome = await runSingleMutant(mutant, opts.config);
      inFlight = null;
      outcomes.push(outcome);
      opts.onProgress?.(i, opts.mutants.length, outcome);
    }
  } finally {
    // Defense in depth: if the loop crashed mid-mutant, restore.
    if (inFlight !== null) {
      try {
        await writeFile(inFlight.filePath, inFlight.originalContent, 'utf8');
      } catch (restoreErr) {
        throw new MutationRunnerError(
          'RESTORE_FAILED',
          `Failed to restore ${inFlight.filePath} after a crash. Manual recovery required.`,
          restoreErr,
        );
      }
    }
    process.removeListener('SIGINT', sigintHandler);
    process.removeListener('SIGTERM', sigtermHandler);
  }

  const endedAt = new Date();
  return {
    outcomes,
    totalDurationMs: endedAt.getTime() - startedAt.getTime(),
    startedAt: startedAt.toISOString(),
    endedAt: endedAt.toISOString(),
    targetFile: opts.targetFile,
  };
}

async function runSingleMutant(
  mutant: Mutant,
  config: RunnerConfig,
): Promise<MutantOutcome> {
  const startedAt = Date.now();

  // Apply mutation. If the swap fails before the test runs, restore is a no-op
  // (no test executed) and we surface INDETERMINATE so the campaign continues
  // with a diagnosable signal instead of a silent skip.
  try {
    await writeFile(mutant.filePath, mutant.mutatedContent, 'utf8');
  } catch (swapErr) {
    return {
      id: mutant.id,
      status: 'INDETERMINATE',
      durationMs: Date.now() - startedAt,
      operator: mutant.operator,
      reason: `failed to write mutated content to ${mutant.filePath}: ${swapErr instanceof Error ? swapErr.message : String(swapErr)}`,
    };
  }

  let exitCode: number | null = null;
  let stdout = '';
  let timedOut = false;

  try {
    const result = await runTestCommand(config);
    exitCode = result.exitCode;
    stdout = result.stdout;
    timedOut = result.timedOut;
  } finally {
    // ALWAYS restore — even if runTestCommand throws unexpectedly.
    try {
      await writeFile(mutant.filePath, mutant.originalContent, 'utf8');
    } catch (restoreErr) {
      throw new MutationRunnerError(
        'RESTORE_FAILED',
        `Failed to restore ${mutant.filePath} after mutant ${mutant.id}. Manual recovery required.`,
        restoreErr,
      );
    }
  }

  return classifyExitCode({
    mutantId: mutant.id,
    operator: mutant.operator,
    exitCode,
    durationMs: Date.now() - startedAt,
    stdout,
    timedOut,
  });
}

interface TestRunResult {
  exitCode: number | null;
  stdout: string;
  timedOut: boolean;
}

/**
 * Decide whether to invoke `spawn` with `shell: true`.
 *
 * Background: from Node 22+ (CVE-2024-27980), invoking Windows `.cmd`/`.bat`
 * shims like `pnpm`, `npm`, `yarn`, `npx` requires `shell: true`. But blanket
 * `shell: true` on Windows mangles command arguments containing parens, commas,
 * or quotes (cmd.exe parsing rules). So we enable shell ONLY for the well-known
 * shims, and keep predictable spawn behavior for everything else (e.g. `node`).
 */
function needsShell(cmd: string): boolean {
  if (process.platform !== 'win32') return false;
  return /^(pnpm|npm|yarn|npx)(\.(cmd|bat))?$/i.test(cmd);
}

function runTestCommand(config: RunnerConfig): Promise<TestRunResult> {
  return new Promise<TestRunResult>((resolve, reject) => {
    const [cmd, ...args] = config.testCommand;
    if (typeof cmd !== 'string') {
      reject(
        new MutationRunnerError(
          'TEST_COMMAND_NOT_FOUND',
          `RunnerConfig.testCommand must be a non-empty string array. Got: ${JSON.stringify(config.testCommand)}`,
        ),
      );
      return;
    }

    // Semgrep `detect-child-process` is suppressed: this is local developer
    // tooling. `config.testCommand` is a typed `RunnerConfig` field set by the
    // CLI/test caller — not network or untrusted input. `needsShell()` only
    // enables shell:true for known package-manager shims (pnpm/npm/yarn/npx)
    // where Node 22 + CVE-2024-27980 require it; everything else uses
    // shell:false + arg-array form, identical to running `pnpm hardhat test`
    // directly.
    // nosemgrep: javascript.lang.security.detect-child-process.detect-child-process
    const child = spawn(cmd, args, {
      cwd: config.testCwd,
      shell: needsShell(cmd),
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    let stdout = '';
    let timedOut = false;

    child.stdout?.on('data', (chunk: Buffer) => {
      stdout += chunk.toString('utf8');
    });
    child.stderr?.on('data', (chunk: Buffer) => {
      stdout += chunk.toString('utf8');
    });

    const timeoutHandle = setTimeout(() => {
      timedOut = true;
      child.kill('SIGKILL');
    }, config.mutantTimeoutMs);

    child.on('error', (err: NodeJS.ErrnoException) => {
      clearTimeout(timeoutHandle);
      if (err.code === 'ENOENT') {
        reject(
          new MutationRunnerError(
            'TEST_COMMAND_NOT_FOUND',
            `Test command not found: "${cmd}". Verify it's installed and in PATH.`,
            err,
          ),
        );
        return;
      }
      reject(err);
    });

    child.on('close', (code) => {
      clearTimeout(timeoutHandle);
      resolve({ exitCode: code, stdout, timedOut });
    });
  });
}
