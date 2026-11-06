/**
 * Dead-code gate — the comparison that decides what is new.
 *
 * Run: node --test scripts/knip-gate.test.mjs
 */
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { compareToBaseline, issueKeys } from './knip-gate.mjs';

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
