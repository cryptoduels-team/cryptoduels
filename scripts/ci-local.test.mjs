/**
 * ci-local.test.mjs — concurrent runner (ADR-0039).
 *
 * Run: node --test scripts/ci-local.test.mjs. Covers: order replay, group
 * serialization, failure reporting, the contracts fallback, settle-on-close,
 * and the per-stage watchdog. Pure decision-layer tests:
 * scripts/ci-local.decision.test.mjs. Stage-table pins and the --list glue:
 * scripts/ci-local.stages.test.mjs.
 */
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, test } from 'node:test';
import { mk, rm, runAndCapture, st, writeScript } from './lib/ci-local-test-utils.mjs';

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
    // Regression: spawn without shell passes "&&" as a literal argument.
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
    // Regression: the runner must return results, not throw.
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

    try {
      await runAndCapture([
        st('a', `node ${script('a')}`, { group: 'tests' }),
        st('b', `node ${script('b')}`, { group: 'tests' }),
      ]);
      // Read the trace in the test body after the await: a finally that read
      // the file masked the original error with a read error.
      const order = readFileSync(trace, 'utf8').trim().split('\n');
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
    } finally {
      rm(dir);
    }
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

  test('a watchdog-killed contracts stage FAILs fast without the fallback', async () => {
    // The kill comes from the watchdog on both platforms: a watchdog-killed
    // attempt cannot be diagnosed by the ~80 s re-run. The fallback is gated
    // on the explicit killedByWatchdog flag — a taskkilled Windows wrapper
    // exits with a real code and no signal, so inferring the kill from
    // exitCode/signal would re-open the fallback.
    const dir = mk();
    const ok = writeScript(dir, 'FB_OK');
    const sleeper = writeScript(dir, 'SLEEPER', { delay: 3000 });

    const result = await runAndCapture([
      st('contracts', `node ${sleeper}`, { timeoutMs: 300, fallbackCmd: `node ${ok}` }),
    ]).finally(() => rm(dir));

    assert.equal(result.results[0].status, 'FAIL');
    assert.match(
      result.results[0].error,
      /watchdog/,
      'error must name the watchdog kill, not a fallback outcome',
    );
    assert.equal(
      result.results[0].killedByWatchdog,
      true,
      'the watchdog kill must be flagged on the result',
    );
    assert.ok(
      !result.output.includes('--- contracts fallback'),
      'a watchdog-killed first attempt must not run the fallback',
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
      process.platform === 'win32'
        ? 'output must survive into the replayed output'
        : 'the marker written after the child exit must settle on close and survive into the replayed output',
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
    assert.match(
      result.results[0].error,
      /watchdog|killed by|timeout/,
      'error must name the watchdog kill',
    );
    assert.equal(result.results[0].killedByWatchdog, true, 'a watchdog kill must be flagged');
  });

  test('the contracts fallback child runs under the same watchdog and FAILs fast', async () => {
    // The watchdog covers both attempts: a fallback that hangs must FAIL
    // within the stage budget, not when it eventually finishes on its own.
    const dir = mk();
    const failScript = writeScript(dir, 'FB_FAIL_FAST', { exitCode: 1 });
    const sleeper = writeScript(dir, 'FB_SLEEP', { delay: 10_000 });
    const start = Date.now();
    const result = await Promise.race([
      runAndCapture([
        st('contracts', `node ${failScript}`, {
          timeoutMs: 400,
          fallbackCmd: `node ${sleeper}`,
        }),
      ]),
      new Promise((_, reject) => {
        const t = setTimeout(
          () => reject(new Error('fallback hung — the fallback child has no watchdog')),
          6000,
        );
        t.unref();
      }),
    ]).finally(() => rm(dir));
    const elapsed = Date.now() - start;

    assert.equal(result.results[0].status, 'FAIL');
    assert.ok(
      elapsed < 2000,
      `the fallback watchdog must fire within the stage budget; took ${elapsed}ms`,
    );
    assert.match(
      result.results[0].error,
      /exit 1; fallback: watchdog/,
      'the fallback failure must name the watchdog kill',
    );
    assert.equal(
      result.results[0].killedByWatchdog,
      true,
      'a watchdog-killed fallback must be flagged',
    );
  });

  test('a pipe held by a grandchild settles on the 2 s backstop, not when the holder gives up', {
    skip:
      process.platform === 'win32'
        ? 'orphaned grandchildren do not hold the inherited pipe on Windows'
        : false,
  }, async () => {
    // The backstop fires at 'exit' + BACKSTOP_MS: a grandchild holding the
    // pipe must not stretch the stage to the holder's lifetime.
    const dir = mk();
    const grand = join(dir, 'hold-grand.mjs');
    writeFileSync(grand, 'setTimeout(() => process.exit(0), 4000);\n');
    const parent = join(dir, 'hold-parent.mjs');
    writeFileSync(
      parent,
      `import { spawn } from 'node:child_process';\n` +
        `spawn(process.execPath, [${JSON.stringify(grand)}], { stdio: 'inherit' });\n` +
        `process.exit(1);\n`,
    );
    const start = Date.now();
    const result = await runAndCapture([st('hold', `node ${parent}`, { cwd: dir })]).finally(() =>
      rm(dir),
    );
    const elapsed = Date.now() - start;

    assert.equal(result.results[0].status, 'FAIL', 'the non-zero exit must still be a FAIL');
    assert.ok(elapsed < 3500, `the backstop must settle at ~2 s, not ~4 s; took ${elapsed}ms`);
  });
});
