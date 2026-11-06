/**
 * Tests for the `git cat-file --batch` parser alignment in
 * scripts/file-size-baseline.mjs.
 *
 * Split out of check-file-size.test.mjs: that file is the decision layer
 * (isExcluded, evaluateFile, formatters); these are the byte-level parser's
 * invariant — every input line consumes exactly one path. Keeping the two
 * jobs apart keeps each file readable as a whole.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

describe('check-file-size — a path missing from the baseline does not shift the others', () => {
  it('ALN.1 — a missing path does not desync every later path in the batch', async () => {
    const { batchLocAtSha } = await import('./file-size-baseline.mjs');
    // `git cat-file --batch` echoes the input line for an object it cannot
    // find, and the parser has to advance its path index for that line like
    // any other. It did not, so every later blob was recorded against the
    // previous path. Measured before the fix: pushing a branch with one new
    // file made the gate report "was 4 → now 538" and "was 42 → now 974" for
    // two files that are 538 and 974 at the baseline, and blocked the push on
    // files the change never touched.
    const missing = 'scripts/__does-not-exist__.mjs';
    const real = 'package.json';
    const outcome = batchLocAtSha('HEAD', [missing, real]);

    assert.equal(outcome.locs.get(missing), null);
    assert.equal(typeof outcome.locs.get(real), 'number');
    // The value must be package.json's own line count, not the neighbour's.
    const solo = batchLocAtSha('HEAD', [real]);
    assert.equal(outcome.locs.get(real), solo.locs.get(real));
  });

  it('ALN.2 — a header with no space still consumes its path', async () => {
    const { batchLocAtSha } = await import('./file-size-baseline.mjs');
    // Same invariant as ALN.1, different branch: a header the parser cannot
    // split on a space used to `continue` without advancing the index. Real
    // git will not emit such a header on demand, so the child is faked here.
    // Without the fix, the malformed line consumes no path and the following
    // blob is recorded under the first path instead of the second.
    const fakeRunner = () => ({
      stdout: Buffer.from('CORRUPT\n' + 'abc123 blob 4\na\nb\n', 'utf8'),
      status: 0,
      signal: null,
    });

    const outcome = batchLocAtSha('HEAD', ['first.ts', 'second.ts'], fakeRunner);

    // The malformed header consumed `first.ts`; the blob belongs to `second.ts`.
    assert.equal(outcome.locs.has('first.ts'), false);
    assert.equal(outcome.locs.get('second.ts'), 2);
  });
});
