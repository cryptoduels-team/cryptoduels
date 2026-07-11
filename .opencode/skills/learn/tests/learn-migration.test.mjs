import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

const __dirname = dirname(fileURLToPath(import.meta.url));
const skillDir = join(__dirname, '..');
const skillMdPath = join(skillDir, 'SKILL.md');
const qualityCriteriaPath = join(skillDir, 'references', 'quality-criteria.md');
const researchMethodologyPath = join(skillDir, 'references', 'research-methodology.md');

const skillMd = readFileSync(skillMdPath, 'utf-8');
const qualityCriteria = readFileSync(qualityCriteriaPath, 'utf-8');
const researchMethodology = readFileSync(researchMethodologyPath, 'utf-8');

describe('B1 — No Claude Code tool references', () => {
  test('SKILL.md must not reference EnterPlanMode', () => {
    assert.ok(
      !skillMd.includes('EnterPlanMode'),
      'EnterPlanMode is a Claude Code tool — does not exist in OpenCode'
    );
  });

  test('SKILL.md must not reference ExitPlanMode', () => {
    assert.ok(
      !skillMd.includes('ExitPlanMode'),
      'ExitPlanMode is a Claude Code tool — does not exist in OpenCode'
    );
  });
});

describe('B2 — Correct skill directory path', () => {
  test('SKILL.md must use .opencode/skills/ not .claude/skills/', () => {
    assert.ok(
      !skillMd.includes('.claude/skills/'),
      '.claude/skills/ does not exist in this project — use .opencode/skills/'
    );
    assert.ok(
      skillMd.includes('.opencode/skills/'),
      'Should reference .opencode/skills/ as the skill directory'
    );
  });
});

describe('B3 — Correct project file (AGENTS.md not CLAUDE.md)', () => {
  test('SKILL.md must not reference CLAUDE.md as a file to read or update', () => {
    assert.ok(
      !skillMd.includes('CLAUDE.md'),
      'CLAUDE.md does not exist in this project — use AGENTS.md'
    );
  });

  test('SKILL.md must reference AGENTS.md', () => {
    assert.ok(
      skillMd.includes('AGENTS.md'),
      'Should reference AGENTS.md as the project skill registry'
    );
  });
});

describe('B4 — Correct Context7 MCP tool names', () => {
  test('SKILL.md must not use mcp__plugin_context7 prefix', () => {
    assert.ok(
      !skillMd.includes('mcp__plugin_context7'),
      'mcp__plugin_context7 is the Claude Code MCP naming — OpenCode uses context7_* prefix'
    );
  });

  test('SKILL.md must reference context7_resolve-library-id', () => {
    assert.ok(
      skillMd.includes('context7_resolve-library-id'),
      'Should use context7_resolve-library-id (OpenCode MCP tool name)'
    );
  });

  test('SKILL.md must reference context7_query-docs', () => {
    assert.ok(
      skillMd.includes('context7_query-docs'),
      'Should use context7_query-docs (OpenCode MCP tool name)'
    );
  });
});

describe('C1 — --shallow must not contradict rules.yaml obligation', () => {
  test('--shallow flag description must not say "sin references/"', () => {
    const shallowLine = skillMd.split('\n').find(l => l.includes('--shallow'));
    if (shallowLine) {
      assert.ok(
        !shallowLine.includes('sin references/'),
        '--shallow cannot skip references/ entirely — rules.yaml is OBLIGATORIO siempre'
      );
    }
  });

  test('rules.yaml must be documented as obligatory regardless of --shallow', () => {
    assert.ok(
      skillMd.toLowerCase().includes('obligatorio') &&
      skillMd.includes('rules.yaml'),
      'rules.yaml must be marked as OBLIGATORIO regardless of mode'
    );
  });
});

describe('W1 — WebSearch adapted to OpenCode', () => {
  test('SKILL.md must not reference WebSearch as a tool name', () => {
    assert.ok(
      !/\bWebSearch\b/.test(skillMd),
      'WebSearch is not an OpenCode tool — must be adapted to webfetch or documented as unavailable'
    );
  });

  test('SKILL.md must provide an OpenCode-compatible alternative for web research', () => {
    assert.ok(
      skillMd.includes('webfetch') || skillMd.includes('webfetch'),
      'Must provide webfetch or equivalent OpenCode tool for web research'
    );
  });
});

describe('W3 — No allowed-tools in frontmatter', () => {
  test('frontmatter must not contain allowed-tools field', () => {
    const fmMatch = skillMd.match(/^---\r?\n([\s\S]*?)\r?\n---/);
    assert.ok(fmMatch, 'Must have frontmatter');
    assert.ok(
      !fmMatch[1].includes('allowed-tools'),
      'allowed-tools is dead metadata in OpenCode — remove from frontmatter'
    );
  });
});

describe('W4 — description must be single line', () => {
  test('frontmatter description must not use >- folding', () => {
    const fmMatch = skillMd.match(/^---\r?\n([\s\S]*?)\r?\n---/);
    assert.ok(fmMatch, 'Must have frontmatter');
    assert.ok(
      !fmMatch[1].includes('description: >-') && !fmMatch[1].includes('description: >'),
      'description must be a single physical line, not YAML folded — per skill-creator style guide'
    );
  });
});

describe('W5 — Must reference skill-creator for structure/style delegation', () => {
  test('SKILL.md must reference skill-creator', () => {
    assert.ok(
      skillMd.includes('skill-creator'),
      'Must delegate structure/style to skill-creator per user instruction'
    );
  });
});

describe('W6 — skill-sync referenced as skill, not slash command', () => {
  test('SKILL.md must not use /skill-sync slash command notation', () => {
    assert.ok(
      !skillMd.includes('/skill-sync'),
      '/skill-sync is Claude Code slash command notation — use skill name "skill-sync" instead'
    );
  });
});

describe('W7 — Optional project files must have existence guard', () => {
  test('docs/SPEC.md read must be guarded', () => {
    assert.ok(
      skillMd.includes('docs/SPEC.md') && skillMd.match(/exist|existe|Si.*docs\/SPEC/i),
      'docs/SPEC.md read must be conditional on file existence'
    );
  });

  test('docs/STACK.md read must be guarded', () => {
    assert.ok(
      skillMd.includes('docs/STACK.md') && skillMd.match(/exist|existe|Si.*docs\/STACK/i),
      'docs/STACK.md read must be conditional on file existence'
    );
  });
});

describe('W2 — Line limit exception for meta-skills', () => {
  test('quality-criteria.md must not enforce 500-line hard limit as absolute', () => {
    assert.ok(
      !qualityCriteria.includes('< 500 lineas') || qualityCriteria.includes('excepcion') || qualityCriteria.includes('meta-skill'),
      'quality-criteria should note meta-skill exception to line limit, or remove the hard 500 cap'
    );
  });
});
