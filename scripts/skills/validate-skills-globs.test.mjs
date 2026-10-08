/**
 * Regression tests for the glob engine and the target classification in
 * validate-skills.mjs.
 *
 * These pin the three defects the engine shipped with, all of which made a rule
 * report a dead target forever (or hid the check entirely):
 *   1. `*.{ts,tsx}` was never brace-expanded, so that target form matched
 *      nothing while the rule kept failing.
 *   2. Only `*suffix` and plain literals were understood, so `prefix*` and
 *      `name.middle.*` fell through to a literal comparison.
 *   3. Walking `node_modules` made matchGlob's backtracking overflow the stack;
 *      the caller downgraded it to a warning, which truncated the file cache and
 *      masked every dead target behind it.
 *
 * It also pins the classification: a missing leading directory is a TYPO and
 * fails; a well-formed target whose directory exists but matches nothing is a
 * NOT-YET-IMPLEMENTED rule and only warns (an anti-pattern with a dead target is
 * satisfied by definition, so it warns too).
 *
 * Run: node --test scripts/skills/validate-skills-globs.test.mjs
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, test } from 'node:test';
import { PIPELINE_SKILLS, validateSkills } from './validate-skills.mjs';

const SKILL_MD = '---\nname: alpha\ndescription: Does a thing when asked.\n---\n\n# alpha\n';

/** Mirror of the group index the corpus requires, so no unrelated check trips. */
const GROUPS_YAML = [
  '# Indice de skills',
  `# NO incluir aqui las skills de PIPELINE/PROCEDIMIENTO (${[...PIPELINE_SKILLS].join(', ')}).`,
  '',
  'groups:',
  '  core:',
  '    description: "desc core"',
  '    skills:',
  '      - alpha',
  '',
].join('\n');

const RULE = ({ id, type = 'pattern', target, expect = 'seed' }) =>
  [
    `  - id: ${id}`,
    `    type: ${type}`,
    `    target: "${target}"`,
    `    expect: "${expect}"`,
    '    description: "a rule"',
    '    severity: warn',
  ].join('\n');

/** Minimal tree with one skill and one rule; `files` adds arbitrary paths. */
function fixture(files) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'skills-globs-'));
  const all = {
    '.pi/skills/alpha/SKILL.md': SKILL_MD,
    '.pi/skills/update-skills/SKILL.md': SKILL_MD,
    '.pi/skills/update-skills/groups.yaml': GROUPS_YAML,
    'apps/web/src/seed.ts': '// seed',
    ...files,
  };
  for (const [rel, content] of Object.entries(all)) {
    const abs = path.join(root, rel);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, content);
  }
  const rules = all['.pi/skills/alpha/references/rules.yaml'];
  assert.ok(typeof rules === 'string', 'fixture must define the rules.yaml');
  return root;
}

const withRule = (rule, files = {}) =>
  fixture({
    ...files,
    '.pi/skills/alpha/references/rules.yaml': `# Formato: v1\n\nrules:\n${rule}\n`,
  });

const run = (root) => validateSkills({ root });

describe('glob engine', () => {
  test('expands a partial brace so *.tsx targets resolve', () => {
    const root = withRule(RULE({ id: 'alpha/brace', target: 'apps/web/src/**/*.{ts,tsx}' }), {
      'apps/web/src/component.tsx': 'const seed = 1;',
    });
    const { failures, warnings } = run(root);
    assert.deepEqual(failures, []);
    assert.deepEqual(
      warnings.filter((w) => w.includes('alpha/brace')),
      [],
    );
  });

  test('matches a prefix glob inside a segment (the useDeposit* shape)', () => {
    const root = withRule(RULE({ id: 'alpha/prefix', target: 'apps/web/**/useDeposit*' }), {
      'apps/web/src/wallet/hooks/useDepositFlow.ts': 'const seed = 1;',
    });
    assert.deepEqual(run(root).failures, []);
    assert.deepEqual(
      run(root).warnings.filter((w) => w.includes('alpha/prefix')),
      [],
    );
  });

  test('lets ** cross directories while a single * does not', () => {
    const deep = { 'apps/web/src/a/b/seed.ts': '// seed' };
    assert.deepEqual(
      run(withRule(RULE({ id: 'alpha/deep', target: 'apps/web/src/**/*.ts' }), deep)).failures,
      [],
    );
    // `*` must not cross the `b` directory: the anchor `apps/web/src/a` exists,
    // so this is a not-implemented warning, not a typo failure.
    const one = run(withRule(RULE({ id: 'alpha/one-level', target: 'apps/web/src/a/*.ts' }), deep));
    assert.deepEqual(one.failures, []);
    assert.ok(one.warnings.some((w) => w.includes('target-empty-not-implemented')));
  });

  test('evaluates a deep path under a multi-** pattern without overflowing the stack', () => {
    const deepFile = `${'d/'.repeat(12)}seed.ts`;
    const root = withRule(
      RULE({ id: 'alpha/multi', target: `apps/web/**/${'*/'.repeat(3)}*.ts` }),
      { [`apps/web/${deepFile}`]: '// seed' },
    );
    const { failures, warnings } = run(root);
    assert.deepEqual(failures, []);
    assert.deepEqual(
      warnings.filter((w) => w.includes('Maximum call stack')),
      [],
    );
  });
});

describe('target classification', () => {
  test('a missing leading directory is a typo and fails', () => {
    const root = withRule(RULE({ id: 'alpha/typo', target: 'deploy/**/*.ts' }));
    const { failures, stats } = run(root);
    assert.deepEqual(
      failures.map((f) => f.check),
      ['target-exists'],
    );
    assert.equal(stats.deadTargets, 1);
  });

  test('an existing directory with no match warns instead of failing', () => {
    const root = withRule(RULE({ id: 'alpha/gap', target: 'apps/web/src/**/*.sol' }), {
      'apps/web/src/seed.ts': '// seed',
    });
    const { failures, warnings, stats } = run(root);
    assert.deepEqual(failures, []);
    assert.ok(warnings.some((w) => w.includes('target-empty-not-implemented')));
    assert.equal(stats.emptyTargets, 1);
  });

  test('an anti-pattern with a dead target is satisfied, not a failure', () => {
    const root = withRule(
      RULE({ id: 'alpha/ap', type: 'anti-pattern', target: 'apps/web/src/**/*.backup' }),
    );
    const { failures, warnings } = run(root);
    assert.deepEqual(failures, []);
    assert.ok(warnings.some((w) => w.includes('target-dead-but-satisfied')));
  });

  test('a bare directory target that exists is accepted', () => {
    const root = withRule(RULE({ id: 'alpha/dir', target: 'apps/web/src' }));
    assert.deepEqual(run(root).failures, []);
  });
});
