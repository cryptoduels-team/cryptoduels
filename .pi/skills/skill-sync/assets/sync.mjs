#!/usr/bin/env node
/**
 * sync.mjs — Generate auto-invoke skill tables in AGENTS.md from SKILL.md frontmatter.
 *
 * Cross-platform Node.js ES module. No external dependencies.
 *
 * Usage:
 *   node sync.mjs                  # Full sync
 *   node sync.mjs --dry-run        # Preview changes
 *   node sync.mjs --scope contracts # Only process a specific scope
 *   node sync.mjs --check          # Exit 0 if in sync, 1 if not (CI mode)
 */

import { readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync } from 'node:fs';
import { join, dirname, basename } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
// .pi/skills/skill-sync/assets/ → go up 4 levels to project root
const PROJECT_ROOT = join(__dirname, '..', '..', '..', '..');

const SKILLS_DIR = join(PROJECT_ROOT, '.pi', 'skills');
const AGENTS_FILE = join(PROJECT_ROOT, 'AGENTS.md');

// --- CLI flag parsing ---
let dryRun = false;
let scopeFilter = '';
let checkMode = false;

for (let i = 2; i < process.argv.length; i++) {
  switch (process.argv[i]) {
    case '--dry-run':
      dryRun = true;
      break;
    case '--scope':
      scopeFilter = process.argv[++i] || '';
      break;
    case '--check':
      checkMode = true;
      break;
    default:
      console.error(`Unknown flag: ${process.argv[i]}`);
      console.error('Usage: node sync.mjs [--dry-run] [--scope <scope>] [--check]');
      process.exit(1);
  }
}

// --- Scope → section title mapping (ordered) ---
const SCOPE_ORDER = [
  { scope: 'root', title: 'Meta-skills (orquestacion)' },
  { scope: 'contracts', title: 'Contratos (scope: contracts)' },
  { scope: 'backend', title: 'Backend (scope: worker, ws)' },
  { scope: 'frontend', title: 'Frontend (scope: frontend, lobby, games, wallet)' },
  { scope: 'shared', title: 'Shared (scope: shared)' },
  { scope: 'web3', title: 'Other (web3)' },
  { scope: 'design', title: 'Other (design)' },
  { scope: 'fullstack', title: 'Other (fullstack)' },
  { scope: 'all', title: 'Other (all)' },
  { scope: 'project', title: 'Other (project)' },
];

// --- Parse frontmatter from SKILL.md ---
function parseFrontmatter(content) {
  // Strip UTF-8 BOM before anchoring — 12 skills ship with BOM and failed the /^---/ match
  const trimmed = content.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
  const match = trimmed.match(/^---\n([\s\S]*?)\n---/);
  if (!match) return null;

  const fmLines = match[1].split('\n');
  const fields = {};
  let currentKey = null;
  let currentList = null;

  for (const line of fmLines) {
    // Check for list item under current key
    const listMatch = line.match(/^[\s-]+-\s+(.+)$/);
    if (listMatch && currentKey) {
      if (!fields[currentKey]) fields[currentKey] = [];
      fields[currentKey].push(listMatch[1].replace(/^["']|["']$/g, '').trim());
      continue;
    }

    // Check for key: value
    const keyMatch = line.match(/^(\w[\w-]*):\s*(.*)$/);
    if (keyMatch) {
      currentKey = keyMatch[1];
      const value = keyMatch[2].trim();
      if (value === '' || value === 'true' || value === 'false') {
        if (value === 'false') {
          fields[currentKey] = false;
        } else if (value === 'true') {
          fields[currentKey] = true;
        } else {
          fields[currentKey] = []; // empty list, will be populated by list items
        }
      } else {
        // Strip quotes
        fields[currentKey] = value.replace(/^["']|["']$/g, '');
      }
      continue;
    }

    // Multi-line string with >
    const descMatch = line.match(/^>\s*(.+)$/);
    if (descMatch && currentKey) {
      if (typeof fields[currentKey] === 'string') {
        fields[currentKey] += ' ' + descMatch[1].replace(/^["']|["']$/g, '');
      } else if (Array.isArray(fields[currentKey]) && fields[currentKey].length === 0) {
        // Was initialized as empty list but got a > continuation — treat as string
        fields[currentKey] = descMatch[1].replace(/^["']|["']$/g, '');
      }
      continue;
    }
  }

  return fields;
}

// --- Check if skill is MERGED ---
function isMerged(content) {
  const lines = content.replace(/\r\n/g, '\n').split('\n').slice(0, 5);
  return lines.some(line => line.toLowerCase().includes('merged into'));
}

// --- Collect skill data ---
if (!existsSync(SKILLS_DIR)) {
  console.error(`ERROR: Skills directory not found at ${SKILLS_DIR}`);
  process.exit(1);
}

if (!existsSync(AGENTS_FILE)) {
  console.error(`ERROR: AGENTS.md not found at ${AGENTS_FILE}`);
  process.exit(1);
}

const skillDirs = readdirSync(SKILLS_DIR).filter(d => {
  const skillMd = join(SKILLS_DIR, d, 'SKILL.md');
  return existsSync(skillMd);
});

const scopeSkills = {};
const missingMetadata = [];
let totalSkills = 0;
let processedSkills = 0;
let mergedCount = 0;
let autoInvokeFalseCount = 0;

for (const skillDir of skillDirs) {
  totalSkills++;
  const skillFile = join(SKILLS_DIR, skillDir, 'SKILL.md');
  const content = readFileSync(skillFile, 'utf-8');

  // Skip MERGED skills (case-insensitive)
  if (isMerged(content)) {
    mergedCount++;
    continue;
  }

  const fm = parseFrontmatter(content);
  if (!fm) {
    missingMetadata.push(`${skillDir} (no frontmatter)`);
    continue;
  }

  const name = fm.name || '';
  const scope = fm.scope || '';
  const trigger = fm.trigger || '';
  const autoInvoke = fm.auto_invoke;

  if (!name) {
    missingMetadata.push(`${skillDir} (missing: name)`);
    continue;
  }
  if (!scope) {
    missingMetadata.push(`${skillDir} (missing: scope)`);
    continue;
  }

  // Skip auto_invoke: false
  if (autoInvoke === false) {
    autoInvokeFalseCount++;
    continue;
  }

  // auto_invoke must be a non-empty list or truthy
  if (!autoInvoke || (Array.isArray(autoInvoke) && autoInvoke.length === 0)) {
    missingMetadata.push(`${skillDir} (missing: auto_invoke)`);
    continue;
  }

  // Apply scope filter
  if (scopeFilter && scope !== scopeFilter) {
    continue;
  }

  processedSkills++;

  // Get first auto_invoke item as "Accion"
  const firstAction = Array.isArray(autoInvoke) ? autoInvoke[0] : String(autoInvoke);

  // Truncate trigger to 80 chars
  let triggerShort = trigger;
  if (triggerShort.length > 80) {
    triggerShort = triggerShort.substring(0, 77) + '...';
  }

  // Initialize scope bucket if needed
  if (!scopeSkills[scope]) scopeSkills[scope] = [];

  scopeSkills[scope].push({
    name,
    scope,
    firstAction,
    triggerShort,
    row: `| ${firstAction} | \`${name}\` | ${triggerShort} |`,
  });
}

// --- Generate the skills section ---
function generateSection() {
  let output = '## Skills — Auto-invocacion\n\n';
  output += 'Skills ubicadas en `.pi/skills/` (registro del proyecto). Pi las carga via `.pi/settings.json` (\"skills\": [\".pi/skills\"]) y expone los pipelines como slash commands en `.pi/prompts/`.\n\n';

  // Generate tables in SCOPE_ORDER
  for (const { scope, title } of SCOPE_ORDER) {
    if (scopeFilter && scope !== scopeFilter) continue;
    if (!scopeSkills[scope]) continue;

    output += `### ${title}\n\n`;
    output += '| Accion | Skill | Trigger |\n';
    output += '|--------|-------|---------|\n';
    for (const skill of scopeSkills[scope]) {
      output += `${skill.row}\n`;
    }
    output += '\n';
  }

  // Handle any scopes not in SCOPE_ORDER
  for (const scope of Object.keys(scopeSkills)) {
    if (SCOPE_ORDER.find(s => s.scope === scope)) continue;
    if (scopeFilter && scope !== scopeFilter) continue;

    output += `### Other (${scope})\n\n`;
    output += '| Accion | Skill | Trigger |\n';
    output += '|--------|-------|---------|\n';
    for (const skill of scopeSkills[scope]) {
      output += `${skill.row}\n`;
    }
    output += '\n';
  }

  return output;
}

const newSection = generateSection();

// --- Replace section in AGENTS.md using sentinels ---
function replaceSection(content, newSection) {
  const beginSentinel = '<!-- skill-sync:begin -->';
  const endSentinel = '<!-- skill-sync:end -->';

  const beginIdx = content.indexOf(beginSentinel);
  const endIdx = content.indexOf(endSentinel, beginIdx + beginSentinel.length);

  if (beginIdx !== -1 && endIdx !== -1) {
    // Sentinels exist — replace content between them
    const trimmed = newSection.trimEnd();
    return content.substring(0, beginIdx + beginSentinel.length) + '\n\n' +
           trimmed + '\n\n' +
           content.substring(endIdx);
  }

  // Sentinels don't exist — refuse to proceed to avoid data loss.
  // The user must add sentinels manually or run with --force-migrate.
  console.error('ERROR: Sentinel comments not found in AGENTS.md.');
  console.error('Add these markers around the skills tables section:');
  console.error('  <!-- skill-sync:begin -->');
  console.error('  ...tables...');
  console.error('  <!-- skill-sync:end -->');
  console.error('');
  console.error('Any content outside the sentinels (e.g. "Zonas" section) is preserved automatically.');
  process.exit(1);
}

// --- Main execution ---
const agentsContent = readFileSync(AGENTS_FILE, 'utf-8');
const newContent = replaceSection(agentsContent, newSection);

if (checkMode) {
  // CI mode: exit 0 if in sync, 1 if not.
  // EOL-agnostic: a Windows checkout writes CRLF while the generated section uses LF,
  // so a raw byte comparison reports drift that does not exist.
  if (newContent.replace(/\r\n/g, '\n') === agentsContent.replace(/\r\n/g, '\n')) {
    console.log('AGENTS.md is in sync.');
    process.exit(0);
  } else {
    console.log('AGENTS.md is NOT in sync. Run without --check to update.');
    process.exit(1);
  }
}

if (dryRun) {
  console.log('=== DRY RUN — would update AGENTS.md ===\n');
  console.log(newSection);
  console.log('=== END DRY RUN ===');
} else {
  // Backup before modifying — __dirname is already the assets/ directory
  const backupFile = join(__dirname, '.agents-backup.md');
  writeFileSync(backupFile, agentsContent, 'utf-8');

  writeFileSync(AGENTS_FILE, newContent, 'utf-8');
  console.log('Updated AGENTS.md successfully.');
}

// --- Report ---
console.log('');
console.log(`Skills processed: ${processedSkills} / ${totalSkills}`);
console.log(`Skills skipped (MERGED): ${mergedCount}`);
console.log(`Skills skipped (auto_invoke=false): ${autoInvokeFalseCount}`);

if (missingMetadata.length > 0) {
  console.log('');
  console.log('WARNING: Skills missing required metadata:');
  for (const entry of missingMetadata) {
    console.log(`  - ${entry}`);
  }
}
