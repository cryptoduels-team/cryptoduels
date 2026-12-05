/**
 * Unit fixtures for countTokens (file-size-baseline.mjs) — the tokenizer that
 * decides whether a crossed-LoC file is "whitespace-only" (carve-out) or a
 * semantic crossing (blocks).
 *
 * The order contract is load-bearing: strings masked BEFORE comments, or a
 * `//` inside a URL string fakes a token-identical diff. These fixtures pin
 * the order and the template-literal masking; a mutant reordering the regex
 * chain goes red here.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

test('countTokens — masked: "https://" inside a string does not kill the rest of the line', async () => {
  const { countTokens } = await import('./file-size-baseline.mjs');
  const before = 'const a = 1;\nconst rpc = "https://x";\nconst b = 2;\n';
  const after = 'const a = 1;\nconst rpc = "https://x";\naddRoute();\nconst b = 2;\n';
  // The added statement carries real tokens: a token-identity claim must fail.
  assert.ok(countTokens(after) > countTokens(before), 'added statement must grow token count');
  // And masking strings must not undercount the URL line itself.
  assert.ok(countTokens('const rpc = "https://x";') > 0);
});

test('countTokens — template literals with // or /* bodies do not corrupt the count', async () => {
  const { countTokens } = await import('./file-size-baseline.mjs');
  const withBacktick = 'const sql = `select // not a comment /* neither */ 1`;\naddRoute();\n';
  // If backticks were unmasked, the comment passes would eat `addRoute();`
  // (everything after // inside the literal) and the count would shrink by
  // two tokens. They must survive.
  assert.ok(
    countTokens(withBacktick) > countTokens('const sql = `x`;\n'),
    'template body must not swallow following code',
  );
});

test('countTokens — comments are stripped (comment-only growth is token-flat by design)', async () => {
  const { countTokens } = await import('./file-size-baseline.mjs');
  const code = 'const a = 1;\n';
  const withComments = 'const a = 1;\n// a comment line\n/* block */\n';
  assert.equal(countTokens(code), countTokens(withComments));
});
