// Deterministic dead-code triage for jscpd/basta findings.
// Usage: node scripts/deadcode-triage.mjs > triage.json
// Reads report/basta-report.json, verifies references repo-wide, classifies.

import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const report = JSON.parse(readFileSync('report/basta-report.json', 'utf8'));
const findings = report.findings.filter(
  (f) =>
    f.path.startsWith('apps/') &&
    ['unused-file', 'unused-export', 'unused-symbol'].includes(f.category),
);

function gitGrepLine(pattern) {
  try {
    return execSync(`git grep -n -I -E ${JSON.stringify(pattern)} -- . `, {
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
    });
  } catch {
    return '';
  }
}

// git grep output lines: "path:line:content"
function parseLine(line) {
  const i = line.indexOf(':');
  return { path: line.slice(0, i).replace(/\\/g, '/'), rest: line.slice(i + 1) };
}

const TEST_RE = /\.(test|spec)\.[tj]sx?$|__tests__\//;
const DOC_RE = /^(\.pi\/|docs\/|.*\.md$|pnpm-lock\.yaml$|.*\.json$)/;

// byPath: one entry per file (findings may repeat a file for export/symbol)
const byPath = new Map();
for (const f of findings) {
  const norm = f.path.replace(/\\/g, '/');
  if (!byPath.has(norm)) {
    byPath.set(norm, {
      path: norm,
      categories: new Set(),
      lines: f.lines,
      confidence: f.confidence,
    });
  }
  byPath.get(norm).categories.add(f.category);
}

const results = [];
for (const entry of byPath.values()) {
  const base = entry.path
    .split('/')
    .pop()
    .replace(/\.[jt]sx?$/, '');
  if (!base) continue;
  // Specifier-shaped reference only: /basename' or /basename" (static or dynamic).
  const out = gitGrepLine(`/${base}(\\.[cm]?[jt]sx?)?['"]`);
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
console.log(JSON.stringify({ summary, results }, null, 1));
