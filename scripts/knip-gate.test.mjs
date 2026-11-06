/**
 * Dead-code gate — the comparison that decides what is new.
 *
 * Run: node --test scripts/knip-gate.test.mjs
 */
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, test } from 'node:test';
import { compareToBaseline, issueKeys, main } from './knip-gate.mjs';

/** A knip JSON report shaped the way the reporter actually emits it. */
function report(entries) {
  return {
    issues: entries.map(({ file, type, name }) => ({
      file,
      [type]: [{ name, line: 1, col: 1, pos: 0 }],
    })),
  };
}

describe('issueKeys', () => {
  test('keys are type, file and name — never line or position', () => {
    // A key carrying `line` would change every time anything above it moved,
    // so every unrelated edit would read as "new dead code".
    const before = issueKeys(report([{ file: 'a.ts', type: 'exports', name: 'foo' }]));
    const after = issueKeys({
      issues: [{ file: 'a.ts', exports: [{ name: 'foo', line: 99, col: 9, pos: 4242 }] }],
    });
    assert.deepEqual(before, after);
    assert.deepEqual(before, ['exports|a.ts|foo']);
  });

  test('an unused file keys on its own path', () => {
    assert.deepEqual(
      issueKeys(report([{ file: 'scripts/old.cjs', type: 'files', name: 'scripts/old.cjs' }])),
      ['files|scripts/old.cjs|scripts/old.cjs'],
    );
  });

  test('keys are sorted and deduplicated, so the file is stable to diff', () => {
    const keys = issueKeys(
      report([
        { file: 'b.ts', type: 'exports', name: 'z' },
        { file: 'a.ts', type: 'exports', name: 'y' },
        { file: 'a.ts', type: 'exports', name: 'y' },
      ]),
    );
    assert.deepEqual(keys, ['exports|a.ts|y', 'exports|b.ts|z']);
  });

  test('an empty report yields no keys', () => {
    assert.deepEqual(issueKeys({ issues: [] }), []);
  });
});

describe('compareToBaseline', () => {
  test('reports what the change added', () => {
    const { added } = compareToBaseline(['exports|a.ts|new'], ['exports|a.ts|old']);
    assert.deepEqual(added, ['exports|a.ts|new']);
  });

  test('reports what the change fixed, so the baseline can shrink', () => {
    const { resolved } = compareToBaseline(
      ['exports|a.ts|old'],
      ['exports|a.ts|old', 'files|b.ts|b.ts'],
    );
    assert.deepEqual(resolved, ['files|b.ts|b.ts']);
  });

  test('an unchanged tree adds and resolves nothing', () => {
    const keys = ['exports|a.ts|x', 'files|b.ts|b.ts'];
    assert.deepEqual(compareToBaseline(keys, keys), { added: [], resolved: [] });
  });
});

describe('main — the CLI the gate actually runs', () => {
  // main() is the gate: it owns the exit codes and the baseline file I/O. It
  // was only checked by hand, so a defect here would ship unnoticed.
  //
  // Every case runs in a throwaway cwd because the baseline path is relative.
  // `baseline === null` leaves the file absent, which is its own case.
  const setup = (report, baseline) => {
    const dir = mkdtempSync(join(tmpdir(), 'knip-main-'));
    const reportPath = join(dir, 'report.json');
    writeFileSync(reportPath, JSON.stringify(report));
    if (baseline !== null) {
      writeFileSync(join(dir, '.knip-baseline.json'), JSON.stringify(baseline));
    }
    return { dir, reportPath };
  };

  const inDir = (dir, fn) => {
    const previous = process.cwd();
    process.chdir(dir);
    try {
      return fn();
    } finally {
      process.chdir(previous);
    }
  };

  const run = (report, baselineIssues, extraArgs = []) => {
    const { dir, reportPath } = setup(report, { version: 1, issues: baselineIssues });
    return inDir(dir, () => main([reportPath, ...extraArgs]));
  };

  const one = (name) => ({ issues: [{ file: 'a.ts', exports: [{ name }] }] });

  test('exits 1 when the report has an issue the baseline does not', () => {
    assert.equal(run(one('brand-new'), ['exports|a.ts|known']), 1);
  });

  test('exits 0 when every issue is already in the baseline', () => {
    assert.equal(run(one('known'), ['exports|a.ts|known']), 0);
  });

  test('exits 2 when the report is empty but the baseline is not', () => {
    // The scan did not cover the project. Reporting "all clear" here is the
    // fail-open this gate exists to prevent.
    assert.equal(run({ issues: [] }, ['exports|a.ts|known']), 2);
  });

  test('exits 2 when the baseline is missing', () => {
    const dir = mkdtempSync(join(tmpdir(), 'knip-nobase-'));
    const reportPath = join(dir, 'r.json');
    writeFileSync(reportPath, JSON.stringify(one('x')));
    const previous = process.cwd();
    process.chdir(dir);
    try {
      assert.equal(main([reportPath]), 2);
    } finally {
      process.chdir(previous);
    }
  });

  test('--update writes a baseline the gate then accepts', () => {
    const dir = mkdtempSync(join(tmpdir(), 'knip-upd-'));
    const reportPath = join(dir, 'r.json');
    writeFileSync(reportPath, JSON.stringify(one('fresh')));
    const previous = process.cwd();
    process.chdir(dir);
    try {
      assert.equal(main([reportPath, '--update']), 0);
      assert.equal(main([reportPath]), 0, 'the written baseline must be accepted');
    } finally {
      process.chdir(previous);
    }
  });

  test('exits 2 on a baseline written by a different version', () => {
    const dir = mkdtempSync(join(tmpdir(), 'knip-ver-'));
    const reportPath = join(dir, 'r.json');
    writeFileSync(reportPath, JSON.stringify(one('x')));
    writeFileSync(join(dir, '.knip-baseline.json'), JSON.stringify({ version: 99, issues: [] }));
    const previous = process.cwd();
    process.chdir(dir);
    try {
      assert.equal(main([reportPath]), 2);
    } finally {
      process.chdir(previous);
    }
  });

  test('exits 2 when a run resolves most of the baseline at once', () => {
    // A partial scan looks exactly like a triumphant cleanup: 60 of 70 entries
    // "fixed". Accepting that implicitly would rewrite the baseline around a
    // scan that covered almost nothing, and the next run would see every
    // remaining issue as new. Needs an explicit --update.
    const baseline = Array.from({ length: 70 }, (_, i) => `exports|a.ts|old${i}`);
    const report = {
      issues: [
        { file: 'a.ts', exports: Array.from({ length: 10 }, (_, i) => ({ name: `old${i}` })) },
      ],
    };
    assert.equal(run(report, baseline), 2);
  });

  test('a small baseline may still shrink without --update', () => {
    // The floor exists so an ordinary edit on a short baseline is not treated
    // as a collapse: 2 resolved of 3 is most of it, but it is not a partial
    // scan masquerading as progress.
    const report = { issues: [{ file: 'a.ts', exports: [{ name: 'kept' }] }] };
    assert.equal(run(report, ['exports|a.ts|kept', 'exports|a.ts|gone1', 'exports|a.ts|gone2']), 0);
  });
});
