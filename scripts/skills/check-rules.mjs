#!/usr/bin/env node

/**
 * check-rules — mechanical evaluation of the grep-backed rules in
 * `.pi/skills/<skill>/references/rules.yaml` against the commit's tracked tree.
 *
 * WHY THIS EXISTS
 * `validate-skills.mjs` validates the *schema* of a rule (allowed types,
 * severities, target existence) but never evaluates `expect` against `target`.
 * A retargeted rule that still matches nothing therefore ships silently: CI
 * stays green and the next verify-skills run keeps reporting the same stale
 * DRIFT/NOT_IMPL the retarget claimed to fix. PR #1399 shipped two such
 * retargets; this gate is the mechanical check that catches them.
 *
 * WHY IT DOES NOT REUSE THE VALIDATOR'S GLOB ENGINE
 * That engine cannot resolve a large class of real targets (`*.{ts,tsx}` never
 * braces-expands, `**` backtracking can overflow the stack on deep trees, and
 * an aborted walk silently truncates its file cache), so anything built on it
 * reports "unresolved" for rules that are perfectly fine. This tool resolves
 * targets from `git ls-files` with an iterative matcher of its own.
 *
 * SCOPE
 * Only the types whose documented semantics are "grep `expect` as a regex over
 * the files matched by `target`" — `pattern` and bare-value `config`. Key/value
 * `config` (`expect: "key: value"`), `version`, `convention`, `llm-eval`,
 * `note` and `anti-pattern` are out of scope (their pass state is not "the
 * pattern is present").
 *
 * PRE-IMPLEMENTATION: a claim about an artifact the repo does not have yet must
 * NOT be typed `pattern`/`config` — the grep can never match, so it reports
 * STALE forever and buries the real drift (the 2026-11-30 skills review
 * cleared ~90 such rules in one pass). `llm-eval` still requires `expect`
 * (any regex; it is not grepped) and its `target` must exist — point it at
 * the surrounding implemented tree, not at the missing artifact, with
 * `note: "pre-impl"`. Retype it to `pattern` with the real target on the
 * day the artifact lands.
 *
 * REGEX SEMANTICS
 * verify-skills is line-oriented grep, so the regex runs with the `m` flag:
 * `^`/`$` anchor per line and `.` never crosses a newline.
 *
 * GATE MODE
 * `--baseline-from-ref <ref>` mirrors `jscpd --baseline-from-ref origin/main
 * --fail-on-new-clones`: only rules whose `type`, `target` or `expect` CHANGED
 * against `<ref>` are gated — a rule you retargeted must actually match.
 * Pre-existing NO-MATCH rules stay visible without failing the run. An
 * unresolvable baseline skips the gate loudly (`--require-baseline` makes that
 * an error) — never silently.
 *
 * Exit codes: 0 ok, 1 stale changed rule(s), 2 usage or configuration error.
 */

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import YAML from 'yaml';

/** Rule types whose pass state is "expect matches target". */
const GREP_TYPES = new Set(['pattern', 'config']);

/** `{a,b}` expansion anywhere in the pattern, so `*.{ts,tsx}` works. */
export function expandBraces(pattern) {
  const open = pattern.indexOf('{');
  const close = open === -1 ? -1 : pattern.indexOf('}', open);
  if (open === -1 || close === -1) return [pattern];
  const head = pattern.slice(0, open);
  const tail = pattern.slice(close + 1);
  return pattern
    .slice(open + 1, close)
    .split(',')
    .flatMap((part) => expandBraces(`${head}${part}${tail}`));
}

function segmentMatches(segment, pattern) {
  const re = new RegExp(`^${pattern.split('*').map(escapeRegex).join('[^/]*')}$`);
  return re.test(segment);
}

function escapeRegex(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Iterative glob match: `**` crosses directories, `*` stops at a separator.
 * A pattern without a separator is an exact path (`package.json` means the
 * root manifest, while `**\/package.json` means any depth).
 */
export function globMatches(filePath, pattern) {
  const cleaned = pattern.replace(/\/+$/, '');
  if (!cleaned.includes('/')) return filePath === cleaned;
  const parts = filePath.split('/');
  const segs = cleaned.split('/');
  let i = 0;
  let j = 0;
  let starJ = -1;
  let starI = -1;
  while (i < parts.length) {
    if (j < segs.length && segs[j] !== '**' && segmentMatches(parts[i], segs[j])) {
      i += 1;
      j += 1;
      continue;
    }
    if (j < segs.length && segs[j] === '**') {
      starJ = j;
      starI = i;
      j += 1;
      continue;
    }
    if (starJ !== -1) {
      starI += 1;
      i = starI;
      j = starJ + 1;
      continue;
    }
    return false;
  }
  while (j < segs.length && segs[j] === '**') j += 1;
  return j === segs.length;
}

/** Files covered by a `target`: `|` separates alternatives, braces expand. */
export function collectTargetFiles(target, trackedFiles) {
  const out = new Set();
  for (const rawAlt of String(target ?? '').split('|')) {
    const alt = rawAlt.trim();
    if (!alt) continue;
    for (const pattern of expandBraces(alt)) {
      for (const file of trackedFiles) if (globMatches(file, pattern)) out.add(file);
    }
  }
  return [...out];
}

/** Every `references/rules.yaml`, repo-relative and POSIX-separated. */
export function listRulesFiles(root = process.cwd()) {
  const skillsDir = path.join(root, '.pi', 'skills');
  if (!fs.existsSync(skillsDir)) return [];
  const files = [];
  for (const entry of fs.readdirSync(skillsDir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const rel = path.posix.join('.pi', 'skills', entry.name, 'references', 'rules.yaml');
    if (fs.existsSync(path.join(root, rel))) files.push(rel);
  }
  return files.sort();
}

/** Tracked files of the current tree, POSIX-separated. */
export function listTrackedFiles(root = process.cwd()) {
  const raw = execFileSync('git', ['ls-files', '-z'], { cwd: root, encoding: 'utf8' });
  return raw.split('\0').filter(Boolean);
}

/**
 * A rule is grep-evaluable when its pass state is the presence of a regex.
 * Key/value `config` uses key extraction + value comparison, which this gate
 * does not model — skip it rather than mis-report it.
 */
export function ruleIsGrepEvaluable(rule) {
  if (!rule || typeof rule !== 'object') return false;
  if (!GREP_TYPES.has(rule.type)) return false;
  if (typeof rule.expect !== 'string' || rule.expect.length === 0) return false;
  if (rule.type === 'config' && rule.expect.includes(': ')) return false;
  return true;
}

/** Evaluate one rule's `expect` over its target files. */
export function evaluateRule(rule, files, root = process.cwd()) {
  let regex;
  try {
    regex = new RegExp(rule.expect, 'm');
  } catch (error) {
    return { status: 'invalid', detail: String(error.message) };
  }
  for (const file of files) {
    let raw;
    try {
      raw = fs.readFileSync(path.join(root, file), 'utf8');
    } catch {
      continue; // unreadable (binary or deleted) — never a match
    }
    if (regex.test(raw)) return { status: 'match', file };
  }
  return { status: 'no-match', files: files.length };
}

// Phrases that declare, inside a rule's own description, that the behavior it
// describes is NOT implemented. If the rule still matches its target, the
// note lies: the rule is green, the text says it is red (found 2026-12-01 in
// game-result-verification/safe-blocktag — green rule, "Drift conocido" note).
const DRIFT_NOTE_PATTERN =
  /drift conocido|a[uú]n no implementad[a-z]|todav[ií]a no implementad[a-z]|no (?:est[áa]|esta) implementad[a-z]|not yet implemented|pendiente de implementar|sin implementar/i;

/**
 * A satisfied rule whose description still declares drift is a lying note:
 * report it so the note gets corrected. Only exact phrases count — generic
 * words like "deprecatado" or "N/A" stay out of the net. Type-blind here by
 * design: the caller only reaches this for grep-evaluable rules (n/a and
 * llm-eval skip before), and the type-specific exclusion is pinned by test
 * (judge finding F6, 2026-12-01).
 * @returns {boolean}
 */
export function hasStaleDriftNote(rule) {
  return (
    typeof rule?.description === 'string' &&
    DRIFT_NOTE_PATTERN.test(rule.description) &&
    typeof rule?.expect === 'string'
  );
}

/** Rule ids whose (type, target, expect) triple differs from the baseline. */
export function changedRuleIds(baselineRules, currentRules) {
  const index = new Map();
  for (const rule of baselineRules) if (rule?.id) index.set(rule.id, rule);
  const changed = new Set();
  for (const rule of currentRules) {
    if (!rule?.id) continue;
    const before = index.get(rule.id);
    if (
      !before ||
      before.type !== rule.type ||
      before.target !== rule.target ||
      before.expect !== rule.expect
    ) {
      changed.add(rule.id);
    }
  }
  return changed;
}

function readRulesAtRef(ref, relPath, root) {
  try {
    const raw = execFileSync('git', ['show', `${ref}:${relPath}`], {
      cwd: root,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    return YAML.parse(raw)?.rules ?? [];
  } catch {
    return []; // absent at this ref → every rule in it counts as changed
  }
}

function baselineResolves(ref, root) {
  try {
    execFileSync('git', ['rev-parse', '--verify', '--quiet', `${ref}^{commit}`], {
      cwd: root,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    return true;
  } catch {
    return false;
  }
}

export function checkRules({ root = process.cwd(), baselineRef, requireBaseline = false } = {}) {
  const tracked = listTrackedFiles(root);
  const stale = [];
  const changedStale = [];
  const unresolved = [];
  const changedUnresolved = [];
  let evaluated = 0;
  let skipped = 0;
  let changedCount = 0;
  let baselineUsable = true;

  if (baselineRef) {
    baselineUsable = baselineResolves(baselineRef, root);
    if (!baselineUsable && requireBaseline) {
      throw new Error(`baseline ref "${baselineRef}" is not resolvable (shallow clone?)`);
    }
  }

  for (const relPath of listRulesFiles(root)) {
    const rules = YAML.parse(fs.readFileSync(path.join(root, relPath), 'utf8'))?.rules ?? [];
    const baselineRules =
      baselineRef && baselineUsable ? readRulesAtRef(baselineRef, relPath, root) : [];
    const changed =
      baselineRef && baselineUsable ? changedRuleIds(baselineRules, rules) : undefined;

    for (const rule of rules) {
      if (!ruleIsGrepEvaluable(rule)) {
        skipped += 1;
        continue;
      }
      evaluated += 1;
      const files = collectTargetFiles(rule.target, tracked);
      // Zero files means the target does not exist in this tree at all. That is
      // a dead target (validate-skills.mjs reports those), not a stale retarget.
      const result =
        files.length === 0
          ? { status: 'unresolved', detail: 'target matches no tracked file' }
          : evaluateRule(rule, files, root);
      const entry = {
        id: rule.id,
        file: relPath,
        severity: rule.severity,
        target: rule.target,
        expect: rule.expect,
        ...result,
      };
      // A matching rule with a "drift conocido" note is a lying note: the
      // gate is green, the text claims red. It fails exactly like a stale
      // rule — including the changed-vs-baseline path, which is the only one
      // the CI gate exits on (judge finding B1/F1, 2026-12-01).
      const isDriftNote = result.status === 'match' && hasStaleDriftNote(rule);
      if (result.status === 'unresolved') {
        unresolved.push(entry);
        if (changed?.has(rule.id)) changedUnresolved.push(entry);
      } else if (result.status !== 'match' || isDriftNote) {
        const gateEntry = isDriftNote ? { ...entry, status: 'stale-drift-note' } : entry;
        stale.push(gateEntry);
        if (changed?.has(rule.id)) changedStale.push(gateEntry);
      } else if (changed?.has(rule.id)) {
        changedCount += 1;
      }
    }
  }

  return {
    evaluated,
    skipped,
    stale,
    unresolved,
    changedCount,
    changedStale,
    changedUnresolved,
    baselineRef,
    baselineUsable,
  };
}

function main() {
  const args = process.argv.slice(2);
  const refIdx = args.indexOf('--baseline-from-ref');
  const baselineRef = refIdx === -1 ? undefined : args[refIdx + 1];
  if (refIdx !== -1 && !baselineRef) {
    console.error('usage: check-rules.mjs [--baseline-from-ref <ref>] [--require-baseline]');
    process.exit(2);
  }

  let result;
  try {
    result = checkRules({ baselineRef, requireBaseline: args.includes('--require-baseline') });
  } catch (error) {
    console.error(`FAIL  check-rules :: ${error.message}`);
    process.exit(2);
  }

  const fmt = (r) =>
    `  ${r.file} :: ${r.id} :: expect="${r.expect}" :: target="${r.target}" :: ${r.status}`;

  if (result.baselineRef) {
    if (!result.baselineUsable) {
      console.log(
        `WARN  baseline "${result.baselineRef}" is not resolvable — diff-scoped gate SKIPPED (never silent: see --require-baseline).`,
      );
    } else {
      console.log(
        `rules-eval (baseline ${result.baselineRef}): evaluated ${result.evaluated} | changed ${result.changedCount} | stale-changed ${result.changedStale.length} | stale-total ${result.stale.length} | unresolved ${result.unresolved.length}`,
      );
      for (const rule of result.changedStale) console.log(`STALE ${fmt(rule)}`);
      for (const rule of result.changedUnresolved)
        console.log(`UNRESOLVED ${fmt(rule)} :: dead target — not gated`);
      if (result.changedStale.length > 0) {
        console.error(
          `\n${result.changedStale.length} changed rule(s) still do not match their target — the retarget does not fix the rule.`,
        );
        process.exit(1);
      }
    }
  } else {
    console.log(
      `rules-eval (report only): evaluated ${result.evaluated} | stale ${result.stale.length} | unresolved ${result.unresolved.length} | skipped (non-grep types) ${result.skipped}`,
    );
    for (const rule of result.stale) console.log(`STALE ${fmt(rule)}`);
  }
  if (result.stale.some((r) => r.status === 'stale-drift-note')) {
    console.error(
      '\nstale-drift-note: the rule matches its target but its description declares drift — correct the note (the behavior it claims missing is implemented).',
    );
    process.exit(1);
  }
  console.log('\nOK — every retargeted rule matches its target.');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
