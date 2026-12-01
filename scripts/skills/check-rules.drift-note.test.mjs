// check-rules drift-note detection pins (decision 2026-12-01, R4-K proposal 2).
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { evaluateRule, hasStaleDriftNote, ruleIsGrepEvaluable } from './check-rules.mjs';

const MATCHING_FILE = 'packages/shared/src/constants/vault-abi.ts';

test('RED — matching rule with "Drift conocido" note is a lying note', () => {
  const rule = {
    id: 'x/r',
    type: 'pattern',
    target: 'packages/shared/**/*.ts',
    expect: 'export const',
    description: 'Post-L2 usar blockTag safe. Drift conocido: el codigo usa latest.',
  };
  assert.equal(hasStaleDriftNote(rule), true);
  // The rule itself matches (that is what makes the note a lie):
  const result = evaluateRule(rule, [MATCHING_FILE]);
  assert.equal(result.status, 'match');
});

test('GREEN — matching rule without a drift note is clean', () => {
  const rule = {
    id: 'x/r',
    type: 'pattern',
    expect: 'export const',
    description: 'Post-L2 usar blockTag safe: implementado en el hook (grv-04).',
  };
  assert.equal(hasStaleDriftNote(rule), false);
});

test('GREEN — non-matching rule with drift note stays a normal stale', () => {
  // The drift-note detector only fires on MATCH: a non-matching rule is
  // already stale by the ordinary path and needs no extra signal.
  const rule = {
    id: 'x/r',
    type: 'pattern',
    expect: 'NEVER_MATCHES_XYZ',
    description: 'Drift conocido: no implementado.',
  };
  assert.equal(hasStaleDriftNote(rule), true); // detector says yes...
  const result = evaluateRule(rule, [MATCHING_FILE]);
  assert.equal(result.status, 'no-match'); // ...but the gate fires via no-match
});

test('GREEN — n/a rules with "no implementa" in N/A descriptions are excluded by type', () => {
  // type n/a is not grep-evaluable, so the detector never sees it.
  const rule = {
    id: 'x/r',
    type: 'n/a',
    expect: 'x',
    description: 'N/A: no implementado (pre-impl).',
  };
  assert.equal(hasStaleDriftNote(rule), true); // text matches...
  // ...but ruleIsGrepEvaluable excludes n/a — verified here via the real export:
  assert.equal(ruleIsGrepEvaluable(rule), false);
});

test('evaluateRule matches real file for the detector preconditions', () => {
  const result = evaluateRule({ expect: 'VAULT' }, ['packages/shared/src/constants/vault-abi.ts']);
  assert.equal(result.status, 'match');
});
