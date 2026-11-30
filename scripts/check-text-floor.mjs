#!/usr/bin/env node
/**
 * Text-size floor gate — functional text below 11px is a legibility failure
 * (impeccable undersized-ui-text; odd/tasks/design-slop-fixes.md S3/S9).
 *
 * Grep-only gate over apps/web/src: any text-[Npx|Nrem] arbitrary size below
 * 11px in production TSX/TS source fails the run. Tests and stories are
 * exempt (design fixtures legitimately probe small text). The runtime half of
 * the contract lives in apps/web/src/design/text-floor.test.ts; this gate
 * catches it without running vitest (pre-push cost, ci:local stage).
 *
 * Exit 1 when a violation exists, 0 otherwise — including on zero files
 * (apps/web missing is a setup error, not a pass, and fails loudly).
 */

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export const UNDER_FLOOR = /text-\[\d+(?:\.\d+)?(?:rem|px)(?:\/[^"]*)?\]/;
export const PX_REM_FLOOR_PX = 11;

/** Extract the numeric size of a text-[Npx|Nrem] arbitrary value in px. */
export function underFloor(match) {
  const slash = match.indexOf('/');
  const core = slash === -1 ? match.slice(6, -1) : match.slice(6, slash);
  const value = parseFloat(core);
  // 1rem = 16px under the repo's root font-size (no html font-size override in
  // base.css — verified at S1 review time).
  const px = core.endsWith('rem') ? value * 16 : value;
  return px < PX_REM_FLOOR_PX;
}
const PROD_GLOBS = ['apps/web/src/**'];

const EXEMPT = [/\.test\.|\.stories\.|\.d\.ts$/, /[\\/]coverage[\\/]/];

function isExempt(rel) {
  return EXEMPT.some((re) => re.test(rel));
}

function git(args) {
  // execFileSync, no shell: repo convention (check-comments.mjs).
  return execFileSync('git', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
}

function main() {
  const repoRoot = git(['rev-parse', '--show-toplevel']).trim();
  const listing = git([
    '-c',
    'core.quotepath=off',
    'ls-files',
    '-co',
    '--exclude-standard',
    '--',
    ...PROD_GLOBS,
  ])
    .split('\n')
    .map((s) => s.trim())
    .filter(Boolean)
    // Deleted-in-tree files still come from the index via -c; they have no
    // bytes to measure and the deletion is the fix, not a violation.
    .filter((rel) => !isExempt(rel) && /\.(ts|tsx)$/.test(rel))
    .filter((rel) => fs.existsSync(path.join(repoRoot, rel)));

  if (listing.length === 0) {
    console.error(
      'check-text-floor: no production files found under apps/web/src — setup error, not a pass.',
    );
    process.exit(1);
  }

  const offenders = [];
  let unreadable = 0;
  for (const rel of listing) {
    const abs = path.join(repoRoot, rel);
    let content;
    try {
      content = fs.readFileSync(abs, 'utf8');
    } catch {
      // Fail-closed like check-comments.mjs: a gate that skipped a file must
      // not look green (a transient AV/editor lock is not a pass condition).
      console.error(`check-text-floor: ${rel} not readable — run failed.`);
      unreadable += 1;
      continue;
    }
    content.split('\n').forEach((line, i) => {
      const match = UNDER_FLOOR.exec(line);
      if (match && underFloor(match[0])) {
        offenders.push(`${rel}:${i + 1}`);
      }
    });
  }

  if (unreadable > 0) {
    console.error(
      `check-text-floor: ${unreadable} file(s) unreadable — not measured, failing closed.`,
    );
    process.exit(1);
  }

  if (offenders.length > 0) {
    console.error('Text-size floor exceeded (functional text below 11px):');
    for (const off of offenders) console.error(`  ${off}`);
    console.error(
      'Fix: raise the token to text-[11px] or, if it labels a heading, delete the label (unslop-ui U1 / impeccable kicker ban).',
    );
    process.exit(1);
  }
}

// Run only when invoked directly, not when imported by the test file
// (repo convention: check-file-size.mjs / check-comments.mjs).
const entryHref = process.argv[1] ? pathToFileURL(process.argv[1]).href : '';
if (import.meta.url === entryHref) {
  main();
}
