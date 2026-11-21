/**
 * ci-local.test.mjs — tests for the pure decision layer and the concurrent runner.
 *
 * Run: node --test scripts/ci-local.test.mjs. Covers: skip classification,
 * order replay, group serialization, failure reporting, the frozen stage
 * table pins (ADR-0039 + R1), the contracts diagnostic fallback, and
 * settle-on-exit for killed children.
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  classifyStages,
  getRunnableStages,
  isBinaryAvailable,
  runStagesConcurrent,
  STAGES,
  selectStages,
} from './ci-local.mjs';

const REPO_ROOT = resolve(join(dirname(fileURLToPath(import.meta.url)), '..'));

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

// --- stage table -------------------------------------------------------

describe('stage table — fused per-package coverage (ADR-0039)', () => {
  // The table is the gate: a wrong command here is a wrong gate. The full
  // table is pinned so the fuse cannot regress into uninstrumented runs plus
  // a turbo --force stage that can lie about PASS from a cache hit.
  const byName = (name) => STAGES.find((s) => s.name === name);

  test('web-tests and worker-tests run the instrumented per-package suites', () => {
    const web = byName('web-tests');
    assert.ok(web, 'web-tests stage must exist');
    assert.equal(web.cmd, 'pnpm --filter web test:coverage');
    const worker = byName('worker-tests');
    assert.ok(worker, 'worker-tests stage must exist');
    assert.equal(worker.cmd, 'pnpm --filter worker test:coverage');
    // The vitest suites serialize: concurrent runs bound the same port.
    assert.equal(web.group, 'tests');
    assert.equal(worker.group, 'tests');
  });

  test('shared-tests exists and runs the shared instrumented suite in the tests group', () => {
    const shared = byName('shared-tests');
    assert.ok(shared, 'a shared-tests stage must exist');
    assert.equal(shared.cmd, 'pnpm --filter @cryptoduels/shared test:coverage');
    assert.equal(shared.group, 'tests');
  });

  test('contracts-coverage restores contracts forge coverage to the gate', () => {
    const cov = byName('contracts-coverage');
    assert.ok(cov, 'a contracts-coverage stage must exist');
    assert.equal(cov.cmd, 'pnpm --filter @cryptoduels/contracts test:coverage');
    // Forge test and forge coverage both write to the contracts out/ dir:
    // the group serializes them; no vitest port is bound, so not the tests group.
    assert.equal(cov.group, 'forge');
    assert.equal(cov.cwd, '.');
  });

  test('there is no standalone coverage stage', () => {
    assert.equal(byName('coverage'), undefined, 'the aggregate coverage stage must be gone');
  });

  test('the full stage name set is pinned in declaration order', () => {
    assert.deepEqual(
      STAGES.map((s) => s.name),
      [
        'type-check',
        'lint',
        'layers',
        'test-hygiene',
        'alerts',
        'redis-keyspace',
        'web-tests',
        'worker-tests',
        'shared-tests',
        'property-tests',
        'bundle-gate',
        'contracts',
        'forge',
        'contracts-coverage',
        'slither',
        'subgraph',
      ],
    );
  });

  test('stage working directories and the linux flag are pinned', () => {
    assert.equal(byName('slither').linux, true);
    assert.equal(byName('contracts').cwd, 'contracts');
    assert.equal(byName('forge').cwd, 'contracts');
    assert.equal(byName('subgraph').cwd, 'subgraph');
    assert.equal(byName('type-check').cwd, '.');
  });

  test('no stage forces a task or runs an uninstrumented test:run', () => {
    // The gate's vitest suites run instrumented only (test:coverage):
    // test:run stays a dev-loop command, outside the table.
    for (const s of STAGES) {
      assert.ok(!s.cmd.includes('--force'), `stage ${s.name} must not use --force: ${s.cmd}`);
      assert.ok(
        !/test:run\b/.test(s.cmd),
        `stage ${s.name} must not run uninstrumented test:run: ${s.cmd}`,
      );
    }
  });

  test('every workspace package with a test:coverage script is covered by a stage', () => {
    // Enumeration guard: a new package with a test:coverage script fails this
    // test until a stage covers it — the guard working, not a defect. The
    // root's test:coverage is a turbo passthrough, not a package suite.
    const out = execFileSync('pnpm', ['ls', '-r', '--json', '--depth', '-1'], {
      encoding: 'utf8',
      cwd: REPO_ROOT,
    });
    const uncovered = [];
    for (const pkg of JSON.parse(out)) {
      if (resolve(pkg.path) === REPO_ROOT) continue;
      const scripts =
        JSON.parse(readFileSync(join(pkg.path, 'package.json'), 'utf8')).scripts ?? {};
      if (!scripts['test:coverage']) continue;
      const covered = STAGES.some((s) => s.cmd.includes(`--filter ${pkg.name} test:coverage`));
      if (!covered) uncovered.push(pkg.name);
    }
    assert.equal(
      uncovered.length,
      0,
      `test:coverage packages with no stage: ${uncovered.join(', ')}`,
    );
  });

  test('the stage table is frozen — the gate cannot be mutated in flight', () => {
    assert.throws(() => {
      STAGES.push({});
    }, TypeError);
    assert.throws(() => {
      STAGES[0].cmd = 'x';
    }, TypeError);
    assert.equal(STAGES[0].cmd, 'pnpm -w turbo run type-check');
  });
});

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

    assert.equal(skipped.length, 0);
    assert.equal(runnable.length, 1);
    assert.equal(runnable[0].name, 'conditional-ok');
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
    ]);

    const slowIdx = output.indexOf('SLOW');
    const fastIdx = output.indexOf('FAST');
    assert.ok(slowIdx < fastIdx, `slow before fast; slow=${slowIdx} fast=${fastIdx}`);

    rm(dir);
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
    ]);

    assert.equal(results.length, 1);
    assert.equal(results[0].status, 'PASS');
    assert.match(output, /CMD1/, 'first command must execute');
    assert.match(output, /CMD2/, 'second command must execute');
    assert.match(output, /DONE/, 'the && tail must execute (requires shell:true)');

    rm(dir);
  });

  test('runStagesConcurrent always resolves (never throws on failure)', async () => {
    // Defect 2: the runner must return results, not throw.
    const dir = mk();
    let threw = false;
    try {
      await runAndCapture([st('fail', `node ${writeScript(dir, 'FAIL_STAGE', { exitCode: 42 })}`)]);
    } catch {
      threw = true;
    }

    assert.equal(threw, false, 'runStagesConcurrent must resolve, not throw');
    rm(dir);
  });

  test('summary still prints on failure: results contain failures, failed count > 0', async () => {
    const dir = mk();
    const result = await runAndCapture([
      st('pass', `node ${writeScript(dir, 'PASS_OUT')}`),
      st('fail', `node ${writeScript(dir, 'FAIL_OUT', { exitCode: 42 })}`),
    ]);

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

    rm(dir);
  });

  test('concurrent runner overlaps: 3 stages finish faster than 3x single', async () => {
    // Relative budget (single * factor) so the assertion is machine-speed
    // independent; absolute ms budgets fail on slow CI runners.
    const dir = mk();
    const sleep = `node ${writeScript(dir, 'sleep', { delay: 300 })}`;

    const runAndMeasure = async (s) => {
      const start = Date.now();
      await runAndCapture(s);
      return Date.now() - start;
    };

    const single = await runAndMeasure([st('one', sleep)]);
    const batch = await runAndMeasure([st('a', sleep), st('b', sleep), st('c', sleep)]);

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

    rm(dir);
  });

  test('respects concurrency cap: 2 stages with cap=2 take ~one sleep', async () => {
    const dir = mk();
    const cap = `node ${writeScript(dir, 'cap', { delay: 300 })}`;
    const stages = [st('a', cap), st('b', cap)];

    const start = Date.now();
    await runAndCapture(stages, 2);
    const elapsed = Date.now() - start;

    assert.ok(
      elapsed < 600,
      `cap=2 should run in parallel; took ${elapsed}ms (sequential floor 600ms)`,
    );

    rm(dir);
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

    await runAndCapture([
      st('a', `node ${script('a')}`, { group: 'tests' }),
      st('b', `node ${script('b')}`, { group: 'tests' }),
    ]);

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

    rm(dir);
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
    assert.match(output, /--- contracts fallback/, 'fallback output must carry its label');
    assert.match(output, /FB_OK/, 'the injected fallback command must actually run');

    // The fallback triggers on any non-zero exit, not only exit 1.
    const r2 = await runAndCapture([
      st('contracts', `node ${writeScript(dir, 'FB_FAIL2', { exitCode: 42 })}`, {
        cwd: dir,
        fallbackCmd: `node ${ok}`,
      }),
    ]);
    assert.equal(r2.results[0].status, 'FAIL');
    assert.match(
      r2.results[0].error,
      /compile step is not/,
      'fallback must trigger on any non-zero exit',
    );

    rm(dir);
  });

  test('a stage whose child kills itself still settles on exit (no hang)', async () => {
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
});
