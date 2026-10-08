/**
 * Tests for check-rules.mjs — the mechanical rule/target evaluator.
 *
 * Run: node --test scripts/skills/check-rules.test.mjs  (also via `pnpm test:skills`)
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import {
  changedRuleIds,
  collectTargetFiles,
  evaluateRule,
  expandBraces,
  globMatches,
  ruleIsGrepEvaluable,
} from './check-rules.mjs';

function tempTree(files) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'check-rules-'));
  for (const [rel, content] of Object.entries(files)) {
    const abs = path.join(root, rel);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, content, 'utf8');
  }
  return root;
}

describe('expandBraces', () => {
  it('expands a partial-brace extension list the validator engine cannot', () => {
    assert.deepEqual(expandBraces('apps/web/**/*.{ts,tsx}'), [
      'apps/web/**/*.ts',
      'apps/web/**/*.tsx',
    ]);
  });

  it('expands a whole-segment brace and cartesian-combines several of them', () => {
    assert.deepEqual(expandBraces('a/{b,c}/d'), ['a/b/d', 'a/c/d']);
    assert.deepEqual(expandBraces('{a,b}/{c,d}'), ['a/c', 'a/d', 'b/c', 'b/d']);
  });

  it('leaves brace-free patterns untouched', () => {
    assert.deepEqual(expandBraces('apps/worker/src/**/*.ts'), ['apps/worker/src/**/*.ts']);
  });
});

describe('globMatches', () => {
  it('treats a separator-free pattern as an exact root path', () => {
    assert.equal(globMatches('package.json', 'package.json'), true);
    assert.equal(globMatches('apps/web/package.json', 'package.json'), false);
  });

  it('lets ** cross directories but keeps * inside one segment', () => {
    assert.equal(
      globMatches('apps/worker/src/events/listener.ts', 'apps/worker/src/**/*.ts'),
      true,
    );
    assert.equal(globMatches('apps/worker/src/events/deep/a.ts', 'apps/worker/src/**/*.ts'), true);
    assert.equal(globMatches('apps/worker/src/x/y.ts', 'apps/worker/src/*.ts'), false);
    assert.equal(globMatches('apps/web/package.json', '**/package.json'), true);
  });

  it('matches an expanded partial brace against a real path', () => {
    const patterns = expandBraces('apps/web/**/*.{ts,tsx}');
    assert.equal(
      patterns.some((p) => globMatches('apps/web/src/x.tsx', p)),
      true,
    );
  });
});

describe('collectTargetFiles', () => {
  const tracked = [
    'package.json',
    'apps/web/package.json',
    'apps/web/src/a.ts',
    'apps/web/src/b.tsx',
    'apps/web/src/c.css',
    'apps/worker/package.json',
  ];

  it('unions pipe-separated alternatives without duplicates', () => {
    const files = collectTargetFiles('package.json|pnpm-lock.yaml', tracked);
    assert.deepEqual(files, ['package.json']);
    const both = collectTargetFiles('apps/web/src/*.ts|apps/web/src/*.tsx', tracked);
    assert.deepEqual(both, ['apps/web/src/a.ts', 'apps/web/src/b.tsx']);
  });

  it('expands brace lists so `*.{ts,tsx}` finds both extensions', () => {
    assert.deepEqual(collectTargetFiles('apps/web/**/*.{ts,tsx}', tracked), [
      'apps/web/src/a.ts',
      'apps/web/src/b.tsx',
    ]);
  });

  it('returns nothing for a target that matches no tracked file', () => {
    assert.deepEqual(collectTargetFiles('.npmrc-missing', tracked), []);
  });
});

describe('ruleIsGrepEvaluable', () => {
  it('accepts pattern and bare-value config rules', () => {
    assert.equal(ruleIsGrepEvaluable({ type: 'pattern', expect: 'safeParse' }), true);
    assert.equal(ruleIsGrepEvaluable({ type: 'config', expect: 'detectAsyncLeaks' }), true);
  });

  it('rejects key/value config and non-grep types', () => {
    assert.equal(ruleIsGrepEvaluable({ type: 'config', expect: 'trace: on-first-retry' }), false);
    assert.equal(ruleIsGrepEvaluable({ type: 'anti-pattern', expect: 'console.log' }), false);
    assert.equal(ruleIsGrepEvaluable({ type: 'version', expect: 'next@^16' }), false);
    assert.equal(ruleIsGrepEvaluable({ type: 'pattern' }), false);
  });
});

describe('evaluateRule', () => {
  it('uses line-oriented (grep) semantics for ^ anchors', () => {
    const root = tempTree({
      'scope.txt': "const a = 'x';\n  const b = new QueryClient();\n",
      'root.txt': "import x from 'y';\nconst client = new QueryClient();\n",
    });
    const rule = { type: 'anti-pattern', expect: '^const .*new QueryClient' };
    assert.equal(evaluateRule(rule, ['scope.txt'], root).status, 'no-match');
    assert.equal(evaluateRule(rule, ['root.txt'], root).status, 'match');
  });

  it('reports an invalid regex instead of throwing', () => {
    const root = tempTree({ 'a.ts': 'x\n' });
    assert.equal(
      evaluateRule({ type: 'pattern', expect: 'notify(' }, ['a.ts'], root).status,
      'invalid',
    );
  });

  it('never matches an unreadable file', () => {
    const root = tempTree({ 'a.ts': 'x\n' });
    assert.equal(
      evaluateRule({ type: 'pattern', expect: 'x' }, ['missing.ts'], root).status,
      'no-match',
    );
  });
});

describe('changedRuleIds', () => {
  const before = [
    { id: 's/unchanged', type: 'pattern', target: 'a.ts', expect: 'x' },
    { id: 's/retargeted', type: 'config', target: 'package.json', expect: '@biomejs/biome' },
    { id: 's/moved', type: 'pattern', target: 'a.ts', expect: 'y' },
    { id: 's/retyped', type: 'anti-pattern', target: 'a.ts', expect: 'z' },
  ];

  it('flags added, retargeted, moved and retyped rules only', () => {
    const after = [
      { id: 's/unchanged', type: 'pattern', target: 'a.ts', expect: 'x' },
      { id: 's/retargeted', type: 'config', target: 'package.json', expect: '(warn|error)' },
      { id: 's/moved', type: 'pattern', target: 'b.ts', expect: 'y' },
      { id: 's/retyped', type: 'pattern', target: 'a.ts', expect: 'z' },
      { id: 's/added', type: 'pattern', target: 'a.ts', expect: 'w' },
    ];
    assert.deepEqual([...changedRuleIds(before, after)].sort(), [
      's/added',
      's/moved',
      's/retargeted',
      's/retyped',
    ]);
  });

  it('treats every rule as changed when the file is new at the baseline', () => {
    const after = [{ id: 's/new', type: 'pattern', target: 'a.ts', expect: 'x' }];
    assert.deepEqual([...changedRuleIds([], after)], ['s/new']);
  });
});
