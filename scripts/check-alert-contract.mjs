#!/usr/bin/env node
/**
 * Alert contract gate.
 *
 * An alert that queries an event name nobody emits is worse than no alert: it
 * stays green forever and nobody notices, because a monitor that never fires
 * looks exactly like a system that never fails. Renaming a log action in the
 * worker is a one-line change that a human would never connect to the alerts
 * page, so the connection is checked here instead of remembered.
 *
 * Rules:
 *   R1  every `action == '<x>'` / `action in (...)` token in a query is emitted
 *       by the worker source as `action: '<x>'`
 *   R2  every monitor has the fields a threshold monitor needs to be applied
 *   R3  monitor names are unique and kebab-case; severity is critical|warning
 *   R4  every runbook anchor exists in the referenced file
 *   R5  the dataset default is used; a monitor may override it explicitly
 *   R6  requiresDeployedField is a DEPLOY-ORDERING gate for fields the worker
 *       has not shipped yet (Axiom rejects a query on a never-ingested field —
 *       operator-balance-low/duelsServable): sync-axiom-monitors skips the
 *       monitor until the build lands. It is NOT a general annotation: the
 *       tautology attributes.action is always rejected here, because R1 above
 *       already guarantees that field for every action a query names.
 *
 * Exit 1 with the offending monitor named. Pure: reads two paths, writes stdout.
 */

import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { isMain } from './lib/is-main.mjs';

// Axiom stores an OTLP attribute as `attributes.action`, which APL addresses as
// ['attributes.action']. The optional quote/bracket tail matches both that form
// and the bare `action` a fixture or a different exporter may use.
const ACTIONS_IN_QUERY = [/action['\]]*\s*==\s*'([^']+)'/g, /action['\]]*\s+in\s*\(([^)]*)\)/g];
const REQUIRED_FIELDS = [
  'name',
  'severity',
  'why',
  'type',
  'apl',
  'frequencyMinutes',
  'rangeMinutes',
  'threshold',
  'comparison',
  'runbook',
];
const SEVERITIES = new Set(['critical', 'warning']);
const COMPARISONS = new Set(['above', 'above or equal', 'below', 'below or equal']);

/** Every action the worker can emit, in either call style. */
export function collectEmittedActions(sourceFiles, opts = {}) {
  const { root, execGit } = opts;
  const emitted = new Set();
  // `logger.info('action:name', details)` — the documented signature: the first
  // argument IS the action and lands in the `action` field.
  const positional = /logger\.(?:info|warn|error|debug)\(\s*'([^']+)'/g;
  // `action: 'name'` inside a details object or a helper that builds one.
  const field = /action:\s*'([^']+)'/g;
  for (const { text } of sourceFiles) {
    for (const pattern of [positional, field]) {
      pattern.lastIndex = 0;
      for (const match of text.matchAll(pattern)) emitted.add(match[1]);
    }
  }
  // Constant-held actions: `logger.warn(ACTION_CONST, …)` where the module
  // exports `ACTION_CONST = 'name:string'`. The gate walks the same corpus and
  // resolves each `logger.<level>(X)` whose first arg is an identifier bound
  // in the tree to a single string literal — the Axiom monitor queries the
  // VALUE, not the identifier, so an unresolved constant would make a real
  // alert look like a dead one.
  const constNames = new Map();
  const constDef = /(?:const|let|var)\s+([A-Z][A-Z0-9_]+)\s*=\s*'([^']+)'/g;
  for (const { text } of sourceFiles) {
    for (const m of text.matchAll(constDef)) constNames.set(m[1], m[2]);
  }
  // Constants may also be DEFINED in a module the direct grep misses (a pure
  // helper that never logs, e.g. break-glass-gate.ts): the emit site imports
  // the constant, so resolving it needs the defining file in the corpus. The
  // pure function stays pure: the widening happens here, best-effort — if the
  // git grep fails (no git, exotic checkout), the vocabulary degrades to what
  // the logging corpus could resolve, and unresolved constants fail the gate
  // loudly in validateAlerts instead of failing silently here.
  if (typeof root === 'string' && typeof execGit === 'function') {
    try {
      const extra = execGit(['grep', '-lE', 'balance:', '--', 'apps/worker/src']);
      for (const f of extra) {
        if (f.endsWith('.ts') && !f.includes('.test.')) {
          sourceFiles.push({ text: readFileSync(join(root, f), 'utf8') });
        }
      }
    } catch {
      // degraded corpus — see comment above
    }
  }
  for (const { text } of sourceFiles) {
    for (const m of text.matchAll(constDef)) constNames.set(m[1], m[2]);
  }
  const usedAsArg = /logger\.(?:info|warn|error|debug)\(\s*([A-Z][A-Z0-9_]+)\b/g;
  for (const { text } of sourceFiles) {
    for (const m of text.matchAll(usedAsArg)) {
      const value = constNames.get(m[1]);
      if (value !== undefined) emitted.add(value);
    }
  }
  return emitted;
}

/**
 * GitHub's heading slug: lowercase, drop punctuation except hyphens and spaces,
 * spaces to hyphens. Needed because a heading like `## 3. Saldo: en duelos`
 * becomes `#3-saldo-en-duelos` — a literal comparison would never match.
 */
export function slugifyHeading(text) {
  return text
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s-]/gu, '')
    .replace(/\s+/g, '-');
}

/** Action tokens a single APL query depends on. */
export function actionsInQuery(apl) {
  const found = new Set();
  for (const pattern of ACTIONS_IN_QUERY) {
    pattern.lastIndex = 0;
    for (const match of apl.matchAll(pattern)) {
      if (pattern.source.includes('in')) {
        for (const raw of match[1].split(',')) {
          const token = raw.trim().replace(/^'|'$/g, '');
          if (token) found.add(token);
        }
      } else {
        found.add(match[1]);
      }
    }
  }
  return found;
}

/**
 * Validate the spec. Returns a list of human-readable violations, each naming
 * the monitor, so the failure says what to fix rather than that something broke.
 */
export function validateAlerts(spec, emittedActions, runbookExists = () => true) {
  const problems = [];
  const seen = new Set();

  if (!Array.isArray(spec?.monitors) || spec.monitors.length === 0) {
    return ['spec has no monitors'];
  }

  for (const monitor of spec.monitors) {
    const name = monitor?.name ?? '<unnamed>';
    if (seen.has(name)) problems.push(`${name}: duplicate monitor name`);
    seen.add(name);
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(name)) problems.push(`${name}: name must be kebab-case`);

    for (const field of REQUIRED_FIELDS) {
      const value = monitor?.[field];
      if (value === undefined || value === null || value === '') {
        problems.push(`${name}: missing field "${field}"`);
      }
    }

    if (monitor?.severity && !SEVERITIES.has(monitor.severity)) {
      problems.push(`${name}: severity "${monitor.severity}" is not critical|warning`);
    }
    if (monitor?.comparison && !COMPARISONS.has(monitor.comparison)) {
      problems.push(`${name}: comparison "${monitor.comparison}" is not a known operator`);
    }
    if (typeof monitor?.apl === 'string' && !monitor.apl.includes('[')) {
      problems.push(`${name}: query does not name a dataset`);
    }

    if (typeof monitor?.apl === 'string') {
      const actions = actionsInQuery(monitor.apl);
      if (actions.size === 0) {
        problems.push(`${name}: query filters on no action, so it alerts on everything`);
      }
      for (const action of actions) {
        if (!emittedActions.has(action)) {
          problems.push(
            `${name}: queries action "${action}", which the worker never emits — the monitor would stay green forever`,
          );
        }
      }
    }

    // R6: requiresDeployedField documenting attributes.action is a tautology —
    // R1 above guarantees every queried action reaches attributes.action.
    const rdf = monitor?.requiresDeployedField;
    if (Array.isArray(rdf) && rdf.includes('attributes.action')) {
      problems.push(
        `${name}: requiresDeployedField ["attributes.action"] is a tautology — that field exists for every emitted action (R1); drop the annotation`,
      );
    }

    const runbook = monitor?.runbook;
    if (typeof runbook === 'string') {
      const [file, anchor] = runbook.split('#');
      if (!runbookExists(file)) {
        problems.push(`${name}: runbook ${file} does not exist`);
      } else if (anchor && typeof runbookExists.read === 'function') {
        // Without the file text the anchor cannot be verified; inventing a failure
        // here would be a false positive, so the existence check stands alone.
        const text = runbookExists.read(file) ?? '';
        const headings = [...text.matchAll(/^#{1,6}\s+(.+)$/gm)].map((m) => slugifyHeading(m[1]));
        if (!headings.includes(slugifyHeading(anchor))) {
          problems.push(`${name}: runbook anchor #${anchor} has no matching heading in ${file}`);
        }
      }
    }
  }

  return problems;
}

if (isMain(import.meta.url)) {
  const root = process.cwd();
  const specPath = join(root, 'ops', 'axiom-alerts.json');
  if (!existsSync(specPath)) {
    console.error(`alert contract: ${specPath} is missing`);
    process.exit(1);
  }
  const spec = JSON.parse(readFileSync(specPath, 'utf8'));

  // Worker files that can emit an action, in either call style.
  const { execFileSync } = await import('node:child_process');
  let files = [];
  try {
    files = execFileSync(
      'git',
      ['grep', '-lE', "action: '|logger\\.(info|warn|error|debug)\\(", '--', 'apps/worker/src'],
      { cwd: root, encoding: 'utf8' },
    )
      .split('\n')
      .filter(Boolean);
  } catch {
    files = [];
  }
  const sourceFiles = files
    .map((file) => ({ text: readFileSync(join(root, file), 'utf8') }))
    // The `action: '<x>'` style also appears on non-log objects (saga steps,
    // command metadata). Only files that log at all can contribute a log action,
    // which keeps the vocabulary from becoming a superset of everything named
    // "action" in the tree.
    .filter(({ text }) => text.includes('logger.'));
  const emitted = collectEmittedActions(sourceFiles, {
    root,
    execGit: (args) =>
      execFileSync('git', args, { cwd: root, encoding: 'utf8' }).split('\n').filter(Boolean),
  });

  const runbookExists = (file) => existsSync(join(root, file));
  runbookExists.read = (file) => readFileSync(join(root, file), 'utf8');

  const problems = validateAlerts(spec, emitted, runbookExists);
  if (problems.length > 0) {
    console.error(`alert contract: ${problems.length} problem(s)`);
    for (const problem of problems) console.error(`  - ${problem}`);
    process.exit(1);
  }
  console.log(
    `alert contract: OK — ${spec.monitors.length} monitors, every queried action is emitted (${emitted.size} known actions)`,
  );
}
