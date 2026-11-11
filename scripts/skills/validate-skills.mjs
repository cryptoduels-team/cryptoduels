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
 * Glob semantics for `target` in rules.yaml:
 *   - Supports `**` (zero-or-more directory levels) and `*` (single segment).
 *   - Supports brace expansion: `foo.{ts,js}` expands to `foo.ts|foo.js`.
 *   - Supports pipe-separated alternatives: `a.ts|b.ts` — at least one must
 *     match (OR semantics), each checked independently.
 *   - Bare paths without wildcards are matched against `fs.existsSync`.
 *   - Directories are checked for having at least one file.
 *   - `**` matching is resolved via a file-cache bucketed by ancestor directories.
 *     Each file is stored under every ancestor path so `**` glob finds it.
 *   - `expectedAbsent: true` on a rule declares the target's absence as the
 *     intended state (a forbidden artifact that must not exist, e.g. a tracked
 *     `.env`). A dead target then reports nothing; a target that does match
 *     files fails with `target-unexpectedly-present`. Without the flag a dead
 *     target stays a warning, because it usually is a stale glob.
 *
 * Usage: node scripts/skills/validate-skills.mjs [--root <dir>]
 */

import { execFileSync } from 'node:child_process';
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
  'n/a',
  'note',
  'discovery',
]);

export const PIPELINE_SKILLS = new Set([
  'enforce-skills',
  'enterprise-review',
  'ship',
  'update-skills',
  'verify-skills',
  'skill-creator',
  'learn',
  'sprint-journal',
  'output-skill',
  'sync-project-docs',
  'write-adr',
  'evaluate-dependency',
]);

const SEVERITIES = new Set(['error', 'warn', 'info']);
const EXPECT_REQUIRED = new Set(['pattern', 'anti-pattern', 'config', 'version', 'llm-eval']);
const SKILL_NAME_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const MAX_NAME = 64;
const MAX_DESCRIPTION = 1024;

/* ---- Glob matching ------------------------------------------------------- */

/**
 * Does `filePath` (e.g. "apps/web/src/lib/foo.ts") match `segs` (glob
 * segments from `pattern.split("/")`)?
 *
 * Glob semantics:
 *   - `**` matches zero-or-more directory levels.
 *   - `*` matches any single path segment.
 *   - Suffix wildcards: `*.ts` matches any segment ending in `.ts`.
 *   - O( P * F ) worst case where P = pattern depth, F = file depth.
 */
function matchGlob(filePath, segs) {
  const parts = filePath.split('/');
  // Memoised: the `**` branch below backtracks over every split point, so a
  // deep path against a multi-`**` pattern is exponential and overflows the
  // stack — the failure that used to surface as
  // "target-check-skipped: Maximum call stack size exceeded".
  const memo = new Map();
  return walk(0, 0);
  function walk(pi, si) {
    const key = `${pi}:${si}`;
    const cached = memo.get(key);
    if (cached !== undefined) return cached;
    const result = step(pi, si);
    memo.set(key, result);
    return result;
  }
  function step(pi, si) {
    if (pi >= parts.length) {
      for (let k = si; k < segs.length; k++) if (segs[k] !== '**') return false;
      return true;
    }
    if (si >= segs.length) return pi >= parts.length;
    const g = segs[si];
    if (g === '**') {
      for (let j = pi; j <= parts.length; j++) if (walk(j, si + 1)) return true;
      return false;
    }
    if (!segmentMatches(parts[pi], g)) return false;
    return walk(pi + 1, si + 1);
  }

  /**
   * One path segment against one pattern segment: `*` stands for any run of
   * characters that does not cross a separator. The previous implementation
   * understood only `*suffix` (the `g[0] === '*'` fast path) and plain
   * literals, so `prefix*` and `name.middle.*` fell through to a literal
   * comparison and matched NOTHING — the rule reported a dead target forever.
   */
  function segmentMatches(part, pattern) {
    if (!pattern.includes('*')) return part === pattern;
    const body = pattern
      .split('*')
      .map((piece) => piece.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
      .join('[^/]*');
    return new RegExp(`^${body}$`).test(part);
  }
}

/* ---- Directory file cache ------------------------------------------------ */

/**
 * Walk the tree once.  Returns Map<dirRelPath, [fullRelFile, ...]>
 * so that glob targets can be resolved by scanning only the relevant
 * directory bucket.
 */
function buildDirFileCache(root) {
  const cache = new Map();
  const visitedReal = new Set(); // track visited real dirs to avoid symlink loops
  // No rules.yaml targets these (the only `node_modules` mention in the whole
  // rules layer is a config string, never a target). Walking them is pure cost,
  // and pnpm's nested layout is deep enough that a path built from it used to
  // overflow matchGlob's recursion — which the caller swallowed as a warning,
  // silently truncating the cache and masking every dead target behind it.
  const SKIP_DIRS = new Set(['node_modules', '.git']);
  // Store a file under every ancestor dir so ** globs find it.
  const cacheFile = (relPath) => {
    let d = path.posix.dirname(relPath) === '.' ? '' : path.posix.dirname(relPath);
    for (;;) {
      if (!cache.has(d)) cache.set(d, []);
      cache.get(d).push(relPath);
      if (d === '') break;
      const slash = d.lastIndexOf('/');
      d = slash === -1 ? '' : d.slice(0, slash);
    }
  };
  function walk(dir, relDir) {
    try {
      const entries = fs.readdirSync(dir, { withFileTypes: true });
      for (const e of entries) {
        if (e.isDirectory() && SKIP_DIRS.has(e.name)) continue;
        if (e.isSymbolicLink()) {
          // Dereference symlinks: walk dir symlinks (loop-tracked) and cache
          // file symlinks like regular files. A dangling symlink must not
          // abort the whole walk — skip it.
          try {
            const resolved = fs.realpathSync(path.join(dir, e.name));
            if (visitedReal.has(resolved)) continue; // avoid infinite loop
            const stat = fs.statSync(resolved);
            if (stat.isDirectory()) {
              visitedReal.add(resolved);
              walk(path.join(dir, e.name), relDir ? `${relDir}/${e.name}` : e.name);
            } else if (stat.isFile()) {
              cacheFile(relDir ? `${relDir}/${e.name}` : e.name);
            }
          } catch {
            continue; // dangling/broken symlink — skip, keep walking
          }
          continue;
        }
        const full = path.join(dir, e.name);
        if (e.isDirectory()) {
          walk(full, relDir ? `${relDir}/${e.name}` : e.name);
        } else {
          cacheFile(relDir ? `${relDir}/${e.name}` : e.name);
        }
      }
    } catch {
      /* permission-denied */
    }
  }
  walk(root, '');

  // A gitignored path cannot be committed, so it cannot violate a rule that
  // forbids committing it (`expectedAbsent: true`, e.g. `**/.env`), and it is
  // never part of the shipped artifact the other rules describe. Dropping them
  // here is what keeps a developer's local `contracts/.env` — a real file, with
  // real secrets, correctly ignored — from failing the gate that forbids
  // committing it.
  const ignored = gitIgnoredPaths(root, [...new Set([...cache.values()].flat())]);
  if (ignored.size > 0) {
    for (const [dir, files] of cache) {
      const kept = files.filter((file) => !ignored.has(file));
      if (kept.length === 0) cache.delete(dir);
      else cache.set(dir, kept);
    }
  }

  return cache;
}

/**
 * Repo-relative paths git ignores. Empty when git is absent, `root` is not a
 * repository, or nothing is ignored — in every one of those cases the walker's
 * original view is the right one, so the caller keeps it.
 */
function gitIgnoredPaths(root, relPaths) {
  if (relPaths.length === 0) return new Set();
  try {
    const out = execFileSync('git', ['-C', root, 'check-ignore', '--stdin', '-z'], {
      input: relPaths.join('\0'),
      encoding: 'utf8',
      // stderr is discarded: a temp fixture is not a repo, and that is not an error.
      stdio: ['pipe', 'pipe', 'ignore'],
      maxBuffer: 64 * 1024 * 1024,
    });
    return new Set(out.split('\0').filter(Boolean));
  } catch {
    return new Set();
  }
}

/* ---- Target existence check ---------------------------------------------- */

/** Module-level file cache — cleared between validateSkills runs. */
let _targetExistenceCache;

/** Current repo root — set by validateSkills, read by checkOne for bare paths. */
let _repoRoot = '';

function validateTargetExistence(_repoRoot, { target }) {
  // _repoRoot is unused here (the cache is prebuilt from the repo root);
  // kept positional for call-site compatibility.
  if (!_targetExistenceCache)
    throw new Error('call validateSkills() before validateTargetExistence');
  const cache = _targetExistenceCache;

  // Split on `|` — pipe-separated alternatives (at least one must match).
  const alternatives = target.split('|');

  for (const alt of alternatives) {
    const result = checkOne(alt, cache);
    if (result === null) return null; // found a hit
  }

  return `target "${target}" — no alternative matches any file under the repo root`;
}

function checkOne(target, cache) {
  if (!target.includes('*')) {
    const abs = path.join(_repoRoot, target);
    if (!fs.existsSync(abs))
      return `target "${target}" — no such file or directory under the repo root`;
    const st = fs.statSync(abs);
    if (st.isDirectory()) {
      try {
        const entries = fs.readdirSync(abs, { withFileTypes: true });
        if (!entries.some((e) => e.isFile()))
          return `target "${target}" — empty directory (no files)`;
      } catch {
        /* unreadable */
      }
    }
    return null; // OK
  }

  // Expand brace patterns like `sitemap.{ts,js}` → `["sitemap.ts", "sitemap.js"]`.
  // We do this per-segment and cartesian-product all expansions.
  const segs = target.split('/');
  const expanded = expandBraces(segs);

  for (const expandedSegs of expanded) {
    const candidates = gatherCandidates(expandedSegs, cache);
    for (const f of candidates) {
      if (matchGlob(f, expandedSegs)) return null;
    }
  }
  return `target "${target}" — glob matches zero files under the repo root`;
}

/**
 * True when a target's literal leading directory exists. A missing one is a
 * typo (`deploy/**` in a repo whose scripts live in `contracts/deploy/`), which
 * must fail the build. A glob whose directory exists but matches no file
 * describes something the repo does not have YET — the verify-skills contract
 * calls that NOT_IMPL, so it warns instead of blocking.
 */
function targetAnchorExists(target, root) {
  for (const alt of String(target).split('|')) {
    const leading = [];
    for (const seg of alt.trim().split('/')) {
      if (seg.includes('*')) break;
      leading.push(seg);
    }
    try {
      if (fs.statSync(path.join(root, leading.join('/') || '.')).isDirectory()) return true;
    } catch {
      /* missing anchor — try the next alternative */
    }
  }
  return false;
}

/**
 * Expand `{a,b}` inside each segment to all combinations. The braces may be
 * part of a larger segment (`*.{ts,tsx}`), which is the form most rules use;
 * a whole-segment brace is just the degenerate case. The previous version only
 * understood the degenerate case, so every `*.{ts,tsx}` target matched nothing.
 */
function expandBraces(segs) {
  const expandSegment = (seg) => {
    const open = seg.indexOf('{');
    const close = open === -1 ? -1 : seg.indexOf('}', open);
    if (open === -1 || close === -1) return [seg];
    const head = seg.slice(0, open);
    const tail = seg.slice(close + 1);
    return seg
      .slice(open + 1, close)
      .split(',')
      .flatMap((part) => expandSegment(`${head}${part}${tail}`));
  };
  let results = [[]];
  for (const seg of segs) {
    const variants = expandSegment(seg);
    const next = [];
    for (const r of results) for (const v of variants) next.push([...r, v]);
    results = next;
  }
  return results;
}

function gatherCandidates(segs, cache) {
  const candidates = [];
  let firstWildcard = segs.length;
  for (let i = 0; i < segs.length; i++) {
    if (segs[i] === '**' || segs[i][0] === '*') {
      firstWildcard = i;
      break;
    }
  }
  for (let i = 0; i < firstWildcard; i++) {
    const dirKey = segs.slice(0, i).join('/');
    const list = cache.get(dirKey);
    if (list) candidates.push(...list);
  }
  if (firstWildcard === 0) {
    const rootList = cache.get('');
    if (rootList) candidates.push(...rootList);
  }
  return candidates;
}

/* ---- Core validators ----------------------------------------------------- */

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

/* ---- Main ---------------------------------------------------------------- */

export function validateSkills({ root = process.cwd() } = {}) {
  const failures = [];
  const warnings = [];
  const skillsDir = path.join(root, '.pi', 'skills');
  const groupsFile = path.join(skillsDir, 'update-skills', 'groups.yaml');
  const dirs = listDirs(skillsDir);
  const skills = dirs.filter((d) => fs.existsSync(path.join(skillsDir, d, 'SKILL.md')));

  // A directory carrying rules.yaml but no SKILL.md is broken.
  for (const dir of dirs) {
    if (skills.includes(dir)) continue;
    if (fs.existsSync(path.join(skillsDir, dir, 'references', 'rules.yaml')))
      failures.push({
        check: 'skill-has-manifest',
        location: `.pi/skills/${dir}`,
        message: 'has references/rules.yaml but no SKILL.md',
      });
  }

  // --- SKILL.md frontmatter ------------------------------------------------
  /** Skills that declare `rules: none` in frontmatter (no claims about this code). */
  const noRulesByDesign = new Set();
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
    // `rules: none` is the skill's own declaration that it makes no claim about
    // this codebase, so there is nothing for rules.yaml to verify. Without it,
    // the only honest way to silence the coverage summary would be inventing
    // rules that cannot fail.
    if (fm.rules === 'none') {
      noRulesByDesign.add(dir);
      if (fs.existsSync(path.join(skillsDir, dir, 'references', 'rules.yaml')))
        failures.push({
          check: 'rules-none-with-rules',
          location: rel,
          message: 'declares `rules: none` but ships references/rules.yaml',
        });
    }
  }

  // --- Pre-build file cache for glob matching ------------------------------
  _repoRoot = root;
  _targetExistenceCache = buildDirFileCache(root);

  // --- references/rules.yaml -----------------------------------------------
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

      if (!RULE_TYPES.has(rule.type))
        failures.push({
          check: 'rule-type',
          location: rel,
          message: `${id}: unknown type "${rule.type}"`,
        });
      if (!SEVERITIES.has(rule.severity))
        failures.push({
          check: 'rule-severity',
          location: rel,
          message: `${id}: severity "${rule.severity}" is not one of ${[...SEVERITIES].join(', ')}`,
        });
      if (EXPECT_REQUIRED.has(rule.type) && rule.expect === undefined)
        failures.push({
          check: 'rule-expect',
          location: rel,
          message: `${id}: type ${rule.type} requires expect`,
        });

      if (rule.expectedAbsent !== undefined && typeof rule.expectedAbsent !== 'boolean')
        failures.push({
          check: 'rule-expected-absent',
          location: rel,
          message: `${id}: expectedAbsent must be a boolean`,
        });

      // Target existence check. An anti-pattern whose target matches nothing is
      // already SATISFIED — there is no file in which the forbidden pattern
      // could appear — so it warns instead of failing the build. It still
      // warns, because a dead target usually means the glob is a typo.
      if (typeof rule.target === 'string' && rule.target)
        try {
          const err = validateTargetExistence(root, { rel, target: rule.target });
          if (err && rule.expectedAbsent === true) {
            // Absent by design: the rule declares this artifact must not exist.
          } else if (!err && rule.expectedAbsent === true)
            failures.push({
              check: 'target-unexpectedly-present',
              location: rel,
              message: `${id}: target "${rule.target}" matches files but the rule declares expectedAbsent: true`,
            });
          else if (err) {
            const message = `${id}: ${err}`;
            if (rule.type === 'anti-pattern')
              warnings.push(`target-dead-but-satisfied: ${message}`);
            else if (targetAnchorExists(rule.target, root))
              warnings.push(`target-empty-not-implemented: ${message}`);
            else failures.push({ check: 'target-exists', location: rel, message });
          }
        } catch (ioErr) {
          // Emit a warning instead of silently skipping — silent skips hide real problems
          warnings.push(
            `target-check-skipped: ${id} — I/O error: ${String(ioErr.message).split('\n')[0]}`,
          );
        }
    }
  }

  // --- Pipeline skills must not carry rules.yaml ---------------------------
  for (const dir of [...PIPELINE_SKILLS]) {
    if (fs.existsSync(path.join(skillsDir, dir, 'references', 'rules.yaml')))
      failures.push({
        check: 'pipeline-rules-yaml',
        location: `.pi/skills/${dir}/references/rules.yaml`,
        message: 'pipeline/procedure skills must not carry a rules.yaml',
      });
  }

  // --- Skills without rules.yaml -------------------------------------------
  const knowledge = skills.filter((d) => !PIPELINE_SKILLS.has(d) && !noRulesByDesign.has(d));
  const withoutRules = knowledge.filter(
    (d) => !fs.existsSync(path.join(skillsDir, d, 'references', 'rules.yaml')),
  );
  if (withoutRules.length)
    warnings.push(
      `coverage: ${withoutRules.length}/${knowledge.length} knowledge skills have no rules.yaml`,
    );

  // --- groups.yaml ---------------------------------------------------------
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
          message: 'group with no skills',
        });
        continue;
      }
      const groupSeen = new Set();
      for (const entry of entries) {
        if (groupSeen.has(entry))
          failures.push({
            check: 'duplicate-skill-in-group',
            location: `.pi/skills/update-skills/groups.yaml#${group}`,
            message: `"${entry}" is listed twice in the "${group}" group`,
          });
        else groupSeen.add(entry);
        listed.add(entry);
        if (PIPELINE_SKILLS.has(entry))
          failures.push({
            check: 'group-pipeline-skill',
            location: `.pi/skills/update-skills/groups.yaml#${group}`,
            message: `"${entry}" is a pipeline/procedure skill`,
          });
        if (!skills.includes(entry))
          failures.push({
            check: 'group-phantom',
            location: `.pi/skills/update-skills/groups.yaml#${group}`,
            message: `"${entry}" does not match any .pi/skills/ directory`,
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

    // Skills in multiple groups
    const groupCount = new Map();
    for (const [group, value] of Object.entries(groups)) {
      const entries = Array.isArray(value?.skills) ? value.skills : [];
      for (const entry of entries) {
        if (groupCount.has(entry)) groupCount.get(entry).push(group);
        else groupCount.set(entry, [group]);
      }
    }
    for (const [skill, gs] of groupCount) {
      if (gs.length > 1)
        failures.push({
          check: 'skill-in-multiple-groups',
          location: '.pi/skills/update-skills/groups.yaml',
          message: `"${skill}" is in ${gs.length} groups: ${gs.join(', ')}`,
        });
    }

    // Anti-drift: header list vs machine-readable set
    const groupsRaw = readIfExists(groupsFile) ?? '';
    const header = groupsRaw.match(/PIPELINE\/PROCEDIMIENTO\s*\(([^)]*)\)/);
    if (!header) {
      warnings.push(
        'drift: groups.yaml header no longer documents the pipeline/procedure exclusion rule',
      );
    } else {
      const named = header[1]
        .replace(/\s*#\s*/g, ' ')
        .split(/,|\sy\sla\s/)
        .map((s) => s.trim())
        .filter((s) => /^[a-z0-9-]+$/.test(s));
      const missingInHeader = [...PIPELINE_SKILLS].filter((n) => !named.includes(n));
      const missingInCode = named.filter((n) => !PIPELINE_SKILLS.has(n));
      if (missingInHeader.length || missingInCode.length)
        failures.push({
          check: 'pipeline-list-drift',
          location: '.pi/skills/update-skills/groups.yaml',
          message: `header and code disagree — only in code: [${missingInHeader.join(', ')}] | only in header: [${missingInCode.join(', ')}]`,
        });
    }
  }

  return {
    failures,
    warnings,
    stats: {
      skills: skills.length,
      rulesFiles,
      rules: ruleCount,
      // Typos only: a well-formed target whose leading directory EXISTS but
      // matches no file is a not-yet-implemented rule (counted separately),
      // never a failure.
      deadTargets: failures.filter((f) => f.check === 'target-exists').length,
      emptyTargets: warnings.filter(
        (w) =>
          w.startsWith('target-dead-but-satisfied') || w.startsWith('target-empty-not-implemented'),
      ).length,
    },
  };
}

function main() {
  const args = process.argv.slice(2);
  const rootArg = args.indexOf('--root');
  const root = rootArg === -1 ? process.cwd() : args[rootArg + 1];
  const { failures, warnings, stats } = validateSkills({ root });

  console.log(
    `skills: ${stats.skills} | rules.yaml files: ${stats.rulesFiles} | rules: ${stats.rules} | dead targets (typos): ${stats.deadTargets} | empty targets (not implemented): ${stats.emptyTargets}`,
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
