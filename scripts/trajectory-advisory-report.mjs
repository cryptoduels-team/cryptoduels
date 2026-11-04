#!/usr/bin/env node
/**
 * Advisory report — measure the trajectory gate against the real session corpus.
 *
 * The gate ships advisory on purpose: a gate switched to blocking before anyone
 * has seen its real violation rate gets bypassed. This script produces that
 * rate from the sessions Pi already wrote, so the decision to flip to
 * `--enforce` is made on evidence instead of on confidence.
 *
 * It reads every session JSONL under the Pi sessions directory and reports, per
 * rule: how many sessions were scanned, how many were skipped and why, how many
 * findings there were, and which finding classes dominate. Nothing is written
 * and nothing is fixed.
 *
 * Usage:
 *   node scripts/trajectory-advisory-report.mjs            # human summary
 *   node scripts/trajectory-advisory-report.mjs --json     # machine output
 *   node scripts/trajectory-advisory-report.mjs --since 2026-10-01
 *
 * Exit code: 0 always. This is a measurement, not a gate.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { findUnverifiedClaims } from './trajectory-rules.mjs';

/** Root of the Pi session store, overridable for tests. */
export function sessionsRoot(env = process.env) {
  return env.PI_SESSIONS_DIR ?? join(homedir(), '.pi', 'agent', 'sessions');
}

/**
 * Every session file under the root, newest first.
 *
 * The store nests one directory per working directory, so this walks rather
 * than listing a single level. Unreadable directories are skipped: a missing
 * or half-written session is not a measurement failure.
 */
export function listSessionFiles(root) {
  const found = [];
  const walk = (dir) => {
    let entries;
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name.endsWith('.jsonl')) found.push(full);
    }
  };
  walk(root);
  found.sort((a, b) => {
    // The same live store: a file can disappear between walk() and this stat.
    try {
      return statSync(b).mtimeMs - statSync(a).mtimeMs;
    } catch {
      return 0;
    }
  });
  return found;
}

/**
 * Keep only sessions whose path matches a repository name.
 *
 * The Pi session store is machine-wide: one folder per working directory, for
 * every project on the machine. A rate published for THIS repository must be
 * measured over this repository's sessions only, otherwise a reader re-running
 * the documented command gets a different number than the one in the review.
 * Case-insensitive because the folder name encodes the drive letter and path.
 */
export function filterByRepo(files, repo) {
  if (repo === undefined || repo === '') return files;
  const needle = repo.toLowerCase();
  // Substring match, deliberately. The Pi session folder encodes the working
  // directory as `--<drive>--<path-with-dashes>--`, so there is no reliable
  // separator to anchor on. A short repo name can therefore over-match a longer
  // one; pass a distinctive name. This is a local measurement tool, not a gate.
  return files.filter((file) => file.toLowerCase().includes(needle));
}

/** Aggregate findings across a list of session files. */
export function summarize(files, readFile = (p) => readFileSync(p, 'utf8')) {
  const report = {
    sessionsScanned: 0,
    sessionsWithFindings: 0,
    sessionsSkipped: 0,
    findings: 0,
    byCode: {},
    examples: [],
  };

  for (const file of files) {
    let text;
    try {
      text = readFile(file);
    } catch (err) {
      report.sessionsSkipped += 1;
      // Same verbosity as filterSince: every excluded session is named, so the
      // two discard points in the pipeline are equally traceable.
      console.error(
        `trajectory: cannot read ${file} (${err?.code ?? err}) — session excluded from the scan.`,
      );
      continue;
    }
    report.sessionsScanned += 1;
    const violations = findUnverifiedClaims(text);
    if (violations.length === 0) continue;
    report.sessionsWithFindings += 1;
    report.findings += violations.length;
    for (const violation of violations) {
      report.byCode[violation.code] = (report.byCode[violation.code] ?? 0) + 1;
      if (report.examples.length < 5) {
        report.examples.push({
          file: file.replace(/^.*sessions[\\/]/, ''),
          claim: violation.claim,
        });
      }
    }
  }

  return report;
}

/** Filter by session mtime, so a run can target a window. */
export function filterSince(files, since) {
  filterSince.dropped = 0;
  if (since === undefined) return files;
  const cutoff = Date.parse(since);
  if (Number.isNaN(cutoff)) {
    // Silently returning everything would look like a successful windowed run.
    console.error(`trajectory: --since '${since}' is not a date — no date filter applied.`);
    return files;
  }
  // The store is live: a session can be rotated away between listing and stat.
  // One vanished file must not crash a report that always exits 0 — but it must
  // not vanish from the count in silence either, or the operator reads a rate
  // computed over a corpus smaller than they think. The drop is both logged and
  // counted, so the report can account for the gap between input and scanned.
  return files.filter((file) => {
    try {
      return statSync(file).mtimeMs >= cutoff;
    } catch (err) {
      filterSince.dropped += 1;
      console.error(
        `trajectory: cannot stat ${file} (${err?.code ?? err}) — excluded from the corpus.`,
      );
      return false;
    }
  });
}

function parseArgs(argv) {
  const options = { json: false, since: undefined, repo: undefined };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--json') options.json = true;
    else if (argv[i] === '--since') options.since = argv[++i];
    else if (argv[i] === '--repo') options.repo = argv[++i];
  }
  return options;
}

export function printHuman(report, root, repo) {
  const rate =
    report.sessionsScanned === 0
      ? 'n/a'
      : `${((report.sessionsWithFindings / report.sessionsScanned) * 100).toFixed(1)} %`;
  console.log(`trajectory advisory report — ${root}`);
  console.log(`  repo filter          ${repo ?? '(none — every project on this machine)'}`);
  console.log('');
  console.log(`  sessions scanned      ${report.sessionsScanned}`);
  console.log(`  sessions skipped      ${report.sessionsSkipped}`);
  if (report.droppedByStat > 0) {
    console.log(`  dropped (stat failed) ${report.droppedByStat}  — corpus smaller than listed`);
  }
  console.log(`  sessions with finding ${report.sessionsWithFindings}  (${rate})`);
  console.log(`  findings              ${report.findings}`);
  if (report.findings > 0) {
    console.log('');
    console.log('  by code:');
    for (const [code, count] of Object.entries(report.byCode).sort((a, b) => b[1] - a[1])) {
      console.log(`    ${code.padEnd(28)} ${count}`);
    }
    console.log('');
    console.log('  examples:');
    for (const example of report.examples) console.log(`    "${example.claim}"  ${example.file}`);
  }
  console.log('');
  console.log(
    report.sessionsScanned === 0
      ? 'No sessions found — point PI_SESSIONS_DIR at the Pi session store.'
      : 'Advisory only: nothing was blocked and nothing was changed.',
  );
}

if (process.argv[1]?.endsWith('trajectory-advisory-report.mjs')) {
  const options = parseArgs(process.argv.slice(2));
  const root = sessionsRoot();
  const filtered = filterSince(listSessionFiles(root), options.since);
  // A file the date filter could not stat never reaches summarize, so without
  // this the structured report would silently show a smaller corpus than the
  // one it was given.
  const dropped = filterSince.dropped;
  const files = filterByRepo(filtered, options.repo);
  const report = { ...summarize(files), droppedByStat: dropped };
  if (options.json)
    console.log(JSON.stringify({ root, repo: options.repo ?? null, ...report }, null, 2));
  else printHuman(report, root, options.repo);
  process.exit(0);
}
