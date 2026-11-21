#!/usr/bin/env node
// ci-local.mjs — local CI gate (no deps, Node 22+ ESM)
// Usage: node scripts/ci-local.mjs [--list] [--only <stage>]
//
// The stage table (STAGES) is the single source of truth, exported frozen
// and pinned by scripts/ci-local.stages.test.mjs, which the gate runs itself
// as the gate-pins stage. One instrumented test pass per package (ADR-0039);
// concurrency cap 4; stages sharing a group serialize; skipped stages are
// classified up front, so nothing reports PASS without executing.

import { execFileSync, spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { isAbsolute, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// Stage table and its data live in ci-local.stages.mjs (pinned by
// scripts/ci-local.stages.test.mjs, ADR-0039); re-exported for API stability.
import { DEFAULT_FALLBACK_CMD, STAGES } from './ci-local.stages.mjs';

export { DEFAULT_FALLBACK_CMD, STAGES } from './ci-local.stages.mjs';

const __dirname = fileURLToPath(new URL('.', import.meta.url));

// --- CLI guard ----------------------------------------------------------

// Resolve both sides before comparing: a bare string comparison breaks on
// drive-letter casing and on a relative invocation, and a silent no-op gate is
// worse than a noisy one. Same guard as scripts/knip-gate.mjs.
const isCli =
  process.argv[1] !== undefined &&
  resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url));

// --- Pure decision layer ------------------------------------------------

/**
 * Synchronously check if a binary is available on PATH.
 * Throws ENOENT if not found (caught internally).
 * @param {string} binary
 * @returns {boolean}
 */
export function isBinaryAvailable(binary) {
  try {
    // Try --version first; fall back to --help if that flag is unsupported.
    try {
      execFileSync(binary, ['--version'], { stdio: 'ignore', timeout: 5000 });
      return true;
    } catch (_versionErr) {
      // Some tools use --help instead (e.g., slither on Windows).
      execFileSync(binary, ['--help'], { stdio: 'ignore', timeout: 5000 });
      return true;
    }
  } catch {
    return false;
  }
}

/**
 * Determine which stages should skip vs run, without spawning anything.
 *
 * @param {Stage[]} stages — stage definitions
 * @param {function} probeFn — binary availability probe (default isBinaryAvailable)
 * @returns {{ skipped: { name: string, skipReason: string }[], runnable: Stage[] }}
 */
export function classifyStages(stages, probeFn = isBinaryAvailable) {
  const skipped = [];
  const runnable = [];

  for (const stage of stages) {
    // Linux-only guard
    if (stage.linux && !process.platform.startsWith('linux')) {
      skipped.push({
        name: stage.name,
        skipReason: 'Linux-only stage — needs Linux runner',
      });
      continue;
    }
    // Slither probe
    if (stage.cmd.includes('slither')) {
      if (!probeFn('slither')) {
        skipped.push({ name: stage.name, skipReason: 'slither not installed locally' });
        continue;
      }
    }
    // Custom skip guard (e.g. skipIf from stage config)
    if (stage.skipIf) {
      const reason = stage.skipIf();
      if (reason) {
        skipped.push({ name: stage.name, skipReason: reason });
        continue;
      }
    }
    runnable.push(stage);
  }

  return { skipped, runnable };
}

/**
 * Get the list of runnable stages (preserving declaration order).
 *
 * @param {Stage[]} stages — full stage list
 * @param {function} probeFn — binary availability probe
 * @returns {Stage[]} — stages that will run
 */
export function getRunnableStages(stages, probeFn = isBinaryAvailable) {
  return classifyStages(stages, probeFn).runnable;
}

/**
 * Filter the stage list down to the names given on the command line.
 *
 * A single stage just failed or flaked; re-running thirteen stages to learn
 * whether it was a flake costs minutes. An unknown name throws instead of
 * falling back to the full list: falling back after a typo would spend exactly
 * the time the flag is there to save, while looking like it worked.
 *
 * @param {Stage[]} stages — full stage list, in declaration order
 * @param {string[]} only — stage names, as typed
 * @returns {Stage[]} — the selected stages, still in declaration order
 */
export function selectStages(stages, only) {
  if (!only || only.length === 0) return stages;

  const names = stages.map((s) => s.name);
  const unknown = only.filter((name) => !names.includes(name));
  if (unknown.length > 0)
    throw new Error(
      `unknown stage${unknown.length > 1 ? 's' : ''}: ${unknown.join(', ')}. ` +
        `Valid stages: ${names.join(', ')}`,
    );

  const wanted = new Set(only);
  return stages.filter((s) => wanted.has(s.name));
}

/**
 * Check the workspace against the instrumented-only contract (ADR-0039).
 *
 * Every package with a `test`/`test:run`/`test:coverage` script is a test
 * package. Vitest suites must define `test:coverage` — the gate runs the
 * instrumented run, so a vitest package without it is outside the gate by
 * construction. Every package that defines `test:coverage` needs a stage
 * that runs `--filter <name> test:coverage`. Non-vitest suites (the
 * subgraph node:test + graph test) have no coverage instrumentation in this
 * repo and are covered by their dedicated stage.
 *
 * The root's test scripts are turbo passthroughs, not a package suite: it is
 * excluded, and `seenRoot` asserts it was present, so a pnpm
 * output-shape drift returning [] is a RED, not a silent green. Non-vitest
 * suites (node:test-style) have no instrumentation contract in this repo: they
 * surface in `nonVitestSuites` so the caller pins each one to a dedicated
 * stage instead of passing through the guard silently.
 *
 * @param {string} repoRoot — resolved repo root; entry paths resolve against it
 * @param {{ name: string, path: string }[]} packages — `pnpm ls -r --json --depth -1`
 * @param {Stage[]} stages — the gate's stage table
 * @returns {{ seenRoot: boolean, missingInstrumented: string[], uncovered: string[], nonVitestSuites: string[] }}
 */
export function auditWorkspacePackages(repoRoot, packages, stages) {
  const seenRoot = packages.some((p) => resolve(repoRoot, p.path) === repoRoot);
  const missingInstrumented = [];
  const uncovered = [];
  const nonVitestSuites = [];
  for (const pkg of packages) {
    const pkgPath = resolve(repoRoot, pkg.path);
    if (pkgPath === repoRoot) continue;
    const raw = JSON.parse(readFileSync(join(pkgPath, 'package.json'), 'utf8'));
    const scripts = raw.scripts ?? {};
    if (!scripts.test && !scripts['test:run'] && !scripts['test:coverage']) continue;
    const hasVitest = raw.devDependencies?.vitest !== undefined;
    if (!scripts['test:coverage']) {
      if (hasVitest) missingInstrumented.push(pkg.name);
      else nonVitestSuites.push(pkg.name);
      continue;
    }
    const covered = stages.some((s) => s.cmd.includes(`--filter ${pkg.name} test:coverage`));
    if (!covered) uncovered.push(pkg.name);
  }
  return { seenRoot, missingInstrumented, uncovered, nonVitestSuites };
}

/**
 * Run stages concurrently with bounded parallelism, buffering and
 * replaying output in declaration order.
 *
 * Resolves with { results, failed } rather than rejecting — this guarantees
 * the CLI always has access to results so it can print the summary table
 * regardless of failures.
 *
 * @param {Stage[]} stages — stages to run
 * @param {number} concurrency — max concurrent stages (default 4)
 * @param {function} onOutput — called with output chunks (chunk: string)
 * @returns {Promise<{ results: Object[], failed: number }>}
 */
export async function runStagesConcurrent(
  stages,
  concurrency = 4,
  onOutput = (chunk) => {
    if (typeof chunk === 'string' && chunk.length > 0) process.stdout.write(chunk);
  },
) {
  // Per-stage output buffers (replay in declaration order at the end)
  const buffers = stages.map(() => []);
  /** @type {Buffer[]} */
  const fallbackBuffer = [];

  // Results array indexed by stage declaration index
  const results = new Array(stages.length);
  // Indices still to run, in declaration order.
  const pending = stages.map((_, index) => index);
  // Groups currently executing. Stages that share a group serialize because
  // they fight for the same local resources (ports, CPU): the instrumented
  // vitest stages historically bound the same port and failed intermittently
  // when they overlapped. Results stay indexed by declaration order, so
  // grouping does not reorder the output.
  const activeGroups = new Set();
  let active = 0;
  // The actual command of the contracts fallback attempt, if any ran — the
  // end-of-run label names it so the fallback section is self-describing.
  let lastFallbackCmd = null;
  let resolveEnd;
  const poolEnd = new Promise((resolve) => {
    resolveEnd = resolve;
  });

  // 'exit' fires before stdio drains: settling there would drop the last
  // chunk, which drain() replays synchronously in the same microtask. The
  // outcome is therefore recorded on 'exit' and the promise settles on
  // 'close' (the stdio-drained barrier). A killed child whose pipes outlive
  // the process never fires 'close' on its own: a signalled exit destroys
  // the streams (destroy guarantees 'close'), and a bounded 2 s unref'd
  // backstop — armed at 'exit', never while the child is still running —
  // covers any other orphaned-pipe case.
  function waitChild(child, push) {
    return new Promise((resolvePromise, rejectPromise) => {
      let outcome = null;
      let settled = false;
      let backstop;
      const finish = (err) => {
        if (settled) return;
        settled = true;
        if (backstop !== undefined) clearTimeout(backstop);
        if (err === null) resolvePromise();
        else rejectPromise(err);
      };
      child.stdout.on('data', (c) => push(c));
      child.stderr.on('data', (c) => push(c));
      child.on('exit', (code, signal) => {
        if (code !== 0) {
          const err = new Error(signal ? `killed by ${signal}` : `exit ${code}`);
          err.signal = signal;
          err.exitCode = code;
          outcome = err;
          if (signal) {
            // A signalled exit (SIGKILL, watchdog) may leave the pipes open
            // forever; destroying them forces the 'close' barrier.
            child.stdout.destroy();
            child.stderr.destroy();
          }
        }
        // 'close' is still outstanding: a bounded backstop so an orphaned
        // pipe (whatever the exit type) cannot hang the pool. Armed here,
        // not at spawn: destroying streams of a still-running child would
        // truncate its output.
        backstop = setTimeout(() => {
          child.stdout.destroy();
          child.stderr.destroy();
        }, 2000);
        backstop.unref();
      });
      child.on('close', () => finish(outcome));
      child.on('error', (err) => finish(err));
    });
  }

  // --- Run one stage (with contracts fallback) ---------------------------
  async function runOne(stage, idx) {
    const start = Date.now();
    const cwd = isAbsolute(stage.cwd) ? stage.cwd : join(process.cwd(), stage.cwd);

    try {
      // One shell string, not a hand-rolled split: `cmd` is a literal from the
      // stage table below, and splitting on spaces broke every quoted argument
      // and every `&&` chain.
      // `stage.cmd` is a constant in the `stages` table in this same file; no
      // external input reaches it. The rule matches any non-literal command.
      // nosemgrep: javascript.lang.security.detect-child-process.detect-child-process
      const child = spawn(stage.cmd, { cwd, shell: true });
      // Per-stage watchdog: a hang becomes a FAIL instead of a dead gate. The
      // kill flows through the signal path — a signalled stage FAILs
      // immediately with no fallback.
      const watchdog = setTimeout(() => child.kill(), stage.timeoutMs ?? DEFAULT_STAGE_TIMEOUT_MS);
      watchdog.unref();
      try {
        await waitChild(child, (c) => buffers[idx].push(c));
      } finally {
        clearTimeout(watchdog);
      }

      return { name: stage.name, status: 'PASS', ms: Date.now() - start, cwd: stage.cwd };
    } catch (err) {
      // contracts fallback: `hardhat test` can fail on the compile step alone,
      // so a second attempt runs the suite against the artifacts on disk. It
      // only fires on a real exit code — a signalled first attempt (OOM,
      // watchdog) cannot be diagnosed by the ~80 s re-run. It stays a FAIL
      // either way: reporting PASS from the second attempt would hide a broken
      // compile behind a green gate — a gate that reports PASS without
      // executing is the defect this gate exists to prevent.
      if (
        stage.name === 'contracts' &&
        typeof err.exitCode === 'number' &&
        err.exitCode !== 0 &&
        !err.signal
      ) {
        const fallbackCmd = stage.fallbackCmd ?? DEFAULT_FALLBACK_CMD;
        lastFallbackCmd = fallbackCmd;
        try {
          const child2 = spawn(fallbackCmd, { cwd, shell: true });
          await waitChild(child2, (c) => fallbackBuffer.push(c));
          // The suite passes against stale artifacts; the compile step did not.
          return {
            name: stage.name,
            status: 'FAIL',
            ms: Date.now() - start,
            cwd: stage.cwd,
            error:
              'hardhat test failed, --no-compile passed: the tests are fine against existing artifacts, the compile step is not',
          };
        } catch (err2) {
          return {
            name: stage.name,
            status: 'FAIL',
            ms: Date.now() - start,
            cwd: stage.cwd,
            error: `${err.message}; fallback: ${err2.message}`,
          };
        }
      }

      return {
        name: stage.name,
        status: 'FAIL',
        ms: Date.now() - start,
        cwd: stage.cwd,
        error: err.message,
      };
    }
  }

  // --- Pool management --------------------------------------------------
  function drain() {
    for (let cursor = 0; cursor < pending.length && active < concurrency; ) {
      const idx = pending[cursor];
      const stage = stages[idx];
      const group = stage.group;

      // A stage whose group is busy stays pending; another stage may be able
      // to start instead, so skip over it and keep looking.
      if (group !== undefined && activeGroups.has(group)) {
        cursor++;
        continue;
      }

      // Taking the stage removes it, which shifts the array left — so the
      // cursor deliberately does not advance here.
      pending.splice(cursor, 1);
      active++;
      if (group !== undefined) activeGroups.add(group);
      runOne(stage, idx).then((result) => {
        results[idx] = result;
        active--;
        if (group !== undefined) activeGroups.delete(group);
        drain();
      });
    }
    if (active === 0 && pending.length === 0) {
      // All stages complete — replay buffered output in declaration order,
      // then the contracts fallback attempt (if any) clearly labelled.
      for (let i = 0; i < buffers.length; i++) {
        if (buffers[i].length > 0) {
          const text = Buffer.concat(buffers[i]).toString();
          onOutput(text);
        }
      }
      // contracts fallback: label so the reader can distinguish from the
      // initial attempt that shares the same stage slot.
      if (fallbackBuffer.length > 0) {
        // lastFallbackCmd is always set when the fallback ran, which is the
        // only way the fallback buffer gets content.
        onOutput(`\n--- contracts fallback (${lastFallbackCmd}) ---\n`);
        onOutput(Buffer.concat(fallbackBuffer).toString());
      }

      // Count failures and resolve (never reject — summary must always print)
      const failedResults = results.filter(Boolean).filter((r) => r.status === 'FAIL');
      resolveEnd({
        results: results.filter(Boolean),
        failed: failedResults.length,
      });
    }
  }

  drain();
  return poolEnd;
}

// --- Stage table (data: scripts/ci-local.stages.mjs) --------------------

const DEFAULT_STAGE_TIMEOUT_MS = 1_200_000; // 20 min

// --- CLI pipeline -------------------------------------------------------

if (isCli) {
  const args = process.argv.slice(2);
  const listOnly = args.includes('--list');

  // --only <stage> (repeatable, comma-separated): re-run one stage, the way a
  // flaked stage is re-checked. Also accepted as --only=<stage>.
  const only = args
    .flatMap((arg, i) =>
      arg === '--only' && args[i + 1] !== undefined
        ? [args[i + 1]]
        : arg.startsWith('--only=')
          ? [arg.slice('--only='.length)]
          : [],
    )
    .flatMap((value) => value.split(','))
    .map((value) => value.trim())
    .filter((value) => value.length > 0);

  let stages;
  try {
    stages = selectStages(STAGES, only);
  } catch (err) {
    console.error(`ci-local: ${err.message}`);
    process.exit(2);
  }

  if (listOnly) {
    // Same classification as the real run: one source of the skip reasons.
    const { skipped } = classifyStages(stages);
    const skipReason = new Map(skipped.map((s) => [s.name, s.skipReason]));
    for (const s of stages) {
      const reason = skipReason.get(s.name);
      console.log(`${s.name.padEnd(16)} ${reason ? `SKIPPED (${reason})` : 'RUN'}`);
    }
    process.exit(0);
  }

  const allResults = [];
  const { skipped, runnable } = classifyStages(stages);

  // Print skipped
  for (const s of skipped) {
    console.log(`\n▶ ${s.name.padEnd(16)} [SKIP — ${s.skipReason}]`);
    allResults.push({ name: s.name, status: 'SKIP', ms: 0 });
  }

  // Run runnable stages concurrently — always resolves (never throws)
  const { results: runnerResults, failed } = await runStagesConcurrent(runnable, 4);

  // Print each result with timing/status
  for (const r of runnerResults) {
    const statusLine =
      r.status === 'PASS'
        ? `✓ ${r.name} PASS (${r.ms}ms)`
        : `✗ ${r.name} FAIL (${r.error || 'unknown'}, ${r.ms}ms)`;
    console.log(`  ${statusLine}`);
    allResults.push(r);
  }

  // Summary table — always printed regardless of failures
  console.log(`\n${'═'.repeat(60)}`);
  console.log('CI LOCAL — SUMMARY');
  if (only.length > 0) console.log(`  partial run — ${only.join(', ')}`);
  console.log('═'.repeat(60));
  for (const r of allResults) {
    const status = r.status === 'FAIL' ? '✗' : r.status === 'PASS' ? '✓' : '·';
    const cwdTag = r.cwd && r.cwd !== '.' ? ` @${r.cwd}` : '';
    console.log(
      `  ${status} ${r.name.padEnd(16)} ${r.status.padEnd(6)} ${String(r.ms).padEnd(8)}ms${cwdTag}`,
    );
  }
  const passed = allResults.filter((r) => r.status === 'PASS').length;
  const skippedCount = allResults.filter((r) => r.status === 'SKIP').length;
  console.log('─'.repeat(60));
  console.log(
    `  Total: ${allResults.length} | Passed: ${passed} | Failed: ${failed} | Skipped: ${skippedCount}`,
  );
  console.log('═'.repeat(60));

  process.exit(failed > 0 ? 1 : 0);
}
