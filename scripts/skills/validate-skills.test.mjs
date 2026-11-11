/**
 * Tests for scripts/skills/validate-skills.mjs.
 *
 * A validator that never fails is theatre, so every check is exercised with a
 * fixture that must trip it — including the two defects that were real in the
 * corpus (three rules.yaml files that did not parse, and a group entry written
 * as a frontmatter name instead of a directory).
 */

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { PIPELINE_SKILLS, validateSkills } from './validate-skills.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

const SKILL_MD = (name, description = 'Does a thing when asked.') =>
  `---\nname: ${name}\ndescription: ${description}\n---\n\n# ${name}\n`;

const RULE = (id, { type = 'pattern', severity = 'warn', expect = 'something', target } = {}) => {
  const lines = [`  - id: ${id}`, `    type: ${type}`, `    target: "${target || '**/*.ts'}"`];
  // `expect: null` means "omit the field" — an explicit `undefined` would be
  // replaced by the default above, which is what made this test vacuous.
  if (expect !== null) lines.push(`    expect: "${expect}"`);
  lines.push('    description: "a rule"', `    severity: ${severity}`);
  return lines.join('\n');
};

const RULES = (...rules) =>
  `# Reglas verificables\n# Formato: v1\n\nrules:\n${rules.join('\n\n')}\n`;

const GROUPS = (groups, header = '# Indice de skills') =>
  `${header}\n\ngroups:\n${Object.entries(groups)
    .map(
      ([name, skills]) =>
        `  ${name}:\n    description: "desc ${name}"\n    skills:\n${skills
          .map((s) => `      - ${s}`)
          .join('\n')}\n`,
    )
    .join('\n')}`;

/** The prose half of the pipeline rule, derived from the machine-readable half. */
const PIPELINE_HEADER = () => {
  const names = [...PIPELINE_SKILLS];
  return `# Indice de skills\n# NO incluir aqui las skills de PIPELINE/PROCEDIMIENTO (${names.join(', ')}).`;
};

/**
 * Builds a throwaway skill tree and returns its root.
 * Pre-seeds a .ts file so the default glob rule target resolves.
 */
function fixture(files) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'skills-validate-'));
  // Seed one .ts file so default glob targets resolve
  fs.mkdirSync(path.join(root, 'src'), { recursive: true });
  fs.writeFileSync(path.join(root, 'src', 'index.ts'), '// seed');
  for (const [rel, content] of Object.entries(files)) {
    const target = path.join(root, rel);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, content);
  }
  return root;
}

const base = (overrides = {}) =>
  fixture({
    '.pi/skills/alpha/SKILL.md': SKILL_MD('alpha'),
    '.pi/skills/alpha/references/rules.yaml': RULES(RULE('alpha/one')),
    '.pi/skills/beta/SKILL.md': SKILL_MD('beta'),
    '.pi/skills/beta/references/rules.yaml': RULES(RULE('beta/one')),
    '.pi/skills/update-skills/groups.yaml': GROUPS({ core: ['alpha', 'beta'] }, PIPELINE_HEADER()),
    '.pi/skills/update-skills/SKILL.md': SKILL_MD('update-skills'),
    ...overrides,
  });

const checks = (root) => validateSkills({ root }).failures.map((f) => f.check);

describe('validate-skills', () => {
  test('a consistent tree has no failures', () => {
    assert.deepEqual(validateSkills({ root: base() }).failures, []);
  });

  test('reports a rules.yaml that does not parse', () => {
    const root = base({
      '.pi/skills/alpha/references/rules.yaml': 'rules:\n  - id: x\n   bad: indent\n',
    });
    assert.ok(checks(root).includes('yaml-parses'));
  });

  test('reports a rules.yaml without a rules array', () => {
    const root = base({
      '.pi/skills/alpha/references/rules.yaml': 'versions:\n  latest: "1.0.0"\n',
    });
    assert.deepEqual(checks(root), ['rules-shape']);
  });

  test('reports a duplicate rule id', () => {
    const root = base({
      '.pi/skills/alpha/references/rules.yaml': RULES(RULE('alpha/dup'), RULE('alpha/dup')),
    });
    assert.ok(checks(root).includes('rule-id'));
  });

  test('reports a rule without a severity', () => {
    const root = base({
      '.pi/skills/alpha/references/rules.yaml':
        'rules:\n  - id: alpha/one\n    type: pattern\n    expect: "x"\n    description: "d"\n',
    });
    assert.ok(checks(root).includes('rule-severity'));
  });

  test('reports an undocumented severity', () => {
    const root = base({
      '.pi/skills/alpha/references/rules.yaml': RULES(RULE('alpha/one', { severity: 'suggest' })),
    });
    assert.ok(checks(root).includes('rule-severity'));
  });

  test('reports an unknown rule type', () => {
    const root = base({
      '.pi/skills/alpha/references/rules.yaml': RULES(RULE('alpha/one', { type: 'made-up' })),
    });
    assert.ok(checks(root).includes('rule-type'));
  });

  test('reports a pattern rule without expect', () => {
    const root = base({
      '.pi/skills/alpha/references/rules.yaml': RULES(RULE('alpha/one', { expect: null })),
    });
    assert.ok(checks(root).includes('rule-expect'));
  });

  test('accepts a convention rule without expect (the spec does not use regex there)', () => {
    const root = base({
      '.pi/skills/alpha/references/rules.yaml': RULES(
        RULE('alpha/one', { type: 'convention', expect: null }),
      ),
    });
    assert.deepEqual(validateSkills({ root }).failures, []);
  });

  // n/a, note, discovery are documented types; unknown types still fail.
  test('reports a completely unknown rule type', () => {
    const root = base({
      '.pi/skills/alpha/references/rules.yaml': RULES(RULE('alpha/one', { type: 'made-up' })),
    });
    assert.ok(checks(root).includes('rule-type'));
  });

  test('reports a group entry that is not a directory (frontmatter name drift)', () => {
    const root = base({
      '.pi/skills/update-skills/groups.yaml': GROUPS({
        core: ['alpha', 'beta', 'apple-experience-design'],
      }),
    });
    assert.ok(checks(root).includes('group-phantom'));
  });

  test('reports an empty group', () => {
    const root = base({
      '.pi/skills/update-skills/groups.yaml': GROUPS({ core: ['alpha', 'beta'], empty: [] }),
    });
    assert.ok(checks(root).includes('group-empty'));
  });

  test('reports a skill that is in no group', () => {
    const root = base({
      '.pi/skills/update-skills/groups.yaml': GROUPS({ core: ['alpha'] }),
    });
    assert.ok(checks(root).includes('group-orphan'));
  });

  test('reports SKILL.md without a description', () => {
    const root = base({ '.pi/skills/beta/SKILL.md': '---\nname: beta\n---\n\n# beta\n' });
    assert.ok(checks(root).includes('frontmatter'));
  });

  test('reports a non-conforming skill name', () => {
    const root = base({ '.pi/skills/beta/SKILL.md': SKILL_MD('Beta_Skill') });
    assert.ok(checks(root).includes('frontmatter'));
  });

  test('reports a rules.yaml with no SKILL.md next to it', () => {
    const root = base({ '.pi/skills/ghost/references/rules.yaml': RULES(RULE('ghost/one')) });
    assert.ok(checks(root).includes('skill-has-manifest'));
  });

  test('parses a CRLF frontmatter (regression: the trailing \\r broke the parse)', () => {
    // Slicing at "\n---" inside a CRLF file leaves a lone \\r at the end of the
    // block, which made every CRLF skill look unparsable. 121 of 135 use CRLF.
    const root = base({
      '.pi/skills/beta/SKILL.md': SKILL_MD('beta').replace(/\n/g, '\r\n'),
    });
    assert.deepEqual(validateSkills({ root }).failures, []);
  });

  test('parses a frontmatter that starts with a UTF-8 BOM and reports it', () => {
    const root = base({ '.pi/skills/beta/SKILL.md': `\uFEFF${SKILL_MD('beta')}` });
    const { failures, warnings } = validateSkills({ root });
    assert.deepEqual(failures, []);
    assert.ok(warnings.some((w) => w.startsWith('bom:')));
  });

  test('reports a pipeline skill that carries a rules.yaml (pipeline-rules-yaml)', () => {
    const root = base({
      '.pi/skills/ship/SKILL.md': SKILL_MD('ship'),
      '.pi/skills/ship/references/rules.yaml': RULES(RULE('ship/one')),
    });
    assert.ok(
      checks(root).includes('pipeline-rules-yaml'),
      `expected pipeline-rules-yaml in checks but got: ${JSON.stringify(checks(root))}`,
    );
  });

  test('reports a pipeline skill that is listed in a group', () => {
    const root = base({
      '.pi/skills/update-skills/groups.yaml': GROUPS(
        { core: ['alpha', 'beta'], tooling: ['ship'] },
        PIPELINE_HEADER(),
      ),
      '.pi/skills/ship/SKILL.md': SKILL_MD('ship'),
    });
    assert.ok(checks(root).includes('group-pipeline-skill'));
  });

  test('does not report a pipeline skill as orphaned', () => {
    const root = base({
      '.pi/skills/update-skills/groups.yaml': GROUPS(
        { core: ['alpha', 'beta'] },
        PIPELINE_HEADER(),
      ),
      '.pi/skills/ship/SKILL.md': SKILL_MD('ship'),
    });
    assert.deepEqual(validateSkills({ root }).failures, []);
  });

  test('reports drift between the header list and the machine-readable set', () => {
    const names = [...PIPELINE_SKILLS].filter((n) => n !== 'ship');
    const header = `# Indice de skills\n# NO incluir aqui las skills de PIPELINE/PROCEDIMIENTO (${names.join(', ')}).`;
    const root = base({
      '.pi/skills/update-skills/groups.yaml': GROUPS({ core: ['alpha', 'beta'] }, header),
      '.pi/skills/ship/SKILL.md': SKILL_MD('ship'),
    });
    assert.ok(checks(root).includes('pipeline-list-drift'));
  });

  test('counts coverage over knowledge skills only', () => {
    const root = base({
      '.pi/skills/update-skills/groups.yaml': GROUPS(
        { core: ['alpha', 'beta'] },
        PIPELINE_HEADER(),
      ),
      '.pi/skills/ship/SKILL.md': SKILL_MD('ship'),
    });
    const { warnings } = validateSkills({ root });
    assert.ok(!warnings.some((w) => w.startsWith('coverage:')));
  });

  test('reports a skill listed in two groups (skill-in-multiple-groups)', () => {
    const root = base({
      '.pi/skills/update-skills/groups.yaml': GROUPS(
        { core: ['alpha', 'beta'], tooling: ['alpha'] },
        PIPELINE_HEADER(),
      ),
    });
    assert.ok(checks(root).includes('skill-in-multiple-groups'));
  });

  test('reports a skill duplicated inside one group (duplicate-skill-in-group)', () => {
    const root = base({
      '.pi/skills/update-skills/groups.yaml': GROUPS(
        { core: ['alpha', 'alpha', 'beta'] },
        PIPELINE_HEADER(),
      ),
    });
    assert.ok(checks(root).includes('duplicate-skill-in-group'));
  });

  test('the real repository passes', () => {
    const { failures, stats } = validateSkills({ root: REPO_ROOT });
    assert.deepEqual(
      failures,
      [],
      `unexpected failures:\n${failures.map((f) => `${f.check} ${f.location} ${f.message}`).join('\n')}`,
    );
    assert.ok(stats.skills > 100, `expected the real skills tree, got ${stats.skills} skills`);
    assert.ok(stats.rules > 1000, `expected the real rule corpus, got ${stats.rules} rules`);
  });

  // ---- target-existence ---------------------------------------------------

  test('reports a bare target that does not exist (target-exists)', () => {
    const root = base({
      '.pi/skills/alpha/references/rules.yaml': RULES(
        RULE('alpha/missing', { target: 'nonexistent/path.txt' }),
      ),
    });
    const checks = validateSkills({ root }).failures.map((f) => f.check);
    // alpha has a dead target; beta's **/*.ts still resolves to the seed
    assert.ok(checks.includes('target-exists'));
    assert.ok(checks.filter((c) => c === 'target-exists').length >= 1);
  });

  test('a valid bare target does not fail', () => {
    // src/index.ts is seeded by the fixture builder
    const root = base({
      '.pi/skills/alpha/references/rules.yaml': RULES(
        RULE('alpha/pkg', { target: 'src/index.ts' }),
      ),
    });
    // beta's **/*.ts resolves; alpha's pkg resolves
    assert.deepEqual(validateSkills({ root }).failures, []);
  });

  test('expectedAbsent: a dead target is the intended state, not a warning', () => {
    const root = base({
      '.pi/skills/alpha/references/rules.yaml': RULES(
        RULE('alpha/absent', { type: 'anti-pattern', target: '**/.env' }),
      ).replace('    severity: warn', '    severity: warn\n    expectedAbsent: true'),
    });
    const { failures, warnings } = validateSkills({ root });
    assert.deepEqual(failures, []);
    assert.ok(!warnings.some((w) => w.includes('alpha/absent')));
  });

  test('expectedAbsent: a target that does match fails as unexpectedly present', () => {
    const root = base({
      '.pi/skills/alpha/references/rules.yaml': RULES(
        RULE('alpha/present', { type: 'anti-pattern', target: 'src/index.ts' }),
      ).replace('    severity: warn', '    severity: warn\n    expectedAbsent: true'),
    });
    const checks = validateSkills({ root }).failures.map((f) => f.check);
    assert.ok(checks.includes('target-unexpectedly-present'));
  });

  test('expectedAbsent: a gitignored artifact is not an offence, it cannot be committed', () => {
    // The real case this pins: `contracts/.env` exists on every developer's
    // machine, is ignored, and is exactly what the anti-commit rule forbids
    // committing. Failing on an ignored file made the gate red for everyone.
    const root = base({
      '.pi/skills/alpha/references/rules.yaml': RULES(
        RULE('alpha/env', { type: 'anti-pattern', target: '**/.env' }),
      ).replace('    severity: warn', '    severity: warn\n    expectedAbsent: true'),
      '.gitignore': '.env\n',
      '.env': 'SECRET=1\n',
    });
    execFileSync('git', ['init', '-q'], { cwd: root });
    assert.deepEqual(validateSkills({ root }).failures, []);
  });

  test('rules: none declares a skill with no machine-checkable rules', () => {
    // A skill that makes no claim about this codebase has nothing to verify;
    // the coverage summary must not nag about it.
    const root = base({
      '.pi/skills/alpha/SKILL.md': `${SKILL_MD('alpha').replace(
        'description:',
        'rules: none\ndescription:',
      )}`,
    });
    fs.rmSync(path.join(root, '.pi/skills/alpha/references/rules.yaml'));
    const { warnings, failures } = validateSkills({ root });
    assert.deepEqual(failures, []);
    assert.ok(!warnings.some((w) => w.startsWith('coverage:')));
  });

  test('rules: none plus a rules.yaml contradicts itself', () => {
    const root = base({
      '.pi/skills/alpha/SKILL.md': `${SKILL_MD('alpha').replace(
        'description:',
        'rules: none\ndescription:',
      )}`,
    });
    const checks = validateSkills({ root }).failures.map((f) => f.check);
    assert.ok(checks.includes('rules-none-with-rules'));
  });

  test('a valid glob target (e.g. **/*.ts) passes', () => {
    const root = base();
    const failures = validateSkills({ root }).failures;
    // **/*.ts resolves to the seeded src/index.ts
    assert.ok(
      !failures.some((f) => f.check === 'target-exists'),
      `unexpected target-exists failure: ${JSON.stringify(failures)}`,
    );
  });

  test('a dead glob target is reported with a clear message', () => {
    const root = base({
      '.pi/skills/alpha/references/rules.yaml': RULES(
        RULE('alpha/dead-glob', { target: 'this-dir-does-not-exist/**/*.ts' }),
      ),
    });
    const { failures } = validateSkills({ root });
    const hit = failures.find(
      (f) => f.check === 'target-exists' && f.message.includes('dead-glob'),
    );
    assert.ok(
      hit,
      `expected a target-exists failure for dead-glob, got: ${JSON.stringify(failures)}`,
    );
  });

  test('pipe-separated alternatives — one hit is enough', () => {
    const root = base({
      '.pi/skills/alpha/references/rules.yaml': RULES(
        RULE('alpha/alt', { target: 'nonexistent.txt|src/index.ts' }),
      ),
    });
    // src/index.ts is a hit, so no failure
    assert.deepEqual(validateSkills({ root }).failures, []);
  });

  test('pipe-separated alternatives — all dead is a failure', () => {
    const root = base({
      '.pi/skills/alpha/references/rules.yaml': RULES(
        RULE('alpha/both-dead', { target: 'aaa.txt|bbb.txt' }),
      ),
    });
    const failures = validateSkills({ root }).failures;
    const hasDead = failures.some(
      (f) => f.check === 'target-exists' && f.message.includes('both-dead'),
    );
    assert.ok(hasDead, `expected dead target for both-dead, got: ${JSON.stringify(failures)}`);
  });
});
