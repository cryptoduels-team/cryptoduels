#!/usr/bin/env node
/**
 * Bundle size budget checker for CryptoDuels Next.js app.
 *
 * Measures the REAL first-load JavaScript per route from Turbopack's build
 * diagnostics (`.next/diagnostics/route-bundle-stats.json`), gzip-compressing
 * every chunk with the Node.js stdlib. No npm dependencies.
 *
 * Why this file changed (2026-11-08): the previous version decided "initial"
 * chunks by filename prefix (`webpack*`, `_pages`, `_app`, `_build-manifest`).
 * Turbopack emits content-hashed names (`0a-rekt06v0sv.js`), so no chunk ever
 * matched, the total read `0 KB`, and the gate printed PASS on every build —
 * a false green. It now reads the build's own route table and cannot report
 * zero while the app ships JavaScript.
 *
 * Budget model — a ratchet, like Lighthouse CI budgets:
 *   - `.bundle-baseline.json` records the measured gzip KB per route.
 *   - The gate fails when a route or chunk grows past its baseline + tolerance.
 *   - A route missing from the baseline is held to TARGET_KB_PER_ROUTE, so a
 *     brand-new page cannot add debt.
 *   - Lowering the numbers means updating the baseline in the same commit that
 *     improves them; the printed gap to target is the objective, not a lie.
 *
 * Target: TARGET_KB_PER_ROUTE (300 KB gzip) — `.pi/skills/performance-load-testing/SKILL.md`,
 * "JavaScript (compressed) < 300 KB" per route.
 *
 * Usage:
 *   node scripts/check-bundle-size.mjs
 *   node scripts/check-bundle-size.mjs --json
 *   node scripts/check-bundle-size.mjs --update-baseline
 *   node scripts/check-bundle-size.mjs --help
 *
 * Exit codes:
 *   0 — no route or chunk regressed past its budget
 *   1 — a regression was detected (prints which route or chunk)
 *   2 — no usable build found
 */

import { gzipSync } from 'node:zlib';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';

/** Documented per-route first-load JS target (gzip). */
const TARGET_KB_PER_ROUTE = 300;
/** Per-chunk first-load JS ceiling (gzip). */
const TARGET_KB_PER_CHUNK = 100;
/** Slack above the recorded baseline before a regression is reported. */
const REGRESSION_TOLERANCE_KB = 3;
/** Slack above the recorded per-chunk baseline. */
const CHUNK_TOLERANCE_KB = 2;

const NEXT_DIST_DIR = resolve(process.cwd(), '.next');
const DIAGNOSTICS_PATH = join(NEXT_DIST_DIR, 'diagnostics', 'route-bundle-stats.json');
const CHUNKS_DIR = join(NEXT_DIST_DIR, 'static', 'chunks');
const BASELINE_PATH = resolve(process.cwd(), '.bundle-baseline.json');

const args = process.argv.slice(2);
const jsonOutput = args.includes('--json');
const updateBaseline = args.includes('--update-baseline');
const help = args.includes('--help');

if (help) {
  console.log(`
Bundle size budget checker — per-route first-load JS, gzip, from the real build.

Usage:
  node scripts/check-bundle-size.mjs
  node scripts/check-bundle-size.mjs --json
  node scripts/check-bundle-size.mjs --update-baseline
  node scripts/check-bundle-size.mjs --help

Reads:   .next/diagnostics/route-bundle-stats.json (+ .next/static/chunks/*.js)
Writes:  .bundle-baseline.json — only with --update-baseline

Budgets:
  Per route (first load, gzip):  ${TARGET_KB_PER_ROUTE} KB target
  Per chunk (gzip):              ${TARGET_KB_PER_CHUNK} KB target
  Regression tolerance:          ${REGRESSION_TOLERANCE_KB} KB per route, ${CHUNK_TOLERANCE_KB} KB per chunk

Exit codes:
  0  — within budget
  1  — regression detected
  2  — no usable build

Example:
  pnpm --filter web build && node scripts/check-bundle-size.mjs
`);
  process.exit(0);
}

function fail(message) {
  if (jsonOutput) {
    console.log(JSON.stringify({ status: 'no-build', message }));
  } else {
    console.error(`ERROR: ${message}`);
  }
  process.exit(2);
}

if (!existsSync(DIAGNOSTICS_PATH)) {
  fail(
    `No route bundle diagnostics at ${DIAGNOSTICS_PATH}. Run \`pnpm --filter web build\` first.`,
  );
}

let routeStats;
try {
  routeStats = JSON.parse(readFileSync(DIAGNOSTICS_PATH, 'utf8'));
} catch (err) {
  fail(`Unreadable route bundle diagnostics: ${err instanceof Error ? err.message : String(err)}`);
}
if (!Array.isArray(routeStats) || routeStats.length === 0) {
  fail('Route bundle diagnostics contain no routes.');
}

/** Gzip size in KB of one chunk, cached across routes (chunks are shared). */
const chunkKb = new Map();
function measureChunk(chunkPath) {
  const name = basename(String(chunkPath));
  const cached = chunkKb.get(name);
  if (cached !== undefined) return cached;
  const file = join(CHUNKS_DIR, name);
  const size = existsSync(file) ? gzipSync(readFileSync(file)).length : -1;
  const kb = size < 0 ? -1 : Math.round(size / 1024);
  chunkKb.set(name, kb);
  return kb;
}

const routes = [];
const missingChunks = new Set();
for (const entry of routeStats) {
  const paths = Array.isArray(entry.firstLoadChunkPaths) ? entry.firstLoadChunkPaths : [];
  let totalKb = 0;
  for (const chunkPath of paths) {
    const kb = measureChunk(chunkPath);
    if (kb < 0) {
      missingChunks.add(basename(String(chunkPath)));
      continue;
    }
    totalKb += kb;
  }
  routes.push({ route: String(entry.route), gzipKB: totalKb, chunks: paths.length });
}
routes.sort((a, b) => b.gzipKB - a.gzipKB);

if (missingChunks.size > 0) {
  fail(
    `${missingChunks.size} chunk(s) listed in the diagnostics are missing from ${CHUNKS_DIR} ` +
      '(stale build?). Re-run `pnpm --filter web build`.',
  );
}

const baseline = existsSync(BASELINE_PATH)
  ? JSON.parse(readFileSync(BASELINE_PATH, 'utf8'))
  : { routes: {}, chunks: {} };

/** Per-route budget: recorded baseline, or the target for a route we have never measured. */
const routeBudget = (route) => baseline.routes[route] ?? TARGET_KB_PER_ROUTE;
const chunkBudget = (name) => baseline.chunks[name];

if (updateBaseline) {
  const next = {
    routes: Object.fromEntries(routes.map((r) => [r.route, r.gzipKB])),
    chunks: Object.fromEntries([...chunkKb].map(([name, kb]) => [name, kb])),
  };
  writeFileSync(BASELINE_PATH, `${JSON.stringify(next, null, 2)}\n`, 'utf8');
  console.log(
    `Baseline written to ${BASELINE_PATH}: ${routes.length} routes, ${chunkKb.size} chunks.`,
  );
  // Adopt what was just written, so the report below measures against the new
  // baseline instead of the (empty) one read at startup.
  baseline.routes = next.routes;
  baseline.chunks = next.chunks;
}

const routeRegressions = routes.filter(
  (r) => r.gzipKB > routeBudget(r.route) + REGRESSION_TOLERANCE_KB,
);
const overTarget = routes.filter((r) => r.gzipKB > TARGET_KB_PER_ROUTE);
const chunkRegressions = [...chunkKb].filter(
  ([name, kb]) => chunkBudget(name) !== undefined && kb > chunkBudget(name) + CHUNK_TOLERANCE_KB,
);
const overChunkTarget = [...chunkKb].filter(([, kb]) => kb > TARGET_KB_PER_CHUNK);
const failed = routeRegressions.length > 0 || chunkRegressions.length > 0;

if (jsonOutput) {
  console.log(
    JSON.stringify(
      {
        status: failed ? 'regression' : 'ok',
        targetKBPerRoute: TARGET_KB_PER_ROUTE,
        targetKBPerChunk: TARGET_KB_PER_CHUNK,
        routes: routes.map((r) => ({
          route: r.route,
          gzipKB: r.gzipKB,
          budgetKB: routeBudget(r.route),
          overTarget: r.gzipKB > TARGET_KB_PER_ROUTE,
          regressed: routeRegressions.includes(r),
          chunks: r.chunks,
        })),
        chunksOverTarget: overChunkTarget.map(([name, kb]) => ({ name, gzipKB: kb })),
        chunkRegressions: chunkRegressions.map(([name, kb]) => ({
          name,
          gzipKB: kb,
          budgetKB: chunkBudget(name),
        })),
      },
      null,
      2,
    ),
  );
  process.exit(failed ? 1 : 0);
}

console.log('Bundle Size Check — first-load JS per route (gzip, real build)');
console.log('');
console.log(
  `${'route'.padEnd(24)}${'gzip'.padStart(8)}${'budget'.padStart(8)}${'vs target'.padStart(12)}`,
);
for (const r of routes) {
  const budget = routeBudget(r.route);
  const vsTarget = r.gzipKB - TARGET_KB_PER_ROUTE;
  const regressed = routeRegressions.includes(r);
  const marker = regressed ? '  REGRESSION' : vsTarget > 0 ? '  over' : '';
  console.log(
    `${r.route.padEnd(24)}${`${r.gzipKB} KB`.padStart(8)}${`${budget} KB`.padStart(8)}${
      `${vsTarget > 0 ? '+' : ''}${vsTarget} KB`.padStart(12)
    }${marker}`,
  );
}
console.log('');
console.log(`Target: ${TARGET_KB_PER_ROUTE} KB per route · ${TARGET_KB_PER_CHUNK} KB per chunk`);
console.log(`${overTarget.length}/${routes.length} routes above target`);
if (overChunkTarget.length > 0) {
  console.log(
    `${overChunkTarget.length} chunk(s) above the ${TARGET_KB_PER_CHUNK} KB chunk target: ${overChunkTarget
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([name, kb]) => `${name} ${kb} KB`)
      .join(', ')}`,
  );
}
console.log('');

if (failed) {
  for (const r of routeRegressions) {
    console.error(
      `FAIL: ${r.route} grew to ${r.gzipKB} KB, budget ${routeBudget(r.route)} KB (+${REGRESSION_TOLERANCE_KB} KB tolerance).`,
    );
  }
  for (const [name, kb] of chunkRegressions) {
    console.error(
      `FAIL: chunk ${name} grew to ${kb} KB, budget ${chunkBudget(name)} KB (+${CHUNK_TOLERANCE_KB} KB tolerance).`,
    );
  }
  process.exit(1);
}

console.log('PASS: no route or chunk regressed past its budget.');
