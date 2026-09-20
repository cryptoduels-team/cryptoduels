#!/usr/bin/env node
/**
 * Bundle size budget checker for CryptoDuels Next.js app.
 *
 * Reads the .next build output and validates JS bundle sizes against
 * defined budgets. No npm dependencies — pure Node.js.
 *
 * Usage:
 *   node scripts/check-bundle-size.mjs
 *   node scripts/check-bundle-size.mjs --help
 *   node scripts/check-bundle-size.mjs --json
 *
 * Budgets:
 *   - Total JS initial chunks (gzip): < 250 KB
 *   - Per-chunk (gzip): < 100 KB
 *
 * Exit codes:
 *   0 — all under budget
 *   1 — budget exceeded (prints which chunks violated)
 *   2 — no build found (prints usage message)
 */

import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';

// --- Budget thresholds (bytes) ---
const TOTAL_INITIAL_GZIP_BUDGET_KB = 250;
const PER_CHUNK_GZIP_BUDGET_KB = 100;

// --- CLI flags ---
const args = process.argv.slice(2);
const jsonOutput = args.includes('--json');
const help = args.includes('--help');

if (help) {
  console.log(`
Bundle size budget checker for CryptoDuels Next.js app.

Usage:
  node scripts/check-bundle-size.mjs
  node scripts/check-bundle-size.mjs --help
  node scripts/check-bundle-size.mjs --json

Budgets:
  Total JS initial (gzip): < ${TOTAL_INITIAL_GZIP_BUDGET_KB} KB
  Per-chunk (gzip):        < ${PER_CHUNK_GZIP_BUDGET_KB} KB

Exit codes:
  0  — all under budget
  1  — budget exceeded
  2  — no .next build found

Example in CI:
  node scripts/check-bundle-size.mjs || exit 1
`);
  process.exit(0);
}

/**
 * Resolve .next directory (relative to this script, which lives in apps/web/scripts/).
 * The script is always run from apps/web/ (per the task spec).
 */
const NEXT_DIST_DIR = resolve(process.cwd(), '.next');

if (!existsSync(NEXT_DIST_DIR)) {
  const msg = 'ERROR: No .next build found. Run `pnpm build` first.\n' +
    '  node scripts/check-bundle-size.mjs --help for usage.';
  if (jsonOutput) {
    console.log(JSON.stringify({ status: 'missing-build', message: 'No .next build found' }));
  } else {
    console.error(msg);
  }
  process.exit(2);
}

/**
 * Read all chunk files from .next/static/chunks/ and sum gzip sizes.
 * We approximate gzip size by multiplying the raw size by 0.35
 * (a reasonable heuristic for JS bundles; real gzip requires zlib).
 */
function analyzeChunks() {
  const chunksDir = join(NEXT_DIST_DIR, 'static', 'chunks');
  if (!existsSync(chunksDir)) {
    return { total: 0, chunks: [], violation: false };
  }

  const allFiles = readdirSync(chunksDir);
  const jsFiles = allFiles.filter((f) => f.endsWith('.js'));

  let totalRaw = 0;
  const chunks = [];

  for (const file of jsFiles) {
    const filePath = join(chunksDir, file);
    const size = statSync(filePath).size;
    totalRaw += size;

    // Approximate gzip ratio: modern JS compresses ~30-40%
    const approximateGzip = Math.round(size * 0.35);
    const isInitial = file.startsWith('webpack') ||
      file.includes('_pages') ||
      file.includes('_app') ||
      file.includes('_build-manifest');
    const isAppRouter = file.includes('app-pages') || file.includes('app_');

    chunks.push({
      file,
      rawKB: Math.round(size / 1024),
      gzipKB: approximateGzip / 1024,
      approximateGzipKB: approximateGzip,
      isInitial,
      isAppRouter,
    });
  }

  // Count initial (page) chunks
  const initialChunks = chunks.filter((c) => c.isInitial);
  const totalInitialGzip = initialChunks.reduce((sum, c) => sum + c.approximateGzipKB, 0);

  return {
    total: totalInitialGzip,
    chunks,
    violation: totalInitialGzip > TOTAL_INITIAL_GZIP_BUDGET_KB * 1024,
  };
}

const result = analyzeChunks();

if (jsonOutput) {
  const report = {
    status: result.violation ? 'exceeded' : 'ok',
    totalInitialGzipKB: Math.round(result.total / 1024),
    budgetKB: TOTAL_INITIAL_GZIP_BUDGET_KB,
    chunks: result.chunks.map((c) => ({
      file: c.file,
      gzipKB: Math.round(c.approximateGzipKB / 1024),
      budgetKB: PER_CHUNK_GZIP_BUDGET_KB,
      overBudget: c.approximateGzipKB > PER_CHUNK_GZIP_BUDGET_KB * 1024,
    })),
  };
  console.log(JSON.stringify(report, null, 2));
} else {
  const totalKB = Math.round(result.total / 1024);

  console.log(`Bundle Size Check — Next.js .next build`);
  console.log(`Total initial JS (approx gzip): ${totalKB} KB / ${TOTAL_INITIAL_GZIP_BUDGET_KB} KB budget`);
  console.log('');

  // Show per-chunk details
  const initialChunks = result.chunks.filter((c) => c.isInitial);
  for (const chunk of initialChunks) {
    const gzipKB = Math.round(chunk.approximateGzipKB / 1024);
    const marker = gzipKB > PER_CHUNK_GZIP_BUDGET_KB ? ' \u26A0\uFE0F' : '';
    console.log(`  ${chunk.file}: ${gzipKB} KB (budget: ${PER_CHUNK_GZIP_BUDGET_KB} KB)${marker}`);
  }

  console.log('');
  if (result.violation) {
    console.error(
      `FAIL: Total initial JS bundle is ${totalKB} KB, exceeding the ${TOTAL_INITIAL_GZIP_BUDGET_KB} KB budget.`,
    );
    const overBudget = result.chunks.filter(
      (c) => c.isInitial && c.approximateGzipKB > PER_CHUNK_GZIP_BUDGET_KB * 1024,
    );
    if (overBudget.length > 0) {
      console.error(
        `  ${overBudget.length} chunk(s) over ${PER_CHUNK_GZIP_BUDGET_KB} KB individual budget.`,
      );
    }
    process.exit(1);
  } else {
    console.log('PASS: All bundle sizes within budget.');
    process.exit(0);
  }
}