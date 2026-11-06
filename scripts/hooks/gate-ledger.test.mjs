/**
 * Gate ledger — the record and the report.
 *
 * Run: node --test scripts/hooks/gate-ledger.test.mjs
 */
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, test } from 'node:test';
import { readLedger, recordGate, silentGates, summarizeGates } from './gate-ledger.mjs';
import { formatReport } from './gate-report.mjs';

const scratch = mkdtempSync(join(tmpdir(), 'gate-ledger-'));
after(() => rmSync(scratch, { recursive: true, force: true }));

const line = (gate, outcome, timestamp = '2026-01-01T00:00:00Z') =>
  `${timestamp}\t${gate}\t${outcome}\t`;

describe('summarizeGates', () => {
  test('counts each outcome and keeps skips out of the run count', () => {
    const rows = summarizeGates(
      [line('a', 'pass'), line('a', 'pass'), line('a', 'find'), line('a', 'skip')].join('\n'),
    );
    assert.equal(rows.length, 1);
    assert.equal(rows[0].runs, 3, 'a skip is not a run');
    assert.equal(rows[0].pass, 2);
    assert.equal(rows[0].find, 1);
    assert.equal(rows[0].skip, 1);
  });

  test('an expected gate with no activity is still reported', () => {
    // Silence has to be visible, otherwise "no rows" reads as "all good".
    const rows = summarizeGates(line('a', 'pass'), ['a', 'never-ran']);
    const idle = rows.find((row) => row.gate === 'never-ran');
    assert.notEqual(idle, undefined);
    assert.equal(idle.runs, 0);
    assert.equal(idle.lastSeen, undefined);
  });

  test('keeps the latest timestamp', () => {
    const rows = summarizeGates(
      [line('a', 'pass', '2026-01-01T00:00:00Z'), line('a', 'pass', '2026-03-01T00:00:00Z')].join(
        '\n',
      ),
    );
    assert.equal(rows[0].lastSeen, '2026-03-01T00:00:00Z');
  });

  test('ignores malformed lines instead of throwing', () => {
    const rows = summarizeGates(
      ['garbage', '\t\t', line('a', 'pass'), line('b', 'bogus')].join('\n'),
    );
    assert.equal(rows.length, 1);
    assert.equal(rows[0].gate, 'a');
  });
});

describe('silentGates', () => {
  test('names a gate that runs often and never finds anything', () => {
    const rows = summarizeGates(Array.from({ length: 6 }, () => line('quiet', 'pass')).join('\n'));
    assert.deepEqual(
      silentGates(rows, 5).map((row) => row.gate),
      ['quiet'],
    );
  });

  test('a gate that found something is not silent', () => {
    const rows = summarizeGates(
      [...Array.from({ length: 6 }, () => line('busy', 'pass')), line('busy', 'find')].join('\n'),
    );
    assert.deepEqual(silentGates(rows, 5), []);
  });

  test('a gate that is mostly skipped is not called silent', () => {
    // Skips mean "did not run", which is a different problem from "found nothing".
    const rows = summarizeGates(
      [...Array.from({ length: 6 }, () => line('skippy', 'pass')), line('skippy', 'skip')].join(
        '\n',
      ),
    );
    assert.deepEqual(silentGates(rows, 5), []);
  });

  test('below the run threshold nothing is named', () => {
    const rows = summarizeGates(Array.from({ length: 3 }, () => line('new', 'pass')).join('\n'));
    assert.deepEqual(silentGates(rows, 5), []);
  });
});

describe('formatReport', () => {
  test('flags a silent gate and says why it cannot be interpreted', () => {
    const rows = summarizeGates(Array.from({ length: 6 }, () => line('quiet', 'pass')).join('\n'));
    const report = formatReport(rows);
    assert.match(report, /never found anything/);
    assert.match(report, /either a clean codebase or a broken detector/);
  });

  test('reports totals', () => {
    const rows = summarizeGates([line('a', 'pass'), line('a', 'find')].join('\n'));
    const report = formatReport(rows);
    assert.match(report, /2 gate run\(s\), 1 finding\(s\)\./);
  });
});

describe('recordGate', () => {
  test('appends a line', () => {
    const path = join(scratch, 'append.tsv');
    writeFileSync(path, '');
    assert.equal(recordGate(line('a', 'pass'), path), true);
    assert.equal(readLedger(path).trim(), line('a', 'pass').trim());
  });

  test('refuses a line it cannot parse rather than writing garbage', () => {
    const path = join(scratch, 'reject.tsv');
    writeFileSync(path, '');
    assert.equal(recordGate('onlyonefield', path), false);
    assert.equal(readLedger(path), '');
  });

  test('a missing directory does not throw', () => {
    assert.equal(recordGate(line('a', 'pass'), join(scratch, 'nope', 'x.tsv')), false);
  });
});

describe('the shell wrapper', () => {
  const shell = (script) =>
    execFileSync('sh', ['-c', script], {
      encoding: 'utf8',
      env: { ...process.env, GIT_DIR: scratch },
    });

  test('records pass and find, and returns the gate exit code unchanged', () => {
    const ledger = join(scratch, 'shell.tsv');
    writeFileSync(ledger, '');
    const script = `
      . scripts/hooks/gate-ledger-lib.sh
      GATE_LEDGER="${ledger}"
      gate_run ok true
      gate_run boom false
      exit 0
    `;
    shell(script);
    const text = readFileSync(ledger, 'utf8');
    assert.match(text, /\tok\tpass/);
    assert.match(text, /\tboom\tfind/);
  });

  test('a failing gate still returns non-zero to the caller', () => {
    // The ledger must never turn a blocking gate into a passing one.
    const ledger = join(scratch, 'exit.tsv');
    writeFileSync(ledger, '');
    const script = `
      . scripts/hooks/gate-ledger-lib.sh
      GATE_LEDGER="${ledger}"
      gate_run boom false || exit 7
      exit 0
    `;
    let code = 0;
    try {
      shell(script);
    } catch (err) {
      code = err.status;
    }
    assert.equal(code, 7);
  });

  test('an unwritable ledger does not break the hook', () => {
    const script = `
      . scripts/hooks/gate-ledger-lib.sh
      GATE_LEDGER="/nonexistent-dir/ledger.tsv"
      gate_run ok true
      exit 0
    `;
    assert.doesNotThrow(() => shell(script));
  });

  test('a detail containing a tab cannot corrupt the record', () => {
    const ledger = join(scratch, 'tab.tsv');
    writeFileSync(ledger, '');
    const script = `
      . scripts/hooks/gate-ledger-lib.sh
      GATE_LEDGER="${ledger}"
      gate_skip somegate "$(printf 'reason\\twith\\ttabs')"
      exit 0
    `;
    shell(script);
    const text = readFileSync(ledger, 'utf8');
    assert.equal(text.trim().split('\t').length, 4, 'exactly four fields, tabs neutralised');
  });
});

describe('the parallel batch', () => {
  const shell = (script) =>
    execFileSync('sh', ['-c', script], {
      encoding: 'utf8',
      env: { ...process.env, GIT_DIR: scratch },
    });

  test('runs gates concurrently and replays output in the order added', () => {
    const ledger = join(scratch, 'batch.tsv');
    writeFileSync(ledger, '');
    const out = shell(`
      . scripts/hooks/gate-ledger-lib.sh
      GATE_LEDGER="${ledger}"
      gate_batch_start
      gate_batch_add first echo first-output
      gate_batch_add second echo second-output
      gate_batch_join
    `);
    assert.ok(out.indexOf('first-output') < out.indexOf('second-output'), out);
    const text = readFileSync(ledger, 'utf8');
    assert.match(text, /\tfirst\tpass/);
    assert.match(text, /\tsecond\tpass/);
  });

  test('gates really do overlap, not just queue', () => {
    // The output-order test would pass even if the batch ran them one by one.
    // The budget is calibrated against this machine rather than fixed: a CI
    // runner is several times slower than a laptop, and a magic constant turns
    // a correct implementation into an intermittent failure.
    const one = `
      . scripts/hooks/gate-ledger-lib.sh
      GATE_LEDGER=/dev/null
      gate_batch_start
      gate_batch_add_silent a sleep 1
      gate_batch_join >/dev/null 2>&1
    `;
    const three = `
      . scripts/hooks/gate-ledger-lib.sh
      GATE_LEDGER=/dev/null
      gate_batch_start
      gate_batch_add_silent a sleep 1
      gate_batch_add_silent b sleep 1
      gate_batch_add_silent c sleep 1
      gate_batch_join >/dev/null 2>&1
    `;

    const startSingle = Date.now();
    shell(one);
    const single = Date.now() - startSingle;

    const startBatch = Date.now();
    shell(three);
    const batch = Date.now() - startBatch;

    // Sequential execution costs three sleeps; concurrent costs one plus
    // overhead. Half way between is the line, so machine speed cancels out.
    const sequentialFloor = single * 2;
    assert.ok(
      batch < sequentialFloor,
      `3 concurrent sleeps took ${batch}ms against a ${sequentialFloor}ms sequential floor ` +
        `(one sleep measured ${single}ms) — the batch is not concurrent`,
    );
  });

  test('a failing gate makes the batch fail without hiding the others', () => {
    const ledger = join(scratch, 'batch-fail.tsv');
    writeFileSync(ledger, '');
    const script = `
      . scripts/hooks/gate-ledger-lib.sh
      GATE_LEDGER="${ledger}"
      gate_batch_start
      gate_batch_add good echo good-output
      gate_batch_add bad sh -c 'echo bad-output; exit 3'
      gate_batch_join || exit 9
      exit 0
    `;
    let code = 0;
    let output = '';
    try {
      output = execFileSync('sh', ['-c', script], {
        encoding: 'utf8',
        env: { ...process.env, GIT_DIR: scratch },
      });
    } catch (err) {
      code = err.status;
      output = String(err.stdout);
    }
    assert.equal(code, 9, 'a failing gate must fail the batch');
    assert.match(output, /good-output/, 'the passing gate still reports');
    assert.match(output, /bad-output/, 'the failing gate still reports');
    const text = readFileSync(ledger, 'utf8');
    assert.match(text, /\tbad\tfind/);
  });

  test('a gate that cannot start does not hang the batch', () => {
    const ledger = join(scratch, 'batch-missing.tsv');
    writeFileSync(ledger, '');
    const script = `
      . scripts/hooks/gate-ledger-lib.sh
      GATE_LEDGER="${ledger}"
      gate_batch_start
      gate_batch_add ghost /nonexistent/binary
      gate_batch_join || exit 4
      exit 0
    `;
    let code = 0;
    try {
      execFileSync('sh', ['-c', script], {
        encoding: 'utf8',
        env: { ...process.env, GIT_DIR: scratch },
      });
    } catch (err) {
      code = err.status;
    }
    assert.equal(code, 4);
    assert.match(readFileSync(ledger, 'utf8'), /\tghost\tfind/);
  });
});

describe('hook scripts wire the ledger correctly', () => {
  // Caught in practice: pre-push.sh called gate_run without sourcing the lib,
  // so every gate died with 'command not found' and the hook reported a block
  // that had nothing to do with the change. Static check, so it fails in CI
  // rather than at push time.
  const hooks = ['pre-commit.sh', 'pre-push.sh'];

  for (const hook of hooks) {
    test(`${hook} sources gate-ledger-lib before using it`, () => {
      const body = readFileSync(new URL(`./${hook}`, import.meta.url), 'utf8');
      if (!body.includes('gate_run') && !body.includes('gate_skip')) return;
      // A comment mentioning the file is not a source statement; match the
      // actual dot-sourcing line, which is what makes the helpers exist.
      const sourceLine = body
        .split('\n')
        .findIndex((text) => /^\s*\.\s.*gate-ledger-lib\.sh/.test(text));
      assert.ok(sourceLine >= 0, `${hook} calls the ledger helpers but never sources them`);
      const sourceAt = body.split('\n').slice(0, sourceLine).join('\n').length;
      const firstUse = Math.min(
        ...['gate_run', 'gate_skip']
          .map((name) => body.indexOf(name))
          .filter((index) => index >= 0),
      );
      assert.ok(sourceAt < firstUse, `${hook} uses the ledger before sourcing it`);
    });
  }
});

describe('gate_batch_* — the exit code survives a failure', () => {
  /** Runs a snippet with the real library sourced, under the hook's own flags. */
  const runLib = (body) =>
    execFileSync('bash', ['-c', `. scripts/hooks/gate-ledger-lib.sh\n${body}`], {
      cwd: join(import.meta.dirname, '..', '..'),
      encoding: 'utf8',
      env: { ...process.env, GATE_LEDGER: join(scratch, 'batch.tsv') },
    });

  test('a batch member that fails records its real exit code, not a substitute', () => {
    // The member runs as `( "$@" >out; echo $? >rc ) &`. A plain subshell
    // INHERITS `set -e`, so on failure it dies before `echo $?` and the join
    // falls back to `|| echo 1`. Pass/fail stays correct, but the code is lost
    // and a gate that exits 127 (binary missing) is indistinguishable from one
    // that exits 1 (the gate ran and failed).
    const out = runLib(
      'set -euo pipefail\n' +
        'gate_batch_start\n' +
        'gate_batch_add probe sh -c "exit 127"\n' +
        // Read the rc BEFORE join: join cleans the batch directory up.
        'wait\n' +
        'cat "$GATE_BATCH_DIR/probe.rc" 2>/dev/null || echo MISSING',
    );
    assert.equal(out.trim(), '127', 'the real exit code must reach the ledger');
  });
});

describe('gate_batch_* — a broken gate cannot look green', () => {
  test('join returns non-zero when a member failed', () => {
    // spawnSync, not execFileSync: a non-zero exit is the expected result here,
    // and execFileSync would throw instead of letting us assert on it.
    const r = spawnSync(
      'bash',
      [
        '-c',
        '. scripts/hooks/gate-ledger-lib.sh\nset -euo pipefail\n' +
          'gate_batch_start\ngate_batch_add probe sh -c "exit 1"\ngate_batch_join',
      ],
      {
        cwd: join(import.meta.dirname, '..', '..'),
        encoding: 'utf8',
        env: { ...process.env, GATE_LEDGER: join(scratch, 'batch2.tsv') },
      },
    );
    assert.notEqual(r.status, 0, 'a failed member must fail the join');
  });
});
