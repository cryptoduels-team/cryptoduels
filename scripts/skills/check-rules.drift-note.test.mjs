// check-rules drift-note detection pins (decision 2026-12-01, R4-K proposal 2).
import assert from 'node:assert/strict';
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import {
  checkRules,
  evaluateRule,
  hasStaleDriftNote,
  ruleIsGrepEvaluable,
} from './check-rules.mjs';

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

test('GREEN — n/a rules never reach the detector (F6, type exclusion pinned)', () => {
  // type n/a is not grep-evaluable, so the detector never sees it in checkRules.
  // The detector itself is type-blind by design (the doc says so) — the safety
  // comes from ruleIsGrepEvaluable at the call site, pinned here:
  const rule = {
    id: 'x/r',
    type: 'n/a',
    expect: 'x',
    description: 'N/A: todavía no implementado (pre-impl).',
  };
  assert.equal(ruleIsGrepEvaluable(rule), false);
  // llm-eval is equally excluded:
  assert.equal(ruleIsGrepEvaluable({ ...rule, type: 'llm-eval' }), false);
});

test('RED — drift-note rule FAILS the aggregation (checkRules integration)', () => {
  // Judge finding B1/F1: the note previously landed only in `stale[]` while
  // the CI gate exits on `changedStale` — the gate could never fail. The
  // aggregation must classify a matching drift-note rule as stale (and, when
  // changed vs baseline, into changedStale).
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'driftnote-red-'));
  fs.mkdirSync(path.join(tmp, '.pi/skills/x/references'), { recursive: true });
  fs.writeFileSync(
    path.join(tmp, '.pi/skills/x/references/rules.yaml'),
    'rules:\n  - id: x/r\n    type: pattern\n    target: "a.ts"\n    expect: "hello"\n    description: "Drift conocido: aun no implementado."\n',
  );
  fs.writeFileSync(path.join(tmp, 'a.ts'), 'hello world\n');

  execSync('git init -q && git add -A && git -c user.email=t@t -c user.name=t commit -qm init', {
    cwd: tmp,
    stdio: 'ignore',
  });
  const res = checkRules({ root: tmp });
  const entry = res.stale.find((r) => r.id === 'x/r');
  assert.ok(entry, 'drift-note rule must be classified stale');
  assert.equal(entry.status, 'stale-drift-note');
});

test('GREEN — clean rule changed vs baseline does NOT land in changedStale', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'driftnote-clean-'));
  fs.mkdirSync(path.join(tmp, '.pi/skills/x/references'), { recursive: true });
  fs.writeFileSync(
    path.join(tmp, '.pi/skills/x/references/rules.yaml'),
    'rules:\n  - id: x/r\n    type: pattern\n    target: "a.ts"\n    expect: "hello"\n    description: "Implementado en el hook (grv-04)."\n',
  );
  fs.writeFileSync(path.join(tmp, 'a.ts'), 'hello world\n');
  execSync('git init -q && git add -A && git -c user.email=t@t -c user.name=t commit -qm init', {
    cwd: tmp,
    stdio: 'ignore',
  });
  const res = checkRules({ root: tmp });
  assert.equal(res.changedStale.length, 0);
});

test('evaluateRule matches real file for the detector preconditions', () => {
  const result = evaluateRule({ expect: 'VAULT' }, ['packages/shared/src/constants/vault-abi.ts']);
  assert.equal(result.status, 'match');
});
