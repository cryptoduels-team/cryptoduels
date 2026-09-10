#!/usr/bin/env node
/**
 * Validates the skills layer: SKILL.md frontmatter, references/rules.yaml schema
 * and the update-skills group index.
 *
 * Why this exists: 135 skills, 113 rules.yaml and an index that is consumed by
 * tooling had no machine check at all. The defects it now guards against were
 * real and silent: three rules.yaml files that did not even parse, six index
 * entries pointing at names instead of directories, an empty group, rules with
 * an undocumented severity whose exit-code behaviour was undefined, and eleven
 * SKILL.md files carrying a UTF-8 BOM that made BOM-less parsers skip them.
 *
 * Usage: node scripts/skills/validate-skills.mjs [--root <dir>]
 */

import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import YAML from 'yaml';

const RULE_TYPES = new Set([
  'config',
  'anti-pattern',
  'version',
  'pattern',
  'convention',
  'llm-eval',
]);

/**
 * Types found in the corpus that the spec does not define. Frozen on purpose:
 * using one is reported, growing the count of one is a failure, so the debt is
 * visible instead of quietly normalised.
 */
export const LEGACY_TYPES = new Map([
  // 83 -> 89 on 2026-09-10: the 2026-09-08 skills-refresh port brought six MCP
  // extension rules (mcp-security/MCP-X1..X6). Each is "N/A: CryptoDuels does not
  // implement MCP servers", which is exactly what the 83 existing n/a rules say, so
  // the category is right and the number had to move. Defining "n/a" in the
  // verify-skills spec would retire this entry instead of tracking it.
  ['n/a', 89],
  ['note', 7],
  ['discovery', 5],
]);

/**
 * Pipeline/procedure skills: they describe *how to work*, not knowledge about the
 * stack, so they live in no group and carry no rules.yaml. The canonical prose
 * list is the header of .pi/skills/update-skills/groups.yaml; this set is the
 * machine-readable half and `pipeline-list-drift` fails when the two diverge.
 */
export const PIPELINE_SKILLS = new Set([
  'enforce-skills',
  'enterprise-review',
  'ship',
  'update-skills',
  'verify-skills',
  'skill-sync',
  'skill-creator',
  'learn',
  'sprint-journal',
  'output-skill',
  'sync-project-docs',
  'write-adr',
  'evaluate-dependency',
  'grill-with-docs',
  'ponytail',
  'ponytail-audit',
  'ponytail-debt',
  'ponytail-help',
  'ponytail-review',
]);

const SEVERITIES = new Set(['error', 'warn', 'info']);

/** Types whose algorithm consumes `expect` (verify-skills spec, "Interpretacion de expect"). */
const EXPECT_REQUIRED = new Set(['pattern', 'anti-pattern', 'config', 'version', 'llm-eval']);

const SKILL_NAME_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const MAX_NAME = 64;
const MAX_DESCRIPTION = 1024;

function listDirs(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .filter((e) => e.isDirectory())
    .map((e) => e.name)
    .sort();
}

function readIfExists(file) {
  return fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : undefined;
}

function parseYamlFile(file, failures) {
  const raw = readIfExists(file);
  if (raw === undefined) return undefined;
  try {
    return YAML.parse(raw);
  } catch (error) {
    failures.push({
      check: 'yaml-parses',
      location: file,
      message: `invalid YAML: ${String(error.message).split('\n')[0]}`,
    });
    return undefined;
  }
}

function parseFrontmatter(raw) {
  // A UTF-8 BOM (EF BB BF) breaks the /^---/ anchor. Every parser in this repo
  // must strip it: eleven SKILL.md shipped with one and were skipped silently by
  // the parsers that did not.
  const text = raw.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
  if (!text.startsWith('---')) return undefined;
  const end = text.indexOf('\n---', 3);
  if (end === -1) return undefined;
  try {
    return YAML.parse(text.slice(3, end));
  } catch {
    return undefined;
  }
}

export function validateSkills({ root = process.cwd(), legacyTypes = LEGACY_TYPES } = {}) {
  const failures = [];
  const warnings = [];
  const skillsDir = path.join(root, '.pi', 'skills');
  const groupsFile = path.join(skillsDir, 'update-skills', 'groups.yaml');

  const dirs = listDirs(skillsDir);
  const skills = dirs.filter((d) => fs.existsSync(path.join(skillsDir, d, 'SKILL.md')));

  // A directory carrying rules.yaml but no SKILL.md is a broken skill, not a skill.
  for (const dir of dirs) {
    if (skills.includes(dir)) continue;
    if (fs.existsSync(path.join(skillsDir, dir, 'references', 'rules.yaml'))) {
      failures.push({
        check: 'skill-has-manifest',
        location: `.pi/skills/${dir}`,
        message: 'has references/rules.yaml but no SKILL.md',
      });
    }
  }

  // --- SKILL.md frontmatter -------------------------------------------------
  for (const dir of skills) {
    const rel = `.pi/skills/${dir}/SKILL.md`;
    const raw = fs.readFileSync(path.join(skillsDir, dir, 'SKILL.md'), 'utf8');
    if (raw.startsWith('\uFEFF'))
      warnings.push(
        `bom: ${rel} starts with a UTF-8 BOM — every parser must strip it, and the ones that do not skip the skill silently`,
      );
    const fm = parseFrontmatter(raw);
    if (!fm) {
      failures.push({
        check: 'frontmatter',
        location: rel,
        message: 'missing or unparsable --- block',
      });
      continue;
    }
    const name = typeof fm.name === 'string' ? fm.name : '';
    const description = typeof fm.description === 'string' ? fm.description : '';
    if (!name) failures.push({ check: 'frontmatter', location: rel, message: 'missing name' });
    if (!description)
      failures.push({ check: 'frontmatter', location: rel, message: 'missing description' });
    if (name && (!SKILL_NAME_RE.test(name) || name.length > MAX_NAME))
      failures.push({
        check: 'frontmatter',
        location: rel,
        message: `name "${name}" must be lowercase alphanumeric with single hyphens, max ${MAX_NAME} chars`,
      });
    if (description.length > MAX_DESCRIPTION)
      failures.push({
        check: 'frontmatter',
        location: rel,
        message: `description is ${description.length} chars (max ${MAX_DESCRIPTION})`,
      });
  }

  // --- references/rules.yaml ------------------------------------------------
  const typeCounts = new Map();
  let ruleCount = 0;
  let rulesFiles = 0;

  for (const dir of skills) {
    const file = path.join(skillsDir, dir, 'references', 'rules.yaml');
    if (!fs.existsSync(file)) continue;
    rulesFiles++;
    const rel = `.pi/skills/${dir}/references/rules.yaml`;
    const doc = parseYamlFile(file, failures);
    if (doc === undefined) continue;
    if (!Array.isArray(doc?.rules) || doc.rules.length === 0) {
      failures.push({
        check: 'rules-shape',
        location: rel,
        message: 'missing a non-empty rules: array',
      });
      continue;
    }
    const seenIds = new Set();
    for (const rule of doc.rules) {
      ruleCount++;
      const id = rule?.id;
      if (typeof id !== 'string' || !id) {
        failures.push({ check: 'rule-id', location: rel, message: 'rule without a string id' });
        continue;
      }
      if (seenIds.has(id))
        failures.push({ check: 'rule-id', location: rel, message: `duplicate id ${id}` });
      seenIds.add(id);

      const type = rule.type;
      typeCounts.set(type, (typeCounts.get(type) ?? 0) + 1);
      if (!RULE_TYPES.has(type) && !legacyTypes.has(type))
        failures.push({
          check: 'rule-type',
          location: rel,
          message: `${id}: unknown type "${type}"`,
        });

      if (!SEVERITIES.has(rule.severity))
        failures.push({
          check: 'rule-severity',
          location: rel,
          message: `${id}: severity "${rule.severity}" is not one of ${[...SEVERITIES].join(', ')}`,
        });

      if (EXPECT_REQUIRED.has(type) && rule.expect === undefined)
        failures.push({
          check: 'rule-expect',
          location: rel,
          message: `${id}: type ${type} requires expect`,
        });
    }
  }

  for (const [type, frozen] of legacyTypes) {
    const found = typeCounts.get(type) ?? 0;
    if (found === 0) continue;
    warnings.push(
      `docs: type "${type}" is used by ${found} rules but is not in the verify-skills spec`,
    );
    if (found > frozen)
      failures.push({
        check: 'legacy-type-growth',
        location: '.pi/skills/*/references/rules.yaml',
        message: `type "${type}" grew from ${frozen} to ${found}: define it in the spec or migrate the rules`,
      });
  }

  const pipelinesWithRules = [...PIPELINE_SKILLS].filter((d) =>
    fs.existsSync(path.join(skillsDir, d, 'references', 'rules.yaml')),
  );
  if (pipelinesWithRules.length)
    warnings.push(
      `split: ${pipelinesWithRules.length} pipeline skills carry a rules.yaml, which the knowledge/procedure split does not expect: ${pipelinesWithRules.join(', ')}`,
    );

  const knowledge = skills.filter((d) => !PIPELINE_SKILLS.has(d));
  const withoutRules = knowledge.filter(
    (d) => !fs.existsSync(path.join(skillsDir, d, 'references', 'rules.yaml')),
  );
  if (withoutRules.length)
    warnings.push(
      `coverage: ${withoutRules.length}/${knowledge.length} knowledge skills have no rules.yaml, so verify-skills cannot check them: ${withoutRules.join(', ')}`,
    );

  // --- update-skills/groups.yaml -------------------------------------------
  const groupsDoc = parseYamlFile(groupsFile, failures);
  const groups = groupsDoc?.groups;
  if (groups === undefined) {
    failures.push({
      check: 'groups-shape',
      location: '.pi/skills/update-skills/groups.yaml',
      message: 'missing a groups: mapping',
    });
  } else {
    const listed = new Set();
    for (const [group, value] of Object.entries(groups)) {
      const entries = Array.isArray(value?.skills) ? value.skills : [];
      if (!value?.description)
        failures.push({
          check: 'group-description',
          location: `.pi/skills/update-skills/groups.yaml#${group}`,
          message: 'group without a description',
        });
      if (entries.length === 0) {
        failures.push({
          check: 'group-empty',
          location: `.pi/skills/update-skills/groups.yaml#${group}`,
          message: 'group with no skills — a selection on it returns nothing',
        });
        continue;
      }
      for (const entry of entries) {
        // Cross-group membership is intentional in this index (a skill can be in
        // its domain group and in a transversal one), so it is not reported.
        listed.add(entry);
        if (PIPELINE_SKILLS.has(entry))
          failures.push({
            check: 'group-pipeline-skill',
            location: `.pi/skills/update-skills/groups.yaml#${group}`,
            message: `"${entry}" is a pipeline/procedure skill: it must stay out of the knowledge index (see the file header)`,
          });
        if (!skills.includes(entry))
          failures.push({
            check: 'group-phantom',
            location: `.pi/skills/update-skills/groups.yaml#${group}`,
            message: `"${entry}" does not match any .pi/skills/ directory (entries are directory names, not frontmatter names)`,
          });
      }
    }
    const orphans = skills.filter((d) => !listed.has(d) && !PIPELINE_SKILLS.has(d));
    if (orphans.length)
      failures.push({
        check: 'group-orphan',
        location: '.pi/skills/update-skills/groups.yaml',
        message: `${orphans.length} knowledge skills are in no group: ${orphans.join(', ')}`,
      });

    // Anti-drift: the machine-readable set above and the prose list in the file
    // header must name the same skills, or the two halves of the rule diverge.
    const groupsRaw = readIfExists(groupsFile) ?? '';
    const header = groupsRaw.match(/PIPELINE\/PROCEDIMIENTO\s*\(([^)]*)\)/);
    if (!header) {
      warnings.push(
        'drift: groups.yaml header no longer documents the pipeline/procedure exclusion rule',
      );
    } else {
      // The header wraps across comment lines, so the captured block carries "\n# "
      // between names: flatten the comment markers before splitting.
      const named = header[1]
        .replace(/\s*#\s*/g, ' ')
        .split(/,|\sy\sla\s/)
        .map((s) => s.trim())
        .filter((s) => /^[a-z0-9-]+$/.test(s));
      const missingInHeader = [...PIPELINE_SKILLS].filter(
        (n) => !named.includes(n) && !n.startsWith('ponytail'),
      );
      const missingInCode = named.filter((n) => !PIPELINE_SKILLS.has(n));
      const familyOk = /familia ponytail/.test(groupsRaw);
      if (missingInHeader.length || missingInCode.length || !familyOk)
        failures.push({
          check: 'pipeline-list-drift',
          location: '.pi/skills/update-skills/groups.yaml',
          message: `header and code disagree — only in code: [${missingInHeader.join(', ')}] | only in header: [${missingInCode.join(', ')}] | ponytail family documented: ${familyOk}`,
        });
    }
  }

  return {
    failures,
    warnings,
    stats: { skills: skills.length, rulesFiles, rules: ruleCount },
  };
}

function main() {
  const args = process.argv.slice(2);
  const rootArg = args.indexOf('--root');
  const root = rootArg === -1 ? process.cwd() : args[rootArg + 1];
  const { failures, warnings, stats } = validateSkills({ root });

  console.log(
    `skills: ${stats.skills} | rules.yaml files: ${stats.rulesFiles} | rules: ${stats.rules}`,
  );
  for (const warning of warnings) console.log(`WARN  ${warning}`);
  for (const failure of failures)
    console.log(`FAIL  ${failure.check} :: ${failure.location} :: ${failure.message}`);

  if (failures.length > 0) {
    console.error(`\n${failures.length} failure(s).`);
    process.exit(1);
  }
  console.log('\nOK — skills layer is consistent.');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
