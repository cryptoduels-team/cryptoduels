#!/usr/bin/env node
/**
 * Tests for scripts/check-comments.mjs — the comment-budget gate.
 *
 * Run: node --test scripts/check-comments.test.mjs (wired as test:comments)
 *
 * Covers:
 *  - countLineComments: `//` prose counted, directives (biome-ignore,
 *    stryker, @ts-*, shortcut:) exempt, code untouched.
 *  - isExempt: tests, __tests__, .d.ts, generated.
 *  - The gate's end-to-end block behavior is exercised on this branch in
 *    pre-push wiring; the pure unit is what node --test can assert here.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { countLineComments, isExempt } from './check-comments.mjs';

test('countLineComments counts plain // lines', () => {
  const n = countLineComments(
    ['const a = 1;', '// this is a comment', '// and another', 'foo();'].join('\n'),
  );
  assert.equal(n, 2);
});

test('countLineComments ignores tooling directives and debt markers', () => {
  const src = [
    '// biome-ignore lint/suspicious/noExplicitAny: external parse',
    '// stryker disable next-line all',
    '// @ts-expect-error - viem tuple drift',
    '// shortcut: no pagination, add when queue exceeds 100',
    '// real comment',
  ].join('\n');
  assert.equal(countLineComments(src), 1);
});

test('isExempt: tests, __tests__, d.ts, generated', () => {
  assert.equal(isExempt('apps/web/src/foo.test.ts'), true);
  assert.equal(isExempt('apps/web/src/__tests__/reducer.ts'), true);
  assert.equal(isExempt('apps/worker/src/types.d.ts'), true);
  assert.equal(isExempt('contracts/generated/abi.ts'), true);
  assert.equal(isExempt('apps/web/src/matchmaking/queue.tsx'), false);
});
