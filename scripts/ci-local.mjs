#!/usr/bin/env node
// ci-local.mjs — local CI pipeline (no deps, Node 22+ ESM)
// Usage: node scripts/ci-local.mjs [--list]
//
// Changes (T1 — S5, S6, S7):
//   S6 — fix shouldSkip(): use execFileSync so ENOENT is actually caught.
//   S5 — pure decision layer exported for testing.
//   S7 — run stages concurrently (cap 4), buffer output, replay in order.

import { execFileSync, spawn } from 'node:child_process';
import { isAbsolute, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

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
 * @param {Object[]} stages — stage definitions
 * @param {function} probeFn — binary availability probe (default isBinaryAvailable)
 * @returns {{ skipped: { name: string, skipReason: string }[], runnable: { name: string, cwd: string, cmd: string, linux: boolean, skipIf: Function|null }[] }}
 */
export function classifyStages(stages, probeFn = isBinaryAvailable) {
  const skipped = [];
  const runnable = [];

  for (const stage of stages) {
    // Linux-only guard
    if (stage.linux && !process.platform.startsWith('linux')) {
      skipped.push({
        name: stage.name,
        skipReason: 'Linux binary (echidna/matchstick/pip) — needs Linux runner',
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
 * @param {Object[]} stages — full stage list
 * @param {function} probeFn — binary availability probe
 * @returns {Object[]} — stages that will run
 */
export function getRunnableStages(stages, probeFn = isBinaryAvailable) {
  return classifyStages(stages, probeFn).runnable;
}

/**
 * Filter the stage list down to the names given on the command line.
 *
 * Exists for the one workflow the full gate cannot serve: a single stage just
 * failed, or flaked, and re-running thirteen stages to learn whether it was a
 * flake costs minutes. An unknown name throws instead of falling back to the
 * full list: falling back after a typo would spend exactly the time the flag is
 * there to save, while looking like it worked.
 *
 * @param {Object[]} stages — full stage list, in declaration order
 * @param {string[]} only — stage names, as typed
 * @returns {Object[]} — the selected stages, still in declaration order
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
 * Run stages concurrently with bounded parallelism, buffering and
 * replaying output in declaration order.
 *
 * Resolves with { results, failed } rather than rejecting — this guarantees
 * the CLI always has access to results so it can print the summary table
 * regardless of failures.
 *
 * @param {Object[]} stages — stages to run
 * @param {function} probeFn — binary availability probe (unused but kept for API consistency)
 * @param {number} concurrency — max concurrent stages (default 4)
 * @param {function} onOutput — called with output chunks (chunk: string)
 * @returns {Promise<{ results: Object[], failed: number }>}
 */
export async function runStagesConcurrent(
  stages,
  _probeFn = isBinaryAvailable,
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
  let resolveEnd;
  const poolEnd = new Promise((resolve) => {
    resolveEnd = resolve;
  });

  // --- Run one stage (with contracts fallback) ---------------------------
  async function runOne(stage, idx) {
    const start = Date.now();

    try {
      const cwd = isAbsolute(stage.cwd) ? stage.cwd : join(process.cwd(), stage.cwd);
      // One shell string, not a hand-rolled split: `cmd` is a literal from the
      // stage table below, and splitting on spaces broke every quoted argument
      // and every `&&` chain.
      // `stage.cmd` is a constant in the `stages` table in this same file; no
      // external input reaches it. The rule matches any non-literal command.
      // nosemgrep: javascript.lang.security.detect-child-process.detect-child-process
      const child = spawn(stage.cmd, {
        cwd,
        shell: true,
      });

      await new Promise((resolve, reject) => {
        child.stdout.on('data', (c) => buffers[idx].push(c));
        child.stderr.on('data', (c) => buffers[idx].push(c));
        child.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`exit ${code}`))));
        child.on('error', reject);
      });

      return { name: stage.name, status: 'PASS', ms: Date.now() - start, cwd: stage.cwd };
    } catch (err) {
      const ms = Date.now() - start;

      // contracts fallback: `hardhat test` can fail on the compile step alone, so
      // `--no-compile` runs the same suite against the artifacts already on disk.
      //
      // It stays a FAIL either way. Reporting PASS because the second attempt
      // passed would hide a broken compile behind a green gate — the exact defect
      // this file's coverage comment warns about. The fallback exists to surface
      // the compile error and the test result together, not to forgive one.
      if (stage.name === 'contracts' && err.message.includes('exit 1')) {
        try {
          const child2 = spawn('npx hardhat test --no-compile', {
            cwd: join(process.cwd(), stage.cwd),
            shell: true,
          });
          await new Promise((resolve, reject) => {
            child2.stdout.on('data', (c) => fallbackBuffer.push(c));
            child2.stderr.on('data', (c) => fallbackBuffer.push(c));
            child2.on('close', (code) =>
              code === 0 ? resolve() : reject(new Error(`exit ${code}`)),
            );
            child2.on('error', reject);
          });
          // The suite passes against stale artifacts; the compile step did not.
          return {
            name: stage.name,
            status: 'FAIL',
            ms,
            cwd: stage.cwd,
            error:
              'hardhat test failed, --no-compile passed: the tests are fine against existing artifacts, the compile step is not',
          };
        } catch (err2) {
          return {
            name: stage.name,
            status: 'FAIL',
            ms,
            cwd: stage.cwd,
            error: err2.message,
          };
        }
      }

      return {
        name: stage.name,
        status: 'FAIL',
        ms,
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
        onOutput('\n--- contracts fallback (npx hardhat test --no-compile) ---\n');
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

// --- Stage table ---------------------------------------------------------

// The gate itself. Direct `pnpm --filter <pkg> test:coverage` calls instead of
// `turbo run test:coverage --force` (ADR-0039): one instrumented run per
// package — the suites run once and the coverage thresholds from each package's
// vitest config fire on that same run — and no turbo layer to cache behind,
// so nothing can report PASS without executing. The `--force` honesty comment
// is retired for the same reason: there is no cache left to distrust.
export const STAGES = [
  {
    name: 'type-check',
    cwd: '.',
    cmd: 'pnpm -w turbo run type-check',
    linux: false,
    skipIf: null,
  },
  { name: 'lint', cwd: '.', cmd: 'pnpm biome check .', linux: false, skipIf: null },
  {
    name: 'layers',
    cwd: '.',
    cmd: 'node scripts/check-layer-imports.mjs',
    linux: false,
    skipIf: null,
  },
  {
    // The ratchet only ratchets if something turns it. It spent months as a
    // hand-run command, and 16 violations accumulated on main with nobody
    // noticing: a gate nobody runs is documentation with a timeout.
    name: 'test-hygiene',
    cwd: '.',
    cmd: 'node scripts/check-test-hygiene.mjs',
    linux: false,
    skipIf: null,
  },
  {
    // Same reason as test-hygiene: the alert contract only protects anything
    // while it runs. A monitor whose log action was renamed stays green
    // forever, which looks exactly like a system that never fails.
    name: 'alerts',
    cwd: '.',
    cmd: 'node --test scripts/check-alert-contract.test.mjs scripts/sync-axiom-monitors.test.mjs scripts/lib/is-main.test.mjs && node scripts/check-alert-contract.mjs',
    linux: false,
    skipIf: null,
  },
  {
    name: 'redis-keyspace',
    cwd: '.',
    cmd: 'pnpm test:redis-keyspace',
    linux: false,
    skipIf: null,
  },
  // The instrumented vitest stages share a group so the pool never runs two of
  // them at once: concurrent runs bound the same port and failed
  // intermittently (measured 2026-11-06: one ci:local run failed all three
  // while each passed alone, the next run passed all three).
  {
    // Fused (ADR-0039): suites run once, instrumented, thresholds on the same run.
    name: 'web-tests',
    cwd: '.',
    cmd: 'pnpm --filter web test:coverage',
    linux: false,
    skipIf: null,
    group: 'tests',
  },
  {
    name: 'worker-tests',
    cwd: '.',
    cmd: 'pnpm --filter worker test:coverage',
    linux: false,
    skipIf: null,
    group: 'tests',
  },
  {
    // packages/shared has a test:coverage script but no test:run script and no
    // stage of its own: before the fuse its suites only ran inside the
    // aggregate coverage stage. They now have their own instrumented run.
    name: 'shared-tests',
    cwd: '.',
    cmd: 'pnpm --filter @cryptoduels/shared test:coverage',
    linux: false,
    skipIf: null,
    group: 'tests',
  },
  {
    // Fast-check invariants over saga atomicity, reaper authority and VRF
    // boundaries — fund-adjacent, and red for weeks because nothing ran them.
    name: 'property-tests',
    cwd: '.',
    cmd: 'pnpm --filter worker test:property',
    linux: false,
    skipIf: null,
    group: 'tests',
  },
  {
    // The tests that prove the bundle gate can fail belong in the gate that must
    // not lie: eight node:test cases existed and nothing ran them.
    name: 'bundle-gate',
    cwd: '.',
    cmd: 'pnpm test:bundle',
    linux: false,
    skipIf: null,
    group: 'tests',
  },
  { name: 'contracts', cwd: 'contracts', cmd: 'pnpm hardhat test', linux: false, skipIf: null },
  { name: 'forge', cwd: 'contracts', cmd: 'forge test', linux: false, skipIf: null },
  {
    name: 'slither',
    cwd: 'contracts',
    cmd: 'slither . --fail-high --exclude-dependencies',
    linux: true,
    skipIf: null,
  },
  {
    name: 'subgraph',
    cwd: 'subgraph',
    cmd: 'npx graph codegen && npx graph build && node --import tsx --test tests-node/game-name.test.ts',
    linux: false,
    skipIf: null,
  },
];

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
    for (const s of stages) {
      const reason =
        s.linux && !process.platform.startsWith('linux')
          ? 'Linux binary (echidna/matchstick/pip) — needs Linux runner'
          : s.cmd.includes('slither') && !isBinaryAvailable('slither')
            ? 'slither not installed locally'
            : s.skipIf
              ? s.skipIf()
              : null;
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
  const { results: runnerResults, failed } = await runStagesConcurrent(
    runnable,
    () => true,
    4,
    (chunk) => {
      if (typeof chunk === 'string' && chunk.length > 0) process.stdout.write(chunk);
    },
  );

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
