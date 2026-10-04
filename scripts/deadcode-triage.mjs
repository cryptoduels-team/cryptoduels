// Deterministic dead-code triage for jscpd/basta findings.
// Usage: node scripts/deadcode-triage.mjs > triage.json  (stdout: JSON report)
// Reads report/basta-report.json, verifies references repo-wide, classifies.
// Exit is 0 even with grep failures, but the report carries grepFailures so
// consumers can refuse a triage produced with incomplete evidence.

import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const report = JSON.parse(readFileSync('report/basta-report.json', 'utf8'));
const findings = report.findings.filter(
  (f) =>
    f.path.startsWith('apps/') &&
    ['unused-file', 'unused-export', 'unused-symbol'].includes(f.category),
);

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

/** git grep output line: "path:line:content" (\r-trimmed for Windows) */
function parseLine(line) {
  const clean = line.replace(/\r$/, '');
  const i = clean.indexOf(':');
  return { path: clean.slice(0, i).replace(/\\/g, '/') };
}

const TEST_RE = /\.(test|spec)\.[tj]sx?$|__tests__\//;
const DOC_RE = /^(\.pi\/|docs\/|.*\.md$|pnpm-lock\.yaml$|.*\.json$)/;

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

/** Escape regex metacharacters: basenames are data, never patterns */
function escapeRegExp(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const results = [];
for (const entry of byPath.values()) {
  const base = entry.path
    .split('/')
    .pop()
    .replace(/\.[jt]sx?$/, '');
  if (!base) continue;
  // Specifier-shaped reference only: /basename' or /basename" (static or dynamic).
  const out = gitGrepLine(`/${escapeRegExp(base)}(\\.[cm]?[jt]sx?)?['"]`);
  const codeRefs = [];
  const testRefs = [];
  const docRefs = [];
  for (const line of out.split('\n')) {
    if (!line) continue;
    const { path: p } = parseLine(line);
    if (p === entry.path) continue; // self
    if (TEST_RE.test(p)) testRefs.push(p);
    else if (DOC_RE.test(p)) docRefs.push(p);
    else codeRefs.push(p);
  }
  const uniq = (a) => [...new Set(a)];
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
console.log(JSON.stringify({ summary, grepFailures, results }, null, 1));
