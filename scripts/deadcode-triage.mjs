// Deterministic dead-code triage for jscpd/basta findings.
// Usage: node scripts/deadcode-triage.mjs [reportPath] > triage.json
// Reads the basta JSON report, verifies references repo-wide, classifies.
// Exit code: 0 = complete triage; 2 = completed but with git grep failures
// (report carries grepFailures — consumers MUST refuse a triage produced
// with incomplete evidence).

import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const TEST_RE = /\.(test|spec)\.[tj]sx?$|__tests__\//;
const DOC_RE = /^(\.pi\/|docs\/|.*\.md$|pnpm-lock\.yaml$|.*\.json$)/;

/** Escape regex metacharacters: basenames are data, never patterns. */
export function escapeRegExp(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Extract the repo-relative path from a `git grep -n` output line
 * ("path:line:content", \r-trimmed for Windows). Returns null for lines
 * that do not match the format instead of guessing a garbled path.
 */
export function extractGrepPath(line) {
  const m = /^(.+):(\d+):(.*)$/.exec(line.replace(/\r$/, ''));
  if (!m) return null;
  return m[1].replace(/\\/g, '/');
}

/** Classify a reference path relative to the finding being checked. */
export function classifyRef(p, selfPath) {
  if (p === selfPath) return 'self';
  if (TEST_RE.test(p)) return 'test';
  if (DOC_RE.test(p)) return 'doc';
  return 'code';
}

let grepFailures = 0;

/**
 * git grep wrapper. Uses spawnSync WITHOUT a shell: on Windows, execSync
 * routes through cmd.exe, which mangles the escaped quote inside the pattern
 * and silently hides double-quoted imports (real bug found by the batch-1
 * type-check). Exit 1 means "no matches" (normal); any other failure is
 * reported on stderr and counted — silently returning '' on a broken git
 * would turn a real triage into a false "zero references" (resilience).
 */
function gitGrepLine(pattern) {
  const r = spawnSync('git', ['grep', '-n', '-I', '-E', pattern, '--', '.'], {
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
    timeout: 60_000, // a hung git must not wedge the triage (resilience)
  });
  if (r.status === 0) return r.stdout;
  if (r.status === 1) return ''; // no matches
  grepFailures += 1;
  process.stderr.write(
    `[deadcode-triage] git grep failed (status ${r.status ?? r.error ?? '?'}): ${pattern}\n` +
      String(r.stderr ?? ''),
  );
  return '';
}

const uniq = (a) => [...new Set(a)];

export function triage(reportPath = 'report/basta-report.json', scope = 'apps/') {
  grepFailures = 0; // per-invocation counter: programmatic callers get their own tally
  if (!existsSync(reportPath)) {
    process.stderr.write(
      `[deadcode-triage] ${reportPath} not found. Generate it first:\n` +
        `  pnpm exec jscpd . --dead-code --reporters json -s\n`,
    );
    process.exit(1);
  }
  const report = JSON.parse(readFileSync(reportPath, 'utf8'));
  const findings = report.findings.filter(
    (f) =>
      f.path.startsWith(scope) &&
      ['unused-file', 'unused-export', 'unused-symbol'].includes(f.category),
  );

  // Group findings by file: one finding per clone kind may target the same path.
  const byPath = new Map();
  for (const f of findings) {
    const norm = f.path.replace(/\\/g, '/');
    const entry = byPath.get(norm) ?? {
      path: norm,
      categories: new Set(),
      lines: f.lines,
      confidence: f.confidence,
    };
    entry.categories.add(f.category);
    byPath.set(norm, entry);
  }

  const results = [];
  for (const entry of byPath.values()) {
    const base = entry.path
      .split('/')
      .pop()
      .replace(/\.[jt]sx?$/, '');
    if (!base) continue;
    // Specifier-shaped reference only: /basename' or /basename" (static,
    // dynamic, or require() — every form contains /basename before the quote).
    const out = gitGrepLine(`/${escapeRegExp(base)}(\\.[cm]?[jt]sx?)?['"]`);
    const codeRefs = [];
    const testRefs = [];
    const docRefs = [];
    for (const line of out.split('\n')) {
      if (!line) continue;
      const p = extractGrepPath(line);
      if (p === null) continue;
      const kind = classifyRef(p, entry.path);
      if (kind === 'self') continue;
      if (kind === 'test') testRefs.push(p);
      else if (kind === 'doc') docRefs.push(p);
      else codeRefs.push(p);
    }
    const bucket =
      uniq(codeRefs).length > 0
        ? 'C-has-references'
        : uniq(testRefs).length > 0
          ? 'B-test-only'
          : uniq(docRefs).length > 0
            ? 'D-docs-only'
            : 'A-zero-references';
    results.push({
      path: entry.path,
      categories: [...entry.categories].join('+'),
      lines: entry.lines,
      confidence: entry.confidence,
      bucket,
      codeRefs: uniq(codeRefs).slice(0, 4),
      codeRefCount: uniq(codeRefs).length,
      testRefs: uniq(testRefs).slice(0, 2),
      docRefs: uniq(docRefs).slice(0, 2),
    });
  }

  const byBucket = {};
  for (const r of results) {
    if (!byBucket[r.bucket]) byBucket[r.bucket] = [];
    byBucket[r.bucket].push(r);
  }
  const summary = Object.fromEntries(
    Object.entries(byBucket).map(([k, v]) => [
      k,
      { count: v.length, lines: v.reduce((s, r) => s + r.lines, 0) },
    ]),
  );
  return { summary, grepFailures, results };
}

function isMainModule() {
  const entry = process.argv[1];
  return entry && import.meta.url === pathToFileURL(entry).href;
}

if (isMainModule()) {
  const reportPath = process.argv[2] ?? 'report/basta-report.json';
  const scope = process.argv[3] ?? 'apps/';
  const out = triage(reportPath, scope);
  console.log(JSON.stringify(out, null, 1));
  if (out.grepFailures > 0) process.exitCode = 2;
}
