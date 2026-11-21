/**
 * ci-local.test.mjs — tests for the pure decision layer and the concurrent runner.
 *
 * Run: node --test scripts/ci-local.test.mjs
 *
 * Tests target:
 *   S6 — shouldSkip skips when probe says binary is missing
 *   S5 — runnable stage list preserves declaration order
 *   S5 — concurrent runner overlaps
 *   S7 — output is replayed in declaration order
 *   S5 — a failing stage still reports and summary prints
 *   Defect 1 — multi-command stages (&&) execute fully with shell:true
 *   Defect 2 — summary prints even when a stage fails (runner resolves, not throws)
 *   Defect 4 — classifyStages honours skipIf
 *   ADR-0039 — stage table pins the fused per-package coverage stages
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
  STAGES,
  selectStages,
} from './ci-local.mjs';

describe('stage table — fused per-package coverage (ADR-0039)', () => {
  // The table is the gate: a wrong command here is a wrong gate. Pin the
  // fused stage table so the fuse cannot regress into two uninstrumented runs
  // plus a turbo --force stage that can lie about PASS from a cache hit.
  const byName = (name) => STAGES.find((s) => s.name === name);

  test('web-tests and worker-tests run the instrumented per-package suites', () => {
    assert.equal(byName('web-tests').cmd, 'pnpm --filter web test:coverage');
    assert.equal(byName('worker-tests').cmd, 'pnpm --filter worker test:coverage');
  });

  test('shared-tests exists and runs the shared instrumented suite in the tests group', () => {
    const shared = byName('shared-tests');
    assert.ok(shared, 'a shared-tests stage must exist');
    assert.equal(shared.cmd, 'pnpm --filter @cryptoduels/shared test:coverage');
    assert.equal(shared.group, 'tests');
  });

  test('there is no standalone coverage stage', () => {
    assert.equal(byName('coverage'), undefined, 'the aggregate coverage stage must be gone');
  });

  test('no stage uses --force on a test task', () => {
    for (const s of STAGES) {
      const runsTestTask = /test:(run|coverage|property)/.test(s.cmd);
      assert.ok(
        !runsTestTask || !s.cmd.includes('--force'),
        `stage ${s.name} must not force a test task (direct pnpm --filter calls have no cache): ${s.cmd}`,
      );
    }
  });
});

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
    // The whole point is to avoid a 3-minute full gate; silently falling back
    // to it after a typo would waste exactly the time the flag exists to save.
    assert.throws(() => selectStages(stages, ['web-test']), /web-test/);
    assert.throws(() => selectStages(stages, ['web-test']), /web-tests/);
  });
});

// --- helpers -----------------------------------------------------------

/** Write a Node.js script that prints a tag and exits. */
function writeScript(dir, tag, { delay = 0, exitCode = 0, body = undefined } = {}) {
  const lines = [];
  if (body !== undefined) {
    // Custom body: the caller supplies the statements (already async-aware).
    lines.push(`import { appendFileSync } from 'node:fs';`);
    lines.push('(async () => {');
    for (const statement of body) lines.push(`  ${statement}`);
    lines.push(`  process.exit(${exitCode});`);
    lines.push('})();');
  } else if (delay > 0) {
    lines.push(`(async () => {`);
    lines.push(`  await new Promise(r => setTimeout(r, ${delay}));`);
    lines.push(`  console.log("${tag}");`);
    lines.push(`  process.exit(${exitCode});`);
    lines.push(`})();`);
  } else {
    lines.push(`console.log("${tag}");`);
    lines.push(`process.exit(${exitCode});`);
  }
  const name = tag.replace(/[^a-zA-Z0-9_-]/g, '_');
  const path = join(dir, `${name}.mjs`);
  writeFileSync(path, lines.join('\n'), { encoding: 'utf8' });
  return path;
}

// --- pure decision layer ------------------------------------------------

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
    const alwaysUnavailable = () => false;
    const stages = [
      { name: 'slither-stub', cwd: '.', cmd: 'slither --version', linux: false, skipIf: null },
    ];
    const { skipped, runnable } = classifyStages(stages, alwaysUnavailable);

    assert.equal(skipped.length, 1, 'expected one skipped stage');
    assert.equal(skipped[0].name, 'slither-stub');
    assert.ok(skipped[0].skipReason?.includes('slither'), 'reason mentions slither');
    assert.equal(runnable.length, 0, 'nothing runnable');
  });

  test('runs when probe says the binary is present', () => {
    const alwaysAvailable = () => true;
    const stages = [
      { name: 'slither-stub', cwd: '.', cmd: 'slither --version', linux: false, skipIf: null },
    ];
    const { skipped, runnable } = classifyStages(stages, alwaysAvailable);

    assert.equal(skipped.length, 0, 'nothing skipped');
    assert.equal(runnable.length, 1, 'one runnable stage');
    assert.equal(runnable[0].name, 'slither-stub');
  });

  test('skips Linux-only stages on non-Linux', () => {
    const alwaysAvailable = () => true;
    const stages = [{ name: 'forge', cwd: '.', cmd: 'forge test', linux: true, skipIf: null }];
    const { skipped, runnable } = classifyStages(stages, alwaysAvailable);

    assert.equal(skipped.length, 1);
    assert.equal(skipped[0].name, 'forge');
    assert.ok(skipped[0].skipReason.includes('Linux'), 'reason mentions Linux');
    assert.equal(runnable.length, 0);
  });

  test('honours skipIf — stage with skipIf returning a reason is skipped', () => {
    const alwaysAvailable = () => true;
    const stages = [
      {
        name: 'conditional',
        cwd: '.',
        cmd: 'node conditional.mjs',
        linux: false,
        skipIf: () => 'conditionally disabled by policy',
      },
    ];
    const { skipped, runnable } = classifyStages(stages, alwaysAvailable);

    assert.equal(skipped.length, 1);
    assert.equal(skipped[0].name, 'conditional');
    assert.equal(skipped[0].skipReason, 'conditionally disabled by policy');
    assert.equal(runnable.length, 0);
  });

  test('skipIf returning null means run', () => {
    const alwaysAvailable = () => true;
    const stages = [
      {
        name: 'conditional-ok',
        cwd: '.',
        cmd: 'node conditional.mjs',
        linux: false,
        skipIf: () => null,
      },
    ];
    const { skipped, runnable } = classifyStages(stages, alwaysAvailable);

    assert.equal(skipped.length, 0);
    assert.equal(runnable.length, 1);
    assert.equal(runnable[0].name, 'conditional-ok');
  });
});

describe('getRunnableStages', () => {
  test('preserves declaration order', () => {
    const stages = [
      { name: 'z-last', cwd: '.', cmd: 'node x.mjs', linux: false, skipIf: null },
      { name: 'm-mid', cwd: '.', cmd: 'node y.mjs', linux: false, skipIf: null },
      { name: 'a-first', cwd: '.', cmd: 'node z.mjs', linux: false, skipIf: null },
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
      { name: 'always-run', cwd: '.', cmd: 'node x.mjs', linux: false, skipIf: null },
      { name: 'linux-only', cwd: '.', cmd: 'forge test', linux: true, skipIf: null },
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
    const stagedir = mkdtempSync(join(tmpdir(), 'ci-local-test-'));
    const slowPath = writeScript(stagedir, 'SLOW', { delay: 500 });
    const fastPath = writeScript(stagedir, 'FAST', { delay: 0 });

    const stages = [
      { name: 'slow', cwd: '.', cmd: `node ${slowPath}`, linux: false, skipIf: null },
      { name: 'fast', cwd: '.', cmd: `node ${fastPath}`, linux: false, skipIf: null },
    ];

    let output = '';
    await runStagesConcurrent(
      stages,
      () => true,
      4,
      (chunk) => {
        output += chunk;
      },
    );

    const slowIdx = output.indexOf('SLOW');
    const fastIdx = output.indexOf('FAST');
    assert.ok(
      slowIdx < fastIdx,
      `slow must come before fast in output; slow=${slowIdx} fast=${fastIdx}`,
    );

    rmSync(stagedir, { recursive: true, force: true });
  });

  test('multi-command stage (&&) executes all commands with shell:true', async () => {
    // Defect 1: spawn without shell passes "&&" as literal argument.
    // With shell:true, compound commands work correctly.
    const stagedir = mkdtempSync(join(tmpdir(), 'ci-local-test-'));

    // Write a script that prints two tokens
    const multiScript = join(stagedir, 'multi.mjs');
    writeFileSync(multiScript, `console.log("CMD1");\nconsole.log("CMD2");\nprocess.exit(0);`, {
      encoding: 'utf8',
    });

    // Simulate a compound command like the subgraph stage:
    // `node script && echo DONE` — both parts must execute.
    const stageCmd = `node ${multiScript} && echo DONE`;
    const stages = [{ name: 'multi', cwd: '.', cmd: stageCmd, linux: false, skipIf: null }];

    let output = '';
    const result = await runStagesConcurrent(
      stages,
      () => true,
      4,
      (chunk) => {
        output += chunk;
      },
    );

    assert.equal(result.results.length, 1);
    assert.equal(result.results[0].status, 'PASS');
    assert.match(output, /CMD1/, 'first command must execute');
    assert.match(output, /CMD2/, 'second command must execute');
    assert.match(output, /DONE/, 'the && tail must execute (requires shell:true)');

    rmSync(stagedir, { recursive: true, force: true });
  });

  test('runStagesConcurrent always resolves (never throws on failure)', async () => {
    // Defect 2: the runner must return results, not throw.
    // The CLI handles failure counts and always prints summary.
    const stagedir = mkdtempSync(join(tmpdir(), 'ci-local-test-'));
    const failPath = writeScript(stagedir, 'FAIL_STAGE', { exitCode: 42 });

    const stages = [
      { name: 'fail', cwd: '.', cmd: `node ${failPath}`, linux: false, skipIf: null },
    ];

    // Must NOT throw — it resolves with { results, failed }
    let threw = false;
    try {
      await runStagesConcurrent(
        stages,
        () => true,
        4,
        () => {},
      );
    } catch {
      threw = true;
    }

    assert.equal(threw, false, 'runStagesConcurrent must resolve, not throw');
    rmSync(stagedir, { recursive: true, force: true });
  });

  test('summary still prints on failure: results contain failures, failed count > 0', async () => {
    // Defect 2: runner must return results (including failures) so CLI can always print summary.
    const stagedir = mkdtempSync(join(tmpdir(), 'ci-local-test-'));
    const passPath = writeScript(stagedir, 'PASS_OUT', { exitCode: 0 });
    const failPath = writeScript(stagedir, 'FAIL_OUT', { exitCode: 42 });

    const stages = [
      { name: 'pass', cwd: '.', cmd: `node ${passPath}`, linux: false, skipIf: null },
      { name: 'fail', cwd: '.', cmd: `node ${failPath}`, linux: false, skipIf: null },
    ];

    let output = '';
    const result = await runStagesConcurrent(
      stages,
      () => true,
      4,
      (chunk) => {
        output += chunk;
      },
    );

    // Must be an object with results and failed (not a plain resolved value)
    assert.ok(
      result && typeof result === 'object' && 'results' in result && 'failed' in result,
      'runner must return { results, failed }',
    );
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
    assert.match(output, /PASS_OUT/, 'passing stage must report');
    assert.match(output, /FAIL_OUT/, 'failing stage must report');

    rmSync(stagedir, { recursive: true, force: true });
  });

  test('concurrent runner overlaps: 3 stages finish faster than 3x single', async () => {
    // Calibrated against this machine: measure one sleep, then three concurrent sleeps.
    // If concurrent, batch ≈ 1× single; if sequential, batch ≈ 3× single.
    // Half-way between is the boundary — machine speed cancels out.
    //
    // Rationale: absolute millisecond budgets fail on slow CI runners and are
    // meaningless across machines. A relative budget (single * factor) is correct.
    // See Engram memory 6550 for why absolute budgets are a defect.
    const stagedir = mkdtempSync(join(tmpdir(), 'ci-local-test-'));

    const sleepPath = writeScript(stagedir, 'sleep', { delay: 300 });

    const singleStage = [
      { name: 'one', cwd: '.', cmd: `node ${sleepPath}`, linux: false, skipIf: null },
    ];
    const batchStage = [
      { name: 'a', cwd: '.', cmd: `node ${sleepPath}`, linux: false, skipIf: null },
      { name: 'b', cwd: '.', cmd: `node ${sleepPath}`, linux: false, skipIf: null },
      { name: 'c', cwd: '.', cmd: `node ${sleepPath}`, linux: false, skipIf: null },
    ];

    const runAndMeasure = async (s) => {
      const start = Date.now();
      await runStagesConcurrent(
        s,
        () => true,
        4,
        () => {},
      );
      return Date.now() - start;
    };

    const single = await runAndMeasure(singleStage);
    const batch = await runAndMeasure(batchStage);

    // Sequential floor: single * 2 (conservative, allows for startup overhead)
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

    rmSync(stagedir, { recursive: true, force: true });
  });

  test('respects concurrency cap: 2 stages with cap=2 take ~one sleep', async () => {
    const stagedir = mkdtempSync(join(tmpdir(), 'ci-local-test-'));

    const capPath = writeScript(stagedir, 'cap', { delay: 300 });

    const stages = [
      { name: 'a', cwd: '.', cmd: `node ${capPath}`, linux: false, skipIf: null },
      { name: 'b', cwd: '.', cmd: `node ${capPath}`, linux: false, skipIf: null },
    ];

    const start = Date.now();
    await runStagesConcurrent(
      stages,
      () => true,
      2,
      () => {},
    );
    const elapsed = Date.now() - start;

    // Sequential would be 0.6s+. Concurrent cap 2 means ~0.3s.
    assert.ok(
      elapsed < 600,
      `cap=2 should run in parallel; took ${elapsed}ms (sequential floor 600ms)`,
    );

    rmSync(stagedir, { recursive: true, force: true });
  });

  test('stages in the same group never overlap', async () => {
    // web-tests, worker-tests, shared-tests and the other tests-group stages run
    // vitest suites. Running them concurrently made two processes bind the same
    // port and fail, and made ci:local report failures that no suite reproduces
    // on its own.
    const stagedir = mkdtempSync(join(tmpdir(), 'ci-local-group-'));
    const trace = join(stagedir, 'trace.txt');
    const script = (tag) =>
      writeScript(stagedir, `group-${tag}`, {
        body: [
          `appendFileSync(${JSON.stringify(trace)}, "start-${tag}\\n");`,
          'await new Promise(r => setTimeout(r, 120));',
          `appendFileSync(${JSON.stringify(trace)}, "end-${tag}\\n");`,
        ],
      });

    const stages = [
      {
        name: 'a',
        cwd: '.',
        cmd: `node ${script('a')}`,
        linux: false,
        skipIf: null,
        group: 'tests',
      },
      {
        name: 'b',
        cwd: '.',
        cmd: `node ${script('b')}`,
        linux: false,
        skipIf: null,
        group: 'tests',
      },
    ];

    await runStagesConcurrent(
      stages,
      () => true,
      4,
      () => {},
    );

    const order = readFileSync(trace, 'utf8').trim().split('\n');
    assert.equal(order.length, 4, `expected 4 trace lines, got ${order.join(',')}`);
    // No interleaving: every start is immediately followed by its own end.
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

    rmSync(stagedir, { recursive: true, force: true });
  });
});
