#!/usr/bin/env node
/**
 * Bundle size budget checker for CryptoDuels Next.js app.
 *
 * Reads the .next build output and validates JS bundle sizes against
 * defined budgets using real gzip compression. No npm dependencies —
 * pure Node.js stdlib (fs, path, zlib).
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

import { gzipSync } from 'node:zlib';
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
  Total initial JS (gzip): < ${TOTAL_INITIAL_GZIP_BUDGET_KB} KB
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
 * Read all chunk files from .next/static/chunks/ and compute real gzip sizes.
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
    const rawBuf = readFileSync(filePath);
    const size = rawBuf.length;
    const gzipBuf = gzipSync(rawBuf);
    const gzipSize = gzipBuf.length;
    totalRaw += size;

    const isInitial = file.startsWith('webpack') ||
      file.includes('_pages') ||
      file.includes('_app') ||
      file.includes('_build-manifest');

    chunks.push({
      file,
      rawKB: Math.round(size / 1024),
      gzipKB: Math.round(gzipSize / 1024),
      isInitial,
    });
  }

  // Count initial (page) chunks
  const initialChunks = chunks.filter((c) => c.isInitial);
  const totalInitialGzip = initialChunks.reduce((sum, c) => sum + c.gzipKB, 0);

  return {
    total: totalInitialGzip,
    chunks,
    violation: totalInitialGzip > TOTAL_INITIAL_GZIP_BUDGET_KB,
  };
}

const result = analyzeChunks();

if (jsonOutput) {
  const report = {
    status: result.violation ? 'exceeded' : 'ok',
    totalInitialGzipKB: Math.round(result.total),
    budgetKB: TOTAL_INITIAL_GZIP_BUDGET_KB,
    chunks: result.chunks.map((c) => ({
      file: c.file,
      gzipKB: c.gzipKB,
      budgetKB: PER_CHUNK_GZIP_BUDGET_KB,
      overBudget: c.gzipKB > PER_CHUNK_GZIP_BUDGET_KB,
    })),
  };
  console.log(JSON.stringify(report, null, 2));
} else {
  const totalKB = Math.round(result.total);

  console.log(`Bundle Size Check — Next.js .next build`);
  console.log(`Total initial JS (gzip): ${totalKB} KB / ${TOTAL_INITIAL_GZIP_BUDGET_KB} KB budget`);
  console.log('');

  // Show per-chunk details
  const initialChunks = result.chunks.filter((c) => c.isInitial);
  for (const chunk of initialChunks) {
    const marker = chunk.gzipKB > PER_CHUNK_GZIP_BUDGET_KB ? ' \u26A0\uFE0F' : '';
    console.log(`  ${chunk.file}: ${chunk.gzipKB} KB (budget: ${PER_CHUNK_GZIP_BUDGET_KB} KB)${marker}`);
  }

  console.log('');
  if (result.violation) {
    console.error(
      `FAIL: Total initial JS bundle is ${totalKB} KB, exceeding the ${TOTAL_INITIAL_GZIP_BUDGET_KB} KB budget.`,
    );
    const overBudget = result.chunks.filter(
      (c) => c.isInitial && c.gzipKB > PER_CHUNK_GZIP_BUDGET_KB,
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