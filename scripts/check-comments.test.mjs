#!/usr/bin/env node
/**
 * Tests for scripts/check-comments.mjs — the comment-budget gate.
 *
 * Run: node --test scripts/check-comments.test.mjs (wired as test:comments)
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
    '// Stryker disable next-line all', // repo-actual casing (113 lines in worker)
    '// stryker-disable all', // hyphenated documented form
    '// Stryker restore BlockStatement', // block-scope restore pair (2 uses)
    '// eslint-disable-next-line no-console: legacy', // eslint-disable pin
    '// @ts-check', // @ts-check pin
    '// @ts-expect-error - viem tuple drift',
    '// @ts-nocheck',
    '// shortcut: no pagination, add when queue exceeds 100',
    '// real comment',
  ].join('\n');
  assert.equal(countLineComments(src), 1);
});

test('countLineComments does not count block comments or JSDoc', () => {
  // `/^\s*\/\//` cannot match `/*` or `/**` openers — pin the behavior.
  assert.equal(countLineComments('/** public API doc */'), 0);
  assert.equal(countLineComments('/* block */'), 0);
});

test('isExempt: tests, __tests__, d.ts, generated', () => {
  assert.equal(isExempt('apps/web/src/foo.test.ts'), true);
  assert.equal(isExempt('apps/web/src/__tests__/reducer.ts'), true);
  assert.equal(isExempt('apps/worker/src/types.d.ts'), true);
  assert.equal(isExempt('contracts/generated/abi.ts'), true);
  assert.equal(isExempt('apps/web/src/matchmaking/hooks.tsx'), false);
});

test('directive-like prose without real directive shape counts as prose', () => {
  // `// biome-ignored: prose` is not a directive — no `\b` bypass wanted here:
  // the budget is a budget; directives are exact prefixes.
  assert.equal(countLineComments('// biome-ignored: prose normal'), 1);
  assert.equal(countLineComments('// @ts-ignoreme and prose'), 1);
});
