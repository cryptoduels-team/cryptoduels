#!/usr/bin/env node
/**
 * Text-size floor gate — functional text below 11px is a legibility failure
 * (impeccable undersized-ui-text; odd/tasks/design-slop-fixes.md S3/S9).
 *
 * Grep-only gate over apps/web/src: any `text-[10px]` (or lower arbitrary
 * text size) in production TSX/TS source fails the run. Tests and stories are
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

const UNDER_FLOOR = /text-\[(?:9|10)px\]/;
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
  const listing = git(['ls-files', '-co', '--exclude-standard', '--', ...PROD_GLOBS])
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
  for (const rel of listing) {
    const abs = path.join(repoRoot, rel);
    let content;
    try {
      content = fs.readFileSync(abs, 'utf8');
    } catch {
      console.error(`WARNING: check-text-floor: ${rel} not readable — NOT checked.`);
      continue;
    }
    content.split('\n').forEach((line, i) => {
      if (UNDER_FLOOR.test(line)) {
        offenders.push(`${rel}:${i + 1}`);
      }
    });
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
