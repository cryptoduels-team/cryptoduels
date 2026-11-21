/**
 * ci-local.test.mjs — pure decision layer and concurrent runner (ADR-0039).
 *
 * Run: node --test scripts/ci-local.test.mjs. Covers: skip classification,
 * order replay, group serialization, failure reporting, the contracts
 * fallback, settle-on-close, and the per-stage watchdog.
 * Stage-table pins and the --list glue: scripts/ci-local.stages.test.mjs.
 */
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, test } from 'node:test';
import {
  classifyStages,
  getRunnableStages,
  isBinaryAvailable,
  runStagesConcurrent,
  selectStages,
} from './ci-local.mjs';

// --- helpers -----------------------------------------------------------

/** Minimal stage literal; callers override fields via extra. */
const st = (name, cmd, extra = {}) => ({
  name,
  cwd: '.',
  cmd,
  linux: false,
  skipIf: null,
  ...extra,
});

/** Fresh temp dir for stage scripts. */
const mk = () => mkdtempSync(join(tmpdir(), 'ci-local-test-'));

/** Remove a temp dir. */
const rm = (dir) => rmSync(dir, { recursive: true, force: true });

/** Write a Node.js script that prints a tag and exits. */
function writeScript(dir, tag, { delay = 0, exitCode = 0, body } = {}) {
  let main;
  if (body !== undefined) {
    // Custom body: the caller supplies the statements (already async-aware).
    main = `(async () => { ${body.join(' ')} process.exit(${exitCode}); })();`;
  } else if (delay > 0) {
    main =
      `(async () => { await new Promise(r => setTimeout(r, ${delay})); ` +
      `console.log("${tag}"); process.exit(${exitCode}); })();`;
  } else {
    main = `console.log("${tag}"); process.exit(${exitCode});`;
  }
  const pre = body !== undefined ? `import { appendFileSync } from 'node:fs';\n` : '';
  const path = join(dir, `${tag.replace(/[^a-zA-Z0-9_-]/g, '_')}.mjs`);
  writeFileSync(path, `${pre + main}\n`, { encoding: 'utf8' });
  return path;
}

/** Run stages; returns { results, failed, output } with the replayed output. */
async function runAndCapture(stages, concurrency = 4) {
  let output = '';
  const result = await runStagesConcurrent(stages, concurrency, (chunk) => {
    output += chunk;
  });
  return { ...result, output };
}

// --- pure decision layer ------------------------------------------------

describe('selectStages — re-running one stage instead of the whole gate', () => {
  const stages = [
    { name: 'type-check' },
    { name: 'web-tests' },
    { name: 'contracts', cwd: 'contracts' },
  ];

  test('no --only keeps every stage', () => {
    assert.deepEqual(
      selectStages(stages, []).map((s) => s.name),
      ['type-check', 'web-tests', 'contracts'],
    );
  });

  test('names are matched exactly, in declaration order, not in argument order', () => {
    assert.deepEqual(
      selectStages(stages, ['contracts', 'web-tests']).map((s) => s.name),
      ['web-tests', 'contracts'],
    );
  });

  test('an unknown name fails loudly instead of running the full gate', () => {
    // Falling back to the full gate after a typo would waste exactly the
    // time the flag exists to save.
    assert.throws(() => selectStages(stages, ['web-test']), /web-test/);
    assert.throws(() => selectStages(stages, ['web-test']), /web-tests/);
  });
});

describe('isBinaryAvailable', () => {
  test('returns true for an installed binary (sh)', () => {
    assert.equal(isBinaryAvailable('sh'), true);
  });

  test('returns false for a non-existent binary', () => {
    assert.equal(isBinaryAvailable('nonexistent-binary-xyz-12345'), false);
  });
});

describe('classifyStages', () => {
  test('skips when probe says the binary is missing', () => {
    const { skipped, runnable } = classifyStages(
      [st('slither-stub', 'slither --version')],
      () => false,
    );

    assert.equal(skipped.length, 1, 'expected one skipped stage');
    assert.equal(skipped[0].name, 'slither-stub');
    assert.ok(skipped[0].skipReason?.includes('slither'), 'reason mentions slither');
    assert.equal(runnable.length, 0, 'nothing runnable');
  });

  test('runs when probe says the binary is present', () => {
    const { skipped, runnable } = classifyStages(
      [st('slither-stub', 'slither --version')],
      () => true,
    );

    assert.equal(skipped.length, 0, 'nothing skipped');
    assert.equal(runnable.length, 1, 'one runnable stage');
    assert.equal(runnable[0].name, 'slither-stub');
  });

  test('skips Linux-only stages on non-Linux', () => {
    const { skipped, runnable } = classifyStages(
      [st('forge', 'forge test', { linux: true })],
      () => true,
    );

    assert.equal(skipped.length, 1);
    assert.equal(skipped[0].name, 'forge');
    assert.ok(skipped[0].skipReason.includes('Linux'), 'reason mentions Linux');
    assert.equal(runnable.length, 0);
  });

  test('honours skipIf — stage with skipIf returning a reason is skipped', () => {
    const { skipped, runnable } = classifyStages(
      [
        st('conditional', 'node conditional.mjs', {
          skipIf: () => 'conditionally disabled by policy',
        }),
      ],
      () => true,
    );

    assert.equal(skipped.length, 1);
    assert.equal(skipped[0].name, 'conditional');
    assert.equal(skipped[0].skipReason, 'conditionally disabled by policy');
    assert.equal(runnable.length, 0);
  });

  test('skipIf returning null means run', () => {
    const { skipped, runnable } = classifyStages(
      [st('conditional-ok', 'node conditional.mjs', { skipIf: () => null })],
      () => true,
    );

    assert.equal(skipped.length, 0, 'nothing skipped');
    assert.equal(runnable.length, 1, 'one runnable stage');
  });
});

describe('getRunnableStages', () => {
  test('preserves declaration order', () => {
    const stages = [
      st('z-last', 'node x.mjs'),
      st('m-mid', 'node y.mjs'),
      st('a-first', 'node z.mjs'),
    ];
    const runnable = getRunnableStages(stages, () => true);

    assert.deepEqual(
      runnable.map((s) => s.name),
      ['z-last', 'm-mid', 'a-first'],
      'order must match declaration order',
    );
  });

  test('excludes Linux-only stages', () => {
    const stages = [
      st('always-run', 'node x.mjs'),
      st('linux-only', 'forge test', { linux: true }),
    ];
    const runnable = getRunnableStages(stages, () => true);

    assert.ok(
      runnable.some((s) => s.name === 'always-run'),
      "'always-run' must be runnable",
    );
    assert.ok(
      !runnable.some((s) => s.name === 'linux-only') || process.platform.startsWith('linux'),
      "'linux-only' is only runnable on Linux",
    );
  });
});

// --- concurrent runner --------------------------------------------------

describe('runStagesConcurrent', () => {
  test('output is replayed in declaration order when stages finish out of order', async () => {
    const dir = mk();
    const { output } = await runAndCapture([
      st('slow', `node ${writeScript(dir, 'SLOW', { delay: 500 })}`),
      st('fast', `node ${writeScript(dir, 'FAST')}`),
    ]).finally(() => rm(dir));

    const slowIdx = output.indexOf('SLOW');
    const fastIdx = output.indexOf('FAST');
    assert.ok(slowIdx < fastIdx, `slow before fast; slow=${slowIdx} fast=${fastIdx}`);
  });

  test('multi-command stage (&&) executes all commands with shell:true', async () => {
    // Defect 1: spawn without shell passes "&&" as a literal argument.
    const dir = mk();
    const multiScript = join(dir, 'multi.mjs');
    writeFileSync(multiScript, `console.log("CMD1");\nconsole.log("CMD2");\nprocess.exit(0);`, {
      encoding: 'utf8',
    });

    const { results, output } = await runAndCapture([
      st('multi', `node ${multiScript} && echo DONE`),
    ]).finally(() => rm(dir));

    assert.equal(results.length, 1);
    assert.equal(results[0].status, 'PASS');
    assert.match(output, /CMD1/, 'first command must execute');
    assert.match(output, /CMD2/, 'second command must execute');
    assert.match(output, /DONE/, 'the && tail must execute (requires shell:true)');
  });

  test('runStagesConcurrent always resolves (never throws on failure)', async () => {
    // Defect 2: the runner must return results, not throw.
    const dir = mk();
    let threw = false;
    try {
      await runAndCapture([
        st('fail', `node ${writeScript(dir, 'FAIL_STAGE', { exitCode: 42 })}`),
      ]).finally(() => rm(dir));
    } catch {
      threw = true;
    }

    assert.equal(threw, false, 'runStagesConcurrent must resolve, not throw');
  });

  test('summary still prints on failure: results contain failures, failed count > 0', async () => {
    const dir = mk();
    const result = await runAndCapture([
      st('pass', `node ${writeScript(dir, 'PASS_OUT')}`),
      st('fail', `node ${writeScript(dir, 'FAIL_OUT', { exitCode: 42 })}`),
    ]).finally(() => rm(dir));

    // Must be an object with results and failed (not a plain resolved value)
    assert.ok('results' in result && 'failed' in result, 'runner must return { results, failed }');
    assert.equal(result.results.length, 2, 'both stages must be in results');
    assert.ok(
      result.results.some((r) => r.status === 'PASS'),
      'passing stage must be recorded',
    );
    assert.ok(
      result.results.some((r) => r.status === 'FAIL'),
      'failing stage must be recorded',
    );
    assert.equal(result.failed, 1, 'failed count must be 1');
    assert.match(result.output, /PASS_OUT/, 'passing stage must report');
    assert.match(result.output, /FAIL_OUT/, 'failing stage must report');
  });

  test('concurrent runner overlaps: 3 stages finish faster than 3x single', async () => {
    // Relative budget (single * factor) so the assertion is machine-speed
    // independent; absolute ms budgets fail on slow CI runners.
    const dir = mk();
    const sleep = `node ${writeScript(dir, 'sleep', { delay: 300 })}`;

    const measure = async (s) => {
      const start = Date.now();
      await runAndCapture(s);
      return Date.now() - start;
    };

    const single = await measure([st('one', sleep)]);
    const batch = await measure([st('a', sleep), st('b', sleep), st('c', sleep)]).finally(() =>
      rm(dir),
    );

    const sequentialFloor = single * 2.2;
    assert.ok(
      batch < sequentialFloor,
      `3 concurrent sleeps took ${batch}ms vs sequential floor ${Math.round(sequentialFloor)}ms ` +
        `(single=${single}ms) — batch is not concurrent`,
    );
    assert.ok(
      batch < single * 3,
      `batch took ${batch}ms, single took ${single}ms — should be < 3x single`,
    );
  });

  test('respects concurrency cap: 2 stages with cap=2 take ~one sleep', async () => {
    const dir = mk();
    const cap = `node ${writeScript(dir, 'cap', { delay: 300 })}`;

    const measure = async (s) => {
      const start = Date.now();
      await runAndCapture(s, 2);
      return Date.now() - start;
    };

    const single = await measure([st('one', cap)]);
    const elapsed = await measure([st('a', cap), st('b', cap)]).finally(() => rm(dir));

    assert.ok(
      elapsed < single * 2.2,
      `cap=2 should run the pair in ~one sleep; took ${elapsed}ms (single sleep ${single}ms)`,
    );
  });

  test('stages in the same group never overlap', async () => {
    // The tests-group stages run vitest suites; concurrent runs bound the
    // same port and failed intermittently — groups serialize.
    const dir = mk();
    const trace = join(dir, 'trace.txt');
    const script = (tag) =>
      writeScript(dir, `group-${tag}`, {
        body: [
          `appendFileSync(${JSON.stringify(trace)}, "start-${tag}\\n");`,
          'await new Promise(r => setTimeout(r, 120));',
          `appendFileSync(${JSON.stringify(trace)}, "end-${tag}\\n");`,
        ],
      });

    let order;
    await runAndCapture([
      st('a', `node ${script('a')}`, { group: 'tests' }),
      st('b', `node ${script('b')}`, { group: 'tests' }),
    ]).finally(() => {
      order = readFileSync(trace, 'utf8').trim().split('\n');
      rm(dir);
    });

    assert.equal(order.length, 4, `expected 4 trace lines, got ${order.join(',')}`);
    // No interleaving: every start is followed by its own end.
    assert.match(order[0], /^start-(.)$/, `unexpected first line: ${order[0]}`);
    assert.equal(
      order[1],
      `end-${order[0].slice(-1)}`,
      `group stages overlapped: ${order.join(' -> ')}`,
    );
    assert.equal(
      order[3],
      `end-${order[2].slice(-1)}`,
      `group stages overlapped: ${order.join(' -> ')}`,
    );
  });

  test('a failed contracts stage runs its diagnostic fallbackCmd and stays FAIL', async () => {
    // Diagnostic fallback: FAIL either way; the labeled section separates a
    // broken compile from a broken suite.
    const dir = mk();
    const ok = writeScript(dir, 'FB_OK');
    const { results, output } = await runAndCapture([
      st('contracts', `node ${writeScript(dir, 'FB_FAIL', { exitCode: 1 })}`, {
        cwd: dir,
        fallbackCmd: `node ${ok}`,
      }),
    ]);

    assert.equal(results[0].status, 'FAIL', 'the fallback must never forgive the first failure');
    assert.match(
      results[0].error,
      /compile step is not/,
      'error must name the broken compile step, not a fallback crash',
    );
    assert.ok(
      output.includes(`--- contracts fallback (node ${ok})`),
      'the fallback label must name the actual fallback command used',
    );
    assert.match(output, /FB_OK/, 'the injected fallback command must actually run');

    // The fallback triggers on any real non-zero exit, not only exit 1.
    const r2 = await runAndCapture([
      st('contracts', `node ${writeScript(dir, 'FB_FAIL2', { exitCode: 42 })}`, {
        cwd: dir,
        fallbackCmd: `node ${ok}`,
      }),
    ]).finally(() => rm(dir));
    assert.equal(r2.results[0].status, 'FAIL');
    assert.match(
      r2.results[0].error,
      /compile step is not/,
      'fallback must trigger on any non-zero exit',
    );
  });

  test('a signal-killed contracts stage FAILs fast without the fallback', async () => {
    // child.kill() is SIGTERM on every platform: a signalled attempt cannot
    // be diagnosed by the re-run (a self-kill SIGKILL is exit 1, no signal,
    // on Windows — it cannot build this scenario).
    const dir = mk();
    const ok = writeScript(dir, 'FB_OK');
    const sleeper = writeScript(dir, 'SLEEPER', { delay: 3000 });

    // Default cwd: on Windows the watchdog kills the shell wrapper and the
    // orphaned sleeper's cwd would pin the temp dir against rmSync.
    const result = await runAndCapture([
      st('contracts', `node ${sleeper}`, { timeoutMs: 300, fallbackCmd: `node ${ok}` }),
    ]).finally(() => rm(dir));

    assert.equal(result.results[0].status, 'FAIL');
    assert.match(
      result.results[0].error,
      /killed by SIGTERM/,
      'error must name the signal, not a fallback outcome',
    );
    assert.ok(
      !result.output.includes('--- contracts fallback'),
      'a signalled first attempt must not run the fallback',
    );
  });

  test('a failing fallback reports both attempts and includes the fallback duration', async () => {
    const dir = mk();
    const failingFallback = writeScript(dir, 'FB_FAIL_TOO', { delay: 400, exitCode: 7 });

    const result = await runAndCapture([
      st('contracts', `node ${writeScript(dir, 'FIRST_FAIL', { exitCode: 1 })}`, {
        cwd: dir,
        fallbackCmd: `node ${failingFallback}`,
      }),
    ]).finally(() => rm(dir));

    const r = result.results[0];
    assert.equal(r.status, 'FAIL');
    assert.match(
      r.error,
      /exit 1; fallback: exit 7/,
      'both attempts must be attributed, original cause first',
    );
    assert.ok(r.ms >= 400, `result ms must include the fallback duration (got ${r.ms}ms)`);
  });

  test('the tail output of a still-open pipe is retained (settle on close, not exit)', async () => {
    // A grandchild holding the pipe writes the marker after the child's
    // 'exit': settling on 'exit' drops it, on 'close' it is retained.
    // Windows cannot build this window (orphaned grandchildren do not keep
    // the inherited pipe open — measured 2026-11-21): the fast-child marker
    // is pinned there instead.
    const dir = mk();
    let script;
    if (process.platform !== 'win32') {
      const grand = join(dir, 'tail-grand.mjs');
      writeFileSync(grand, "setTimeout(() => console.log('TAIL_MARKER'), 400);\n");
      const parent = join(dir, 'tail-parent.mjs');
      writeFileSync(
        parent,
        `import { spawn } from 'node:child_process';\n` +
          `spawn(process.execPath, [${JSON.stringify(grand)}], { stdio: 'inherit' });\n` +
          `process.exit(0);\n`,
      );
      script = parent;
    } else {
      script = writeScript(dir, 'TAIL_MARKER');
    }

    const { results, output } = await runAndCapture([
      st('tail', `node ${script}`, { cwd: dir }),
    ]).finally(() => rm(dir));

    assert.equal(results[0].status, 'PASS');
    assert.match(
      output,
      /TAIL_MARKER/,
      'the marker written after the child exit must survive into the replayed output',
    );
  });

  test('a stage running past the 2 s backstop window keeps its full output', async () => {
    // The backstop arms at 'exit', never at spawn: destroying the streams of a
    // still-running child truncates its output.
    const dir = mk();
    const late = writeScript(dir, 'LATE_OUT', { delay: 3000 });
    const { results, output } = await runAndCapture([
      st('late', `node ${late}`, { cwd: dir }),
    ]).finally(() => rm(dir));

    assert.equal(results[0].status, 'PASS');
    assert.match(output, /LATE_OUT/, 'output written after the backstop window must survive');
  });

  test('a stage whose child kills itself still settles (no hang)', async () => {
    // SIGKILLed child may not close stdio; the race timeout turns a hang
    // into a failure instead of an infinite test.
    const dir = mk();
    const killer = join(dir, 'self-kill.mjs');
    writeFileSync(killer, "process.kill(process.pid, 'SIGKILL');\n");

    const result = await Promise.race([
      runAndCapture([st('self-kill', `node ${killer}`, { cwd: dir })]),
      new Promise((_, reject) => {
        const t = setTimeout(
          () => reject(new Error('stage hung — exit did not settle the runner')),
          5000,
        );
        t.unref();
      }),
    ]).finally(() => rm(dir));

    assert.equal(result.results[0].status, 'FAIL');
    assert.match(
      result.results[0].error,
      /SIGKILL|exit/,
      'error must name the non-zero termination',
    );
  });

  test('a stage exceeding timeoutMs is killed by the watchdog and FAILs fast', async () => {
    // Per-stage watchdog: a hang becomes a FAIL instead of a dead gate.
    const dir = mk();
    const sleeper = writeScript(dir, 'SLEEPER', { delay: 10_000 });
    const start = Date.now();
    const result = await runAndCapture([st('slow', `node ${sleeper}`, { timeoutMs: 300 })]).finally(
      () => rm(dir),
    );
    const elapsed = Date.now() - start;

    assert.equal(result.results[0].status, 'FAIL', 'a timed-out stage must FAIL, not run to end');
    assert.ok(elapsed < 2000, `watchdog must kill within the margin; took ${elapsed}ms`);
    assert.match(result.results[0].error, /killed by|timeout/, 'error must name the watchdog kill');
  });
});
