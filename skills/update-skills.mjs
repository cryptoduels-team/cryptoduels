#!/usr/bin/env node

// update-skills.mjs - Scans .pi/skills/*/SKILL.md and detects version/content drift.
//
// Zero dependencies (node:fs, node:path, node:child_process only).
// Deterministic output.
//
// Usage:
//   node update-skills.mjs --check-only
//   node update-skills.mjs --check-only <skill>
//   node update-skills.mjs --list
//   node update-skills.mjs --group <name>
//   node update-skills.mjs --auto <skill>
//   node update-skills.mjs --deep

import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const BASE_DIR = join(process.cwd(), '.pi', 'skills');

// CRLF-safe helpers (Windows compatibility)

// Normalize CRLF to LF. content.split('\n') leaves trailing \r on Windows.
function crlf(text) {
  return text.replace(/\r\n/g, '\n');
}

function splitLF(text) {
  return text.split('\n');
}

function trimCR(line) {
  return line.replace(/\r$/, '');
}

// ============================================================================
// ============================================================================

function parseFrontmatter(content) {
  // Strip UTF-8 BOM before anchoring: files saved by Windows editors start with
  // EF BB BF and failed the /^---/ match, which made scanAllSkills skip them
  // silently. skill-sync/assets/sync.mjs carries the same guard (its line 64).
  const trimmed = crlf(content.replace(/^\uFEFF/, ''));
  const match = trimmed.match(/^---\n([\s\S]*?)\n---/);
  if (!match) return null;

  const lines = match[1].split('\n');
  const fields = {};
  let currentKey = null;

  for (const line of lines) {
    // List item: "  - item"
    const listMatch = line.match(/^\s+-\s+(.+)$/);
    if (listMatch && currentKey) {
      if (!Array.isArray(fields[currentKey])) {
        fields[currentKey] = [];
      }
      fields[currentKey].push(listMatch[1].replace(/^["']|["']$/g, '').trim());
      continue;
    }

    // Key: value
    const keyMatch = line.match(/^(\w[\w-]*):\s*(.*)$/);
    if (keyMatch) {
      currentKey = keyMatch[1];
      const value = keyMatch[2].trim();
      if (value === 'true') {
        fields[currentKey] = true;
      } else if (value === 'false') {
        fields[currentKey] = false;
      } else if (value === '') {
        fields[currentKey] = [];
      } else {
        fields[currentKey] = value.replace(/^["']|["']$/g, '');
      }
      continue;
    }

    // Multi-line continuation: "> text"
    const contMatch = line.match(/^>\s*(.+)$/);
    if (contMatch && currentKey) {
      const part = contMatch[1].replace(/^["']|["']$/g, '');
      if (typeof fields[currentKey] === 'string') {
        fields[currentKey] += ` ${part}`;
      } else if (Array.isArray(fields[currentKey]) && fields[currentKey].length === 0) {
        fields[currentKey] = part;
      }
    }
  }

  return fields;
}

// ============================================================================
// ============================================================================

function extractVersions(content) {
  const found = [];
  const seen = new Set();
  // Match MAJOR.MINOR or MAJOR.MINOR.PATCH, with optional pre-release
  const re = /(?:v|[@#])?(\d+\.\d+(?:\.\d+)*(?:-[a-zA-Z0-9.]+)?)/g;

  for (const m of content.matchAll(re)) {
    const v = m[1];
    if (!seen.has(v) && /^\d+\.\d/.test(v)) {
      seen.add(v);
      found.push(v);
    }
  }

  return found;
}

// ============================================================================
// ============================================================================

function extractDependencies(pkgs) {
  const dep = {};
  if (pkgs.dependencies) Object.assign(dep, pkgs.dependencies);
  if (pkgs.devDependencies) Object.assign(dep, pkgs.devDependencies);

  const result = {};
  for (const [name, ver] of Object.entries(dep)) {
    result[name] = ver.replace(/^[~^>=< ]+/, '');
  }
  return result;
}

// ============================================================================
// ============================================================================

function detectVersionDrift(skillEntries, pkgDeps) {
  let drift = false;
  const reasons = [];
  let weight = 0;

  for (const { name, versions } of skillEntries || []) {
    for (const ver of versions || []) {
      const normalized = ver.replace(/^[v@#]/, '');
      let pkgVersion = pkgDeps[normalized];

      // Also try matching by package name context
      if (pkgVersion === undefined && name) {
        pkgVersion = pkgDeps[name];
      }
      if (pkgVersion === undefined) continue;

      const partsA = normalizeSemver(normalized);
      const partsB = normalizeSemver(pkgVersion);

      if (lessThan(partsA, partsB)) {
        drift = true;
        const sw = semverWeight(partsA, partsB);
        weight += sw;
        reasons.push(`${name}: ${ver} -> ${pkgVersion}`);
      }
    }
  }

  return { drift, reasons, weight };
}

function normalizeSemver(v) {
  const parts = v.split('.').map((x) => parseInt(x, 10) || 0);
  while (parts.length < 3) parts.push(0);
  return parts;
}

function lessThan(a, b) {
  return (
    a[0] < b[0] || (a[0] === b[0] && a[1] < b[1]) || (a[0] === b[0] && a[1] === b[1] && a[2] < b[2])
  );
}

function semverWeight(a, b) {
  let w = 0;
  if (a[0] < b[0]) w += 3;
  if (a[1] < b[1]) w += 2;
  if (a[2] < b[2]) w += 1;
  return w;
}

// ============================================================================
// ============================================================================

// Volatile section keywords
const VOLATILE_RE = [
  /known\s*issues/i,
  /bugs?\s*(known|list)?/i,
  /upcoming|proximos\s*cambios/i,
  /roadmap/i,
  /\bbeta\b/i,
  /experimental|inestable/i,
  /workaround|soluci[oó]n[i ]/i,
  /\bTODO\b/i,
  /\bFIXME\b/i,
];

function detectContentDrift(content) {
  const count = content.split('\n').reduce((acc, line) => {
    const t = line.trim();
    // Skip comment lines, code fences, and heading-only lines
    if (t.startsWith('<!--') || t.startsWith('//') || t.startsWith('#') || t.startsWith('```'))
      return acc;
    return acc + (VOLATILE_RE.some((re) => re.test(t)) ? 1 : 0);
  }, 0);
  return count;
}

// ============================================================================
// ============================================================================

// Validate that a resolved path stays within the repo root (defense-in-depth).
function assertInsideRepo(resolvedPath) {
  const repoRoot = process.cwd();
  if (!resolvedPath.startsWith(repoRoot)) {
    throw new Error(`[update-skills] path escapes repo: ${resolvedPath}`);
  }
}

function detectTemporalDrift(skillPath) {
  try {
    assertInsideRepo(skillPath);
    const raw = execFileSync('git', ['log', '-1', '--format=%ci', skillPath], {
      encoding: 'utf-8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();

    if (!raw) return { daysAgo: 0, penalty: 0, fresh: true };

    const lastMod = new Date(raw);
    if (Number.isNaN(lastMod.getTime())) return { daysAgo: 0, penalty: 0, fresh: true };

    const daysAgo = Math.floor((Date.now() - lastMod.getTime()) / 86400000);
    let penalty = 0;
    if (daysAgo > 180) penalty = 50;
    else if (daysAgo > 120) penalty = 30;

    return { daysAgo, penalty, fresh: penalty === 0 };
  } catch {
    return { daysAgo: 0, penalty: 0, fresh: true };
  }
}

// ============================================================================
// ============================================================================

const LIB_RE = {
  framework: /next\.js|react|wagmi|viem|tanstack|tailwind|framer|mantine|radix|shadcn/i,
  contract: /solidity|contract|openzeppelin|vrf|erc-|uups|proxy|forge\s|\.\.sol/i,
  meta: /meta[-_]?skill|clean[-_]?code|testing[-_]?patterns|clean[-_]?architecture/i,
};

function classifyLibraryType(content) {
  if (LIB_RE.meta.test(content)) return { type: 'Meta', multipler: 0.5 };
  if (LIB_RE.contract.test(content)) return { type: 'Contract', multipler: 0.7 };
  if (LIB_RE.framework.test(content)) return { type: 'Framework', multipler: 1.5 };
  return { type: 'Utility', multipler: 1.0 };
}

// ============================================================================
// ============================================================================

function calculateDriftScore(skill) {
  let score = 100;

  // Temporal drift
  const temporal = detectTemporalDrift(skill.path);
  score -= temporal.penalty;

  // Collect all package.json deps (root + workspace packages)
  const allDeps = {};

  // Root package.json
  try {
    const rootPath = join(process.cwd(), 'package.json');
    if (existsSync(rootPath)) {
      Object.assign(allDeps, extractDependencies(JSON.parse(readFileSync(rootPath, 'utf-8'))));
    }
  } catch {
    /* ignore */
  }

  // Workspace package.json files
  try {
    const root = process.cwd();
    const patterns = [
      join(root, 'packages', '*', 'package.json'),
      join(root, 'apps', '*', 'package.json'),
      join(root, 'contracts', 'package.json'),
    ];
    for (const pattern of patterns) {
      const dir = pattern.replace(/(?:\/\*)|(\/package\.json)$/, '');
      if (existsSync(dir)) {
        const subEntries = readdirSync(dir);
        for (const sub of subEntries) {
          const subPath = join(dir, sub, 'package.json');
          if (existsSync(subPath) && sub !== 'node_modules') {
            try {
              Object.assign(
                allDeps,
                extractDependencies(JSON.parse(readFileSync(subPath, 'utf-8'))),
              );
            } catch {
              /* ignore */
            }
          }
        }
      }
    }
  } catch {
    /* ignore */
  }

  // Version drift (pass as array of {name, versions})
  const vdrift = detectVersionDrift([{ name: skill.name, versions: skill.versions }], allDeps);
  score -= vdrift.weight * 10;

  // Content drift
  const cdrift = detectContentDrift(skill.content);

  // Library type modifier
  const libType = classifyLibraryType(skill.content);
  score = Math.round(score * libType.multipler);

  // Clamp
  score = Math.max(0, Math.min(100, score));

  return {
    score,
    temporal,
    versionDrift: vdrift,
    contentDriftCount: cdrift,
    libType,
  };
}

// ============================================================================
// ============================================================================

function categorizeScore(score) {
  if (score < 50) return 'drift';
  if (score < 80) return 'aging';
  return 'fresh';
}

// ============================================================================
// ============================================================================

// Pipeline/procedure skills describe how to work, not what is true about the
// stack, so they have no upstream to track and the drift scan must skip them.
// The list is read from the canonical rule in the groups.yaml header instead of
// being duplicated here: CI fails when that header and its machine-readable
// counterpart (scripts/skills/validate-skills.mjs) diverge.
const PIPELINE_FALLBACK = ['update-skills', 'skill-sync'];

function readPipelineSkills() {
  try {
    const raw = readFileSync(join(BASE_DIR, 'update-skills', 'groups.yaml'), 'utf-8');
    const match = raw.match(/PIPELINE\/PROCEDIMIENTO\s*\(([^)]*)\)/);
    if (!match) return PIPELINE_FALLBACK;
    const named = match[1]
      .replace(/\s*#\s*/g, ' ')
      .split(/,|\sy\sla\s/)
      .map((s) => s.trim())
      .filter((s) => /^[a-z0-9-]+$/.test(s));
    const family = /familia ponytail/.test(raw)
      ? ['ponytail', 'ponytail-audit', 'ponytail-debt', 'ponytail-help', 'ponytail-review']
      : [];
    const all = [...new Set([...named, ...family])];
    return all.length ? all : PIPELINE_FALLBACK;
  } catch {
    return PIPELINE_FALLBACK;
  }
}

async function scanAllSkills() {
  if (!existsSync(BASE_DIR)) {
    console.error(`ERROR: Skills directory not found at ${BASE_DIR}`);
    process.exit(1);
  }

  const pipeline = new Set(readPipelineSkills());

  const dirs = readdirSync(BASE_DIR).filter((d) => {
    return (
      existsSync(join(BASE_DIR, d, 'SKILL.md')) &&
      !d.startsWith('_') &&
      !d.startsWith('.') &&
      !pipeline.has(d)
    );
  });

  const results = [];

  for (const dir of dirs) {
    const skillFile = join(BASE_DIR, dir, 'SKILL.md');
    let content;
    try {
      content = crlf(readFileSync(skillFile, 'utf-8'));
    } catch {
      continue;
    }

    const fm = parseFrontmatter(content);
    if (!fm) continue;

    const name = fm.name || dir;
    const versions = extractVersions(content);

    const info = calculateDriftScore({ name, path: skillFile, content, versions });

    // Build reason lines
    const reasons = [];

    if (versions.length > 0 && !info.versionDrift.drift) {
      // Non-pre-release versions exist, but no drift
      const nonPre = versions.filter((v) => !v.includes('-'));
      if (nonPre.length > 0) {
        reasons.push('sin version drift (al dia)');
      } else if (versions.length > 0) {
        reasons.push('solo versiones pre-release');
      }
    }

    if (!info.temporal.fresh) {
      reasons.push('envejeciendo');
    }

    if (info.versionDrift.drift) {
      for (const r of info.versionDrift.reasons) {
        reasons.push(`version drift: ${r}`);
      }
    }

    if (info.contentDriftCount > 0) {
      reasons.push(`${info.contentDriftCount} secciones volatiles`);
    }

    results.push({
      name,
      dir,
      score: info.score,
      status: categorizeScore(info.score),
      reasons,
      versionDrift: info.versionDrift,
      temporal: info.temporal,
      libType: info.libType.type,
      contentDriftCount: info.contentDriftCount,
      scope: fm.scope,
    });
  }

  // Sort: worse scores first
  results.sort((a, b) => a.score - b.score);

  return results;
}

// ============================================================================
// ============================================================================

function parseGroupsYaml() {
  const groupsPath = join(BASE_DIR, 'update-skills', 'groups.yaml');
  if (!existsSync(groupsPath)) return {};

  const raw = crlf(readFileSync(groupsPath, 'utf-8'));
  const lines = splitLF(raw);

  const groups = {};
  let currentGroup = null;
  let inSkills = false;

  for (const rawLine of lines) {
    const line = trimCR(rawLine);

    // Skip empty and comment lines
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;

    // Top-level "groups:" key
    if (/^\w[\w-]*:/.test(line) && line.indexOf('  ') === -1) {
      inSkills = false;
      continue;
    }

    // 2-space indent: group name
    if (/^ {2}[a-z][a-z0-9-]*:/.test(line) && line.indexOf('    ') === -1 && trimmed.length < 30) {
      const m = line.match(/^ {2}([a-z][a-z0-9-]*)/);
      if (m) {
        currentGroup = m[1];
        inSkills = false;
        if (!groups[currentGroup]) groups[currentGroup] = [];
        continue;
      }
    }

    // 4-space indent: "skills:" or "description:"
    if (/^\s{4}[a-z_]+:/.test(line)) {
      if (/skills:/.test(line)) {
        inSkills = true;
      } else {
        inSkills = false;
      }
      continue;
    }

    // 6-space indent: list item "- skill-name"
    if (inSkills && /^\s+-\s+\S+/.test(line)) {
      const skillName = trimmed.replace(/^- /, '').replace(/["']/g, '');
      if (currentGroup && !/\s/.test(skillName)) {
        groups[currentGroup].push(skillName);
      }
      continue;
    }

    // Non-indent, non-comment line ends the skills list
    if (trimmed && !trimmed.startsWith('  ') && !trimmed.startsWith('#')) {
      inSkills = false;
    }
  }

  return groups;
}

// ============================================================================
// ============================================================================

async function scanGroupSkills(groupName) {
  const groups = parseGroupsYaml();
  const skillNames = groups[groupName];

  if (!skillNames || skillNames.length === 0) {
    console.error(`ERROR: Group "${groupName}" not found in groups.yaml.`);
    console.error(`Available groups: ${Object.keys(groups).join(', ')}`);
    process.exit(1);
  }

  const all = await scanAllSkills();
  // groups.yaml entries are DIRECTORY names, not frontmatter names (a skill can be
  // named apple-experience-design while living in apple-experience/). Matching by
  // name silently dropped those entries from every group.
  return all.filter((s) => skillNames.includes(s.dir));
}

// ============================================================================
// ============================================================================

function showList() {
  const groups = parseGroupsYaml();

  if (Object.keys(groups).length === 0) {
    console.error('ERROR: No groups found in groups.yaml');
    process.exit(1);
  }

  console.log('\n=== Grupos de Skills ===\n');
  console.log(`| Group${' '.repeat(40)}| Count | Description`);
  console.log(`|${'='.repeat(47)}|-------|-------------|`);

  const sortedKeys = Object.keys(groups).sort();
  for (const name of sortedKeys) {
    const count = groups[name].length;
    const desc = '';
    console.log(`| ${name}${'.'.repeat(44 - name.length + desc.length)}|  ${count}  |`);
  }

  const total = Object.values(groups).reduce((s, g) => s + g.length, 0);
  const unique = new Set(Object.values(groups).flat()).size;
  console.log(`\n  Total: ${total} entries\n  Unique skills: ${unique}\n\n`);
}

function showListGroup(groupName) {
  const groups = parseGroupsYaml();
  const skills = groups[groupName];

  if (!skills || skills.length === 0) {
    console.error(`ERROR: Group "${groupName}" not found in groups.yaml.`);
    console.error(`Available groups: ${Object.keys(groups).join(', ')}`);
    process.exit(1);
  }

  console.log(`\n=== Grupos de Skills: ${groupName} ===\n`);
  console.log(`| Skill${' '.repeat(40)}| Count | Description`);
  console.log(`|${'='.repeat(47)}|-------|-------------|`);

  for (const name of skills.sort()) {
    console.log(`| ${name}${'.'.repeat(44 - name.length)}|  1  |`);
  }

  console.log(`\n  Total: ${skills.length} entries\n\n`);
}

// ============================================================================
// ============================================================================

function syncAgentsMd() {
  const syncScript = join(BASE_DIR, 'skill-sync', 'assets', 'sync.mjs');
  if (!existsSync(syncScript)) {
    console.error('  SKIP: skill-sync not found');
    return { ok: false };
  }

  try {
    assertInsideRepo(syncScript);
    execFileSync('node', [syncScript], { stdio: 'pipe' });
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err.message };
  }
}

// ============================================================================
// ============================================================================

function outputChecks(results) {
  console.log('───\n');

  for (const r of results) {
    const icons = { drift: '[!!]', aging: '[~]', fresh: '[??]' };
    const labels = { drift: 'Drift detected', aging: 'Aging', fresh: 'Fresh' };

    console.log(`${icons[r.status]} ${r.name} -- ${labels[r.status]} (score: ${r.score})`);

    if (r.reasons.length > 0) {
      for (const reason of r.reasons) {
        console.log(`  - ${reason}`);
      }
    } else {
      console.log(`  - ${r.libType}, sin version drift detectado`);
    }
  }

  console.log('───');

  const total = results.length;
  const driftN = results.filter((r) => r.status === 'drift').length;
  const agingN = results.filter((r) => r.status === 'aging').length;
  const freshN = results.filter((r) => r.status === 'fresh').length;

  console.log(`[!!] ${driftN} Drift | [~] ${agingN} Aging | [??] ${freshN} Fresh`);
  console.log(`Total: ${total}`);
  console.log('───\n');
}

// ============================================================================
// ============================================================================

function runAuto(skillName, deep) {
  const skillMd = join(BASE_DIR, skillName, 'SKILL.md');
  if (!existsSync(skillMd)) {
    console.error(`ERROR: Skill "${skillName}" not found.`);
    return;
  }

  const content = crlf(readFileSync(skillMd, 'utf-8'));
  const _fm = parseFrontmatter(content);
  const versions = extractVersions(content);
  const info = calculateDriftScore({ name: skillName, path: skillMd, content, versions });

  // Check if this skill has version drift
  const hasVersionDrift = info.versionDrift.drift;
  const _hasTemporalDrift = !info.temporal.fresh;
  const hasContentDrift = info.contentDriftCount > 0;

  if (!hasVersionDrift && info.temporal.fresh && info.contentDriftCount === 0) {
    console.log(`[ok] ${skillName} -- al dia (score: ${info.score})\n`);
    return;
  }

  console.log(`[!!] ${skillName} -- requiere actualizacion\n`);

  // CRITICAL RULE: --auto does NOT modify frontmatter versions for skills
  // with only content drift (no version drift). Report "al dia" for versions.
  if (!hasVersionDrift) {
    console.log('  Versiones: al dia (sin version drift detectado)');
    console.log(`  Temporal: ${info.temporal.fresh ? 'fresco' : 'envejeciendo'}`);
    console.log(
      '  Contenido: ' +
        (hasContentDrift ? `${info.contentDriftCount} secciones volatiles` : 'limpio'),
    );
    console.log('  Nota: sin version drift -> no se modifican versiones de frontmatter\n');
    return;
  }

  // Has version drift -- show details
  console.log(`  Drift de versiones (peso: ${info.versionDrift.weight}):\n`);
  for (const r of info.versionDrift.reasons) {
    console.log(`  - ${r}\n`);
  }

  console.log(`  Tipo: ${info.libType.type} (x${info.libType.multipler})\n`);

  // Output investigation plan
  const c7Count = deep ? 3 : 1;
  const wsCount = deep ? 4 : 2;

  console.log(`  Plan de investigacion para ${skillName}:\n`);
  console.log('    FASE A -- DIAGNOSTICO: completado\n');
  console.log('    FASE B -- INVESTIGACION DELTA:\n');
  console.log('      1. API HTTP Context7: GET /api/v2/libs/search (resolver libraryId)');
  console.log(
    '      2. API HTTP Context7: GET /api/v2/context x' +
      c7Count +
      ' (deltas, Bearer CONTEXT7_API_KEY)',
  );
  const wsQueries = [
    'site:github.com releases',
    'CHANGELOG.md',
    'deprecations',
    'breaking changes migration',
  ];
  console.log(`      3. WebSearch x${wsCount}:\n`);
  for (let i = 0; i < wsCount; i++) {
    console.log(`         -> "${wsQueries[i]}"\n`);
  }
  console.log('    FASE C -- MERGE:\n');
  console.log('      5. Merge incremental (preservar estructura)\n');
  console.log('      6. Sincronizar rules.yaml si existe\n');
  console.log('      7. Quality gate: < 800 lineas post-merge\n');
  console.log('      8. syncAgentsMd\n\n');
  console.log(`  Score: ${info.score}/100\n`);
}

// ============================================================================
// ============================================================================

async function main() {
  const args = process.argv.slice(2);
  let _checkOnly = false;
  let list = false;
  let autoTarget = null;
  let groupTarget = null;
  let deep = false;
  let filter = null;

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];

    if (arg === '--check-only') {
      _checkOnly = true;
      if (args[i + 1] && !args[i + 1].startsWith('-')) {
        filter = args[++i];
      }
    } else if (arg === '--list') {
      list = true;
    } else if (arg === '--group') {
      groupTarget = args[++i] || null;
    } else if (arg === '--auto') {
      autoTarget = args[++i] || null;
    } else if (arg === '--deep') {
      deep = true;
    } else if (arg === '--help' || arg === '-h') {
      console.log('update-skills -- detect version and content drift in .pi skills');
      console.log('');
      console.log('Usage:');
      console.log('  node update-skills.mjs --check-only [skill]    scan all or one skill');
      console.log('  node update-skills.mjs --check-only --deep     force deep investigation');
      console.log('  node update-skills.mjs --list                  show groups table');
      console.log('  node update-skills.mjs --list --group <name>   show group skills only');
      console.log('  node update-skills.mjs --group <name>          scan a group');
      console.log(
        '  node update-skills.mjs --auto <skill>          auto-update plan (requires skill name)',
      );
      console.log('  node update-skills.mjs --help                  this help');
      process.exit(0);
    }

    // Bare word at end = filter
    if (
      !arg.startsWith('-') &&
      i === args.length - 1 &&
      arg !== '--check-only' &&
      arg !== '--deep' &&
      !arg.includes('=')
    ) {
      if (filter === null) filter = arg;
    }
  }

  // dispatch
  if (list) {
    if (groupTarget) {
      showListGroup(groupTarget);
      return;
    }
    showList();
    return;
  }

  if (autoTarget) {
    syncAgentsMd();
    runAuto(autoTarget, deep);
    return;
  }

  if (autoTarget === null && args.includes('--auto')) {
    console.error('ERROR: --auto requires a skill name.');
    console.error('Usage: node update-skills.mjs --auto <skill-name>');
    process.exit(1);
  }

  if (groupTarget) {
    const results = await scanGroupSkills(groupTarget);
    outputChecks(results);
    return;
  }

  // Default: scan all (check-only mode)
  let results = await scanAllSkills();

  if (filter) {
    // Accept either identifier: the frontmatter name (shown in AGENTS.md) or the
    // directory (what groups.yaml and --group use).
    results = results.filter((r) => r.name === filter || r.dir === filter || r.scope === filter);
    if (results.length === 0) {
      console.error(`ERROR: No skill found matching "${filter}"`);
      console.error('Run with --list to see groups');
      process.exit(1);
    }
  }

  outputChecks(results);
}

main();
