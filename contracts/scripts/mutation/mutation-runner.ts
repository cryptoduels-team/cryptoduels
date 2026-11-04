/**
 * L2 — Mutation runner: orchestrates per-mutant backup/swap/test/restore.
 *
 * Crash-safety guarantees:
 *   1. Original file is ALWAYS restored — `try { swap; test } finally { restore }`
 *   2. SIGINT/SIGTERM during a run restores the in-flight file BEFORE process
 *      exit. The handler uses `writeFileSync` so the restore lands before
 *      `process.exit()` returns (no race with libuv async work).
 *   3. The runner tracks an explicit `state` flag; the signal handler restores
 *      whenever state ∈ {swapping, testing} — covering the worst case where
 *      the swap may have already touched disk before the signal arrived.
 *   4. Hard timeout per mutant kills the test child process tree (taskkill
 *      /T /F on Windows; SIGKILL elsewhere) and classifies INDETERMINATE.
 *      Killing only the cmd.exe shim leaves grandchildren orphaned, which
 *      then hold file locks and break restore with EBUSY.
 *   5. Pre-flight check rejects a dirty working tree against any target file.
 *      Without this, an in-progress edit could be silently overwritten by a
 *      restore from the stale snapshot captured at L1 time.
 *
 * The runner is agnostic about how mutants are produced — it consumes Mutant[]
 * from any L1 (Gambit, Vertigo-rs, hand-crafted). This is the swap point.
 */

import { type ChildProcess, spawn, spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { writeFile as writeFileAsync } from 'node:fs/promises';
import { classifyExitCode } from './result-classifier.js';
import {
  type Mutant,
  type MutantOutcome,
  MutationRunnerError,
  type RunnerConfig,
  type RunResult,
} from './types.js';

export interface RunMutationCampaignOptions {
  mutants: readonly Mutant[];
  config: RunnerConfig;
  /** Target file label for the report header (e.g. "contracts/CryptoDuelsVault.sol"). */
  targetFile: string;
  /** Optional progress callback — called after each mutant completes. */
  onProgress?: (index: number, total: number, outcome: MutantOutcome) => void;
  /** Optional restore override — called instead of writing the original content.
   *  Useful in tests to simulate restore failures. */
  restoreFn?: (filePath: string, content: string) => Promise<void>;
}

/**
 * State machine for the in-flight mutant. The signal handler reads this to
 * decide whether the on-disk file may have been mutated and needs restoring.
 */
type RunnerState = 'idle' | 'swapping' | 'testing' | 'restoring';

export async function runMutationCampaign(opts: RunMutationCampaignOptions): Promise<RunResult> {
  // Pre-flight: refuse to run against a dirty working tree. Without this guard,
  // a developer edit between L1 snapshot capture and L2 restore would be
  // silently overwritten by the stale `originalContent` buffer.
  assertCleanWorkingTree(opts.mutants);

  const startedAt = new Date();
  const outcomes: MutantOutcome[] = [];

  let state: RunnerState = 'idle';
  let inFlight: Mutant | null = null;
  let signalRestoreFired = false;

  // Synchronous restore + log + exit. Sync write (not promise-based) so the
  // restore is durable on disk before `process.exit()` returns. Re-entry
  // protection prevents a second Ctrl+C from re-entering the handler mid-write.
  const handleSignal = (signal: NodeJS.Signals) => {
    if (signalRestoreFired) {
      // Second signal arrived during the first handler — let Node's default
      // behavior take over rather than fight it.
      return;
    }
    signalRestoreFired = true;
    if (inFlight !== null && (state === 'swapping' || state === 'testing')) {
      try {
        writeFileSync(inFlight.filePath, inFlight.originalContent, 'utf8');
      } catch (err) {
        process.stderr.write(
          `[mutation-runner] FATAL: failed to restore ${inFlight.filePath} on ${signal}: ${err instanceof Error ? err.message : String(err)}\n`,
        );
      }
    }
    process.removeListener('SIGINT', sigintHandler);
    process.removeListener('SIGTERM', sigtermHandler);
    process.exit(128 + (signal === 'SIGINT' ? 2 : 15));
  };
  const sigintHandler = () => handleSignal('SIGINT');
  const sigtermHandler = () => handleSignal('SIGTERM');
  process.on('SIGINT', sigintHandler);
  process.on('SIGTERM', sigtermHandler);

  let primaryErr: unknown = null;
  let restoreErr: unknown = null;

  try {
    for (let i = 0; i < opts.mutants.length; i++) {
      const mutant = opts.mutants[i];
      inFlight = mutant;
      const outcome = await runSingleMutant(
        mutant,
        opts.config,
        (s) => {
          state = s;
        },
        opts.restoreFn,
      );
      state = 'idle';
      inFlight = null;
      outcomes.push(outcome);
      opts.onProgress?.(i, opts.mutants.length, outcome);
    }
  } catch (err) {
    primaryErr = err;
  } finally {
    // Defense in depth: if the loop crashed mid-mutant (not caught by
    // runSingleMutant), restore.  No jump statement here — restore
    // failure is deferred to after the try/catch/finally so it can be
    // surfaced as RESTORE_FAILED without masking a primary error that
    // already propagated (e.g. runSingleMutant threw it).
    if (inFlight !== null && state !== 'idle') {
      try {
        await writeFileAsync(inFlight.filePath, inFlight.originalContent, 'utf8');
      } catch (r) {
        restoreErr = r;
      }
    }
    process.removeListener('SIGINT', sigintHandler);
    process.removeListener('SIGTERM', sigtermHandler);
  }

  // Surface restore failure (with primary error as cause if present).
  if (restoreErr !== null) {
    throw new MutationRunnerError(
      'RESTORE_FAILED',
      `Failed to restore ${inFlight?.filePath ?? '<unknown file>'} after a crash. Manual recovery required.`,
      primaryErr ?? restoreErr,
    );
  }
  if (primaryErr !== null) {
    throw primaryErr;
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

/**
 * Verify each unique mutant target file is clean against git HEAD. Throws
 * `WORKING_TREE_DIRTY` if any has uncommitted changes — the runner refuses
 * to run because a stale `originalContent` snapshot would silently overwrite
 * the developer's in-progress work.
 *
 * If `git` is not available or the file is not in a git repo, the check is
 * skipped (best-effort) — the runner is still useful in non-git contexts.
 */
function assertCleanWorkingTree(mutants: readonly Mutant[]): void {
  const uniquePaths = [...new Set(mutants.map((m) => m.filePath))];
  for (const filePath of uniquePaths) {
    const result = spawnSync('git', ['status', '--porcelain', filePath], {
      encoding: 'utf8',
      shell: false,
    });
    if (result.status !== 0) return; // git not available or not a repo — skip
    if (result.stdout.trim().length > 0) {
      throw new MutationRunnerError(
        'WORKING_TREE_DIRTY',
        `${filePath} has uncommitted changes. The mutation runner refuses to run because a crash mid-campaign could overwrite your in-progress edits with the stale snapshot. Commit or stash your changes first.`,
      );
    }
    // Also re-read the file to verify it matches the snapshot — catches the
    // case where the file changed between L1 snapshot and L2 start.
    const onDisk = readFileSync(filePath, 'utf8');
    const snapshot = mutants.find((m) => m.filePath === filePath)?.originalContent;
    if (snapshot !== undefined && onDisk !== snapshot) {
      throw new MutationRunnerError(
        'WORKING_TREE_DIRTY',
        `${filePath} on disk does not match the snapshot captured by the mutant generator. The file was modified between mutant generation and campaign start. Re-generate mutants.`,
      );
    }
  }
}

async function runSingleMutant(
  mutant: Mutant,
  config: RunnerConfig,
  setState: (s: RunnerState) => void,
  restoreFn?: (filePath: string, content: string) => Promise<void>,
): Promise<MutantOutcome> {
  const startedAt = Date.now();

  // Apply mutation. If the swap fails before the test runs, restore is a no-op
  // (no test executed) and we surface INDETERMINATE so the campaign continues
  // with a diagnosable signal instead of a silent skip.
  setState('swapping');
  try {
    await writeFileAsync(mutant.filePath, mutant.mutatedContent, 'utf8');
  } catch (swapErr) {
    setState('idle');
    return {
      id: mutant.id,
      status: 'INDETERMINATE',
      durationMs: Date.now() - startedAt,
      operator: mutant.operator,
      reason: `failed to write mutated content to ${mutant.filePath}: ${swapErr instanceof Error ? swapErr.message : String(swapErr)}`,
    };
  }

  setState('testing');
  let exitCode: number | null = null;
  let stdout = '';
  let timedOut = false;
  let primaryErr: unknown = null;
  let restoreErr: unknown = null;

  try {
    const result = await runTestCommand(config);
    exitCode = result.exitCode;
    stdout = result.stdout;
    timedOut = result.timedOut;
  } catch (err) {
    primaryErr = err;
  } finally {
    // ALWAYS restore — even if runTestCommand throws unexpectedly.
    // No jump statement in this block; restore failure is deferred to
    // after the try/catch/finally so it can be attached as `cause` to
    // the primary error when both are present.
    setState('restoring');
    try {
      const doRestore = restoreFn ?? writeFileAsync;
      await doRestore(mutant.filePath, mutant.originalContent);
    } catch (r) {
      restoreErr = r;
    }
  }

  if (restoreErr !== null) {
    const msg =
      primaryErr !== null
        ? `Failed to restore ${mutant.filePath} after mutant ${mutant.id}. Primary error: ${primaryErr instanceof Error ? primaryErr.message : String(primaryErr)}. Manual recovery required.`
        : `Failed to restore ${mutant.filePath} after mutant ${mutant.id}. Manual recovery required.`;
    throw new MutationRunnerError('RESTORE_FAILED', msg, primaryErr);
  }
  if (primaryErr !== null) {
    throw primaryErr;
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

/**
 * Kill a child process AND its descendants. On POSIX `child.kill('SIGKILL')`
 * is enough because we spawn with shell:false in most cases; for the shim
 * shells we use `taskkill /T /F` on Windows because SIGKILL on cmd.exe leaves
 * the actual hardhat/node grandchildren orphaned, holding file locks that
 * break the next `restore` with EBUSY.
 */
function killProcessTree(child: ChildProcess): void {
  if (process.platform === 'win32' && typeof child.pid === 'number') {
    spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], {
      stdio: 'ignore',
      shell: false,
    });
    return;
  }
  child.kill('SIGKILL');
}

function runTestCommand(config: RunnerConfig): Promise<TestRunResult> {
  return new Promise<TestRunResult>((resolve, reject) => {
    const [cmd, ...args] = config.testCommand;
    if (typeof cmd !== 'string' || cmd.length === 0) {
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
      killProcessTree(child);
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
