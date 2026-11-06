#!/usr/bin/env node
/**
 * Dead-code gate — fail on NEW dead code, not on inherited debt.
 *
 * Knip has no built-in baseline: it reports every issue in the tree and its
 * `--max-issues` only compares a total. Blocking on the total would fail every
 * PR until the whole backlog is paid down, and a gate nobody can satisfy is a
 * gate the team learns to skip — the same failure `check:dead-code` already
 * had (`jscpd --threshold 100`, which could never fail).
 *
 * So the baseline lives here: `.knip-baseline.json` records the issues that
 * already exist, and this gate fails only on issues that are not in it. When a
 * debt is fixed, the entry stops matching and is reported as stale, so the
 * baseline shrinks instead of rotting.
 *
 * Usage:
 *   node scripts/knip-gate.mjs <report.json>            # gate
 *   node scripts/knip-gate.mjs <report.json> --update   # rewrite the baseline
 *
 * Exit codes: 0 no new issues, 1 new issues, 2 unusable input.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const BASELINE_PATH = '.knip-baseline.json';
const BASELINE_VERSION = 1;

/**
 * How many baseline entries a single run may resolve before it needs an
 * explicit --update. A partial scan and a real cleanup look identical, so past
 * this point a human has to say which one it was.
 */
export const COLLAPSE_FLOOR = 10;

/**
 * Flatten a knip JSON report into stable issue keys.
 *
 * The key is `type|file|name`. Line, column and position are deliberately
 * excluded: they shift whenever anything above them moves, so including them
 * would make every unrelated edit look like new dead code.
 *
 * Sorted and deduplicated so the baseline file diffs cleanly.
 */
export function issueKeys(report) {
  const keys = new Set();
  for (const entry of report?.issues ?? []) {
    const file = entry.file ?? '';
    for (const [type, issues] of Object.entries(entry)) {
      if (type === 'file' || !Array.isArray(issues)) continue;
      for (const issue of issues) {
        keys.add(`${type}|${file}|${issue.name ?? file}`);
      }
    }
  }
  return [...keys].sort();
}

/**
 * Split the current issues against the baseline.
 *
 * `added` is what must block. `resolved` is what the change fixed: reporting it
 * keeps the baseline honest, because a stale entry silently re-authorises the
 * same dead code if it comes back.
 */
export function compareToBaseline(current, baseline) {
  const known = new Set(baseline);
  const now = new Set(current);
  return {
    added: current.filter((key) => !known.has(key)),
    resolved: baseline.filter((key) => !now.has(key)),
  };
}

function readBaseline(path) {
  let raw;
  try {
    raw = readFileSync(path, 'utf8');
  } catch {
    return undefined;
  }
  const parsed = JSON.parse(raw);
  if (!Array.isArray(parsed?.issues)) {
    throw new Error(`${path} has no "issues" array — regenerate it with --update`);
  }
  // A baseline written by a newer format may key issues differently, which
  // would make every entry look resolved and every real issue look new. Refuse
  // rather than guess.
  if (parsed.version !== BASELINE_VERSION) {
    throw new Error(
      `${path} is version ${parsed.version ?? 'missing'}, this gate reads version ${BASELINE_VERSION} — regenerate it with --update`,
    );
  }
  return parsed.issues;
}

function writeBaseline(path, keys) {
  const payload = { version: BASELINE_VERSION, issues: keys };
  writeFileSync(path, `${JSON.stringify(payload, null, 2)}\n`);
}

/**
 * The workspace a baseline key came from, e.g. `apps/worker` from
 * `exports|apps/worker/src/x.ts|foo`. Root-level files report as `.`.
 */
function workspaceOf(key) {
  const file = key.split('|')[1] ?? '';
  const parts = file.split('/');
  if (parts.length < 3) return '.';
  // Two-segment workspace roots (apps/*, packages/*) are the monorepo shape.
  return parts[0] === 'apps' || parts[0] === 'packages' ? `${parts[0]}/${parts[1]}` : parts[0];
}

/**
 * Refuse a run whose numbers cannot be trusted.
 *
 * Kept pure and exported, like `check-file-size.mjs` and `ci-local.mjs` do:
 * the policy is testable without writing files, and `main()` stays plumbing.
 *
 * Returns the refusal message, or undefined when the run is usable.
 */
export function diagnoseUnusableRun({ current, baseline, resolved, reportPath }) {
  // A scan that reports nothing while the baseline lists issues did not cover
  // the project: a wrong directory, a config matching no files, a crash that
  // still wrote a report. Reading that as "everything is fixed" would be the
  // same fail-open this gate exists to remove.
  if (current.length === 0 && baseline.length > 0) {
    return [
      `The report at ${reportPath} contains no issues, but the baseline lists ${baseline.length}.`,
      'That is far more likely a scan that did not cover the project than real closure.',
      'Check knip.json and retry. If the cleanup is real, accept it with:',
      '  pnpm check:dead-code:baseline',
    ].join('\n');
  }

  // A scan that silently drops a whole workspace is the dangerous case: the
  // dead code it did not look at never reaches `added`, so "no new dead code"
  // is true only because nothing was inspected. Counting resolved entries does
  // not catch it — losing 20 of 70 looks like progress — but the missing
  // workspace does.
  const covered = new Set(current.map(workspaceOf));
  const expected = new Set(baseline.map(workspaceOf));
  const missing = [...expected].filter((workspace) => !covered.has(workspace));
  if (missing.length > 0) {
    return [
      `The report covers no issues from: ${missing.join(', ')}.`,
      'Every one of those workspaces appears in the baseline, so the scan did not reach them.',
      'Check knip.json and retry. Whether to drop them from the baseline is your call:',
      '  pnpm check:dead-code:baseline',
    ].join('\n');
  }

  // Losing most of the baseline in one run is either a large cleanup or a
  // partial scan. Both need a human decision, so require the explicit --update
  // instead of silently shrinking the baseline. The absolute floor keeps a
  // small baseline from tripping on an ordinary edit.
  if (resolved.length >= COLLAPSE_FLOOR && resolved.length > baseline.length / 2) {
    return [
      `This run resolved ${resolved.length} of ${baseline.length} baseline entries at once.`,
      'That is a large change to accept implicitly. If it is real, run:',
      '  pnpm check:dead-code:baseline',
    ].join('\n');
  }

  return undefined;
}

export function main(argv) {
  const reportPath = argv.find((arg) => !arg.startsWith('--'));
  const update = argv.includes('--update');
  if (reportPath === undefined) {
    console.error('usage: knip-gate.mjs <report.json> [--update]');
    return 2;
  }

  let current;
  try {
    current = issueKeys(JSON.parse(readFileSync(reportPath, 'utf8')));
  } catch (error) {
    console.error(`Cannot read the knip report at ${reportPath}: ${error.message}`);
    return 2;
  }

  if (update) {
    writeBaseline(BASELINE_PATH, current);
    console.log(`Baseline written: ${current.length} known issues in ${BASELINE_PATH}`);
    return 0;
  }

  let baseline;
  try {
    baseline = readBaseline(BASELINE_PATH);
  } catch (error) {
    console.error(error.message);
    return 2;
  }
  if (baseline === undefined) {
    console.error(`No ${BASELINE_PATH}. Generate it once with: pnpm check:dead-code:baseline`);
    return 2;
  }

  const { added, resolved } = compareToBaseline(current, baseline);

  const unusable = diagnoseUnusableRun({ current, baseline, resolved, reportPath });
  if (unusable !== undefined) {
    console.error(unusable);
    return 2;
  }

  if (resolved.length > 0) {
    console.log(`Fixed since the baseline: ${resolved.length}`);
    for (const key of resolved) console.log(`  - ${key}`);
    console.log(`  Shrink ${BASELINE_PATH} with: pnpm check:dead-code:baseline`);
  }
  if (added.length === 0) {
    console.log(`No new dead code (${current.length} known, all in the baseline).`);
    return 0;
  }

  console.error(`\nNew dead code: ${added.length}`);
  for (const key of added) console.error(`  + ${key}`);
  console.error('\nRemove it, or wire it up. Adding it to the baseline hides it:');
  console.error('  pnpm check:dead-code:baseline');
  return 1;
}

// Resolve both sides before comparing: a bare string comparison breaks on
// drive-letter casing and on a relative invocation, and a silent no-op gate is
// worse than a noisy one.
const invokedDirectly =
  process.argv[1] !== undefined &&
  resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url));

if (invokedDirectly) {
  process.exitCode = main(process.argv.slice(2));
}
