import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const skillsRoot = join(__dirname, '..', '..');
const skillMdPath = join(skillsRoot, 'verify-skills', 'SKILL.md');
const skillMd = readFileSync(skillMdPath, 'utf-8');

function readRulesYaml(skillDir) {
  const p = join(skillsRoot, skillDir, 'references', 'rules.yaml');
  if (!existsSync(p)) return null;
  return readFileSync(p, 'utf-8');
}

function parseRules(yamlText) {
  const rules = [];
  const lines = yamlText.split('\n');
  let inRules = false;
  let current = null;
  for (const line of lines) {
    if (line.match(/^rules:\s*$/)) {
      inRules = true;
      continue;
    }
    if (!inRules) continue;
    if (line.match(/^\s+- id:/)) {
      if (current) rules.push(current);
      current = { id: line.replace(/^\s+- id:\s*/, '').replace(/['"]/g, '') };
    } else if (current && line.match(/^\s+type:\s/)) {
      current.type = line.replace(/^\s+type:\s*/, '').trim();
    } else if (current && line.match(/^\s+expect:\s/)) {
      current.expect = line
        .replace(/^\s+expect:\s*/, '')
        .trim()
        .replace(/^['"]|['"]$/g, '');
    } else if (current && line.match(/^\s+target:\s/)) {
      current.target = line
        .replace(/^\s+target:\s*/, '')
        .trim()
        .replace(/^['"]|['"]$/g, '');
    }
  }
  if (current) rules.push(current);
  return rules;
}

describe('B1: config type can produce VIOLATION', () => {
  test('config type must document key extraction + value comparison', () => {
    const typeVerPath = join(skillsRoot, 'verify-skills', 'references', 'type-verification.md');
    const typeVer = existsSync(typeVerPath) ? readFileSync(typeVerPath, 'utf-8') : '';
    const combined = `${skillMd}\n${typeVer}`;
    const configSection = combined.match(/## config[\s\S]*?(?=## |$)/);
    assert.ok(configSection, 'config section must exist in SKILL.md or type-verification.md');
    const text = configSection[0];
    assert.ok(
      text.includes('key') || text.includes('Extract') || text.includes('extract'),
      'config type must document key extraction (grep key, compare value)',
    );
    assert.ok(
      text.includes('contradict') || text.includes('VIOLATION'),
      'config type must be able to produce VIOLATION via value comparison',
    );
  });
});

describe('B2: anti-pattern rules search the anti-pattern, not the correct pattern', () => {
  const skillsToCheck = ['ws-protocol', 'gsap-core', 'siwe-authentication'];
  for (const skill of skillsToCheck) {
    test(`${skill}: no anti-pattern rule has expect matching a correct pattern`, () => {
      const yaml = readRulesYaml(skill);
      if (!yaml) return;
      const rules = parseRules(yaml);
      const antiPatterns = rules.filter((r) => r.type === 'anti-pattern');
      for (const rule of antiPatterns) {
        const expect = rule.expect.toLowerCase();
        const knownCorrect = [
          'safeparse',
          'usedisposetrap',
          'contextsafe',
          'usegsap',
          'registerplugin',
          'autolpha',
          'matchmedia',
          'siwe.generatenonce',
          'verifySiwemessage',
          'disableinitializers',
          'authorizeupgrade',
          'safeerc20',
          'getfeedata',
        ];
        for (const correct of knownCorrect) {
          assert.ok(
            !expect.includes(correct),
            `${rule.id}: anti-pattern expect "${rule.expect}" matches known correct pattern "${correct}" — should be type: pattern, not anti-pattern`,
          );
        }
      }
    });
  }
});

describe('C1: severity has effect on exit codes', () => {
  test('exit codes section must reference severity', () => {
    const exitSection = skillMd.match(/## Exit codes[\s\S]*?(?=## |$)/);
    assert.ok(exitSection, 'Exit codes section must exist');
    const text = exitSection[0];
    assert.ok(
      text.includes('severity') || text.includes('error') || text.includes('warn'),
      'Exit codes must define how severity affects the exit code',
    );
  });
});

describe('C2: version type defines semver comparison', () => {
  test('version type must document semver comparison algorithm', () => {
    const typeVerPath = join(skillsRoot, 'verify-skills', 'references', 'type-verification.md');
    const typeVer = existsSync(typeVerPath) ? readFileSync(typeVerPath, 'utf-8') : '';
    const combined = `${skillMd}\n${typeVer}`;
    const versionSection = combined.match(/## version[\s\S]*?(?=## |$)/);
    assert.ok(versionSection, 'version section must exist in SKILL.md or type-verification.md');
    const text = versionSection[0];
    assert.ok(
      text.includes('semver') ||
        text.includes('range') ||
        text.includes('satisfies') ||
        text.includes('>=') ||
        text.includes('minor'),
      'version type must define semver range comparison (not string equality)',
    );
  });
});

describe('C3: deduplication for skills in multiple groups', () => {
  test('spec must mention dedup for multi-group runs', () => {
    assert.ok(
      skillMd.includes('dedup') ||
        skillMd.includes('Dedup') ||
        skillMd.includes('deduplic') ||
        skillMd.includes('already processed') ||
        skillMd.includes('already verified'),
      'Spec must mention deduplication for skills appearing in multiple groups',
    );
  });
});

describe('C4: exit code 2 behavior in batch mode', () => {
  test('spec must define exit code 2 behavior when 1 of N skills has parse error', () => {
    const exitSection = skillMd.match(/## Exit codes[\s\S]*?(?=## |$)/);
    assert.ok(exitSection, 'Exit codes section must exist');
    const text = exitSection[0];
    assert.ok(
      text.includes('batch') ||
        text.includes('group') ||
        text.includes('partial') ||
        text.includes('continue'),
      'Exit code 2 must define behavior in batch/group mode (continue or abort?)',
    );
  });
});

describe('W6: agent-browser has rules.yaml', () => {
  test('agent-browser must have references/rules.yaml', () => {
    const p = join(skillsRoot, 'agent-browser', 'references', 'rules.yaml');
    assert.ok(existsSync(p), 'agent-browser/references/rules.yaml must exist');
  });

  test('agent-browser rules.yaml must have v1 header', () => {
    const p = join(skillsRoot, 'agent-browser', 'references', 'rules.yaml');
    if (!existsSync(p)) return;
    const content = readFileSync(p, 'utf-8');
    assert.ok(
      content.includes('# Formato: v1'),
      'agent-browser rules.yaml must have # Formato: v1 header',
    );
  });
});

describe('W5: [SKIP] classified in results table', () => {
  test('spec must document [SKIP] as a meta-state', () => {
    assert.ok(
      skillMd.includes('[SKIP]') &&
        (skillMd.includes('meta') ||
          skillMd.includes('pre-verification') ||
          skillMd.includes('pre-filtro') ||
          skillMd.includes('pre-filter')),
      'Spec must document [SKIP] as a meta-state (pre-verification skip), distinct from the 5 verification categories',
    );
  });
});

describe('W9: regex vs literal grep clarification', () => {
  test('spec must clarify whether expect is regex or literal', () => {
    assert.ok(
      skillMd.includes('regex') ||
        skillMd.includes('literal') ||
        skillMd.includes('RegExp') ||
        skillMd.includes('string match'),
      'Spec must clarify whether expect field is treated as regex or literal string',
    );
  });
});
