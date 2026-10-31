#!/usr/bin/env node
/**
 * Design-token gate (Check A: drift + Check B: usage).
 *
 * Why: 175 class usages in the React source reference pen colour names that
 * Tailwind v4 never declares, so they compile to silent no-ops. This script
 * detects every missing declaration so the generator can fix them.
 */
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkDrift, checkUsage } from './gen-tokens.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '../..');

// --- Check A: drift ---
try {
  checkDrift(root);
} catch (err) {
  console.error(`Check A — drift FAILED: ${err.message}`);
  console.error('Run node scripts/design/gen-tokens.mjs to regenerate.');
  process.exit(1);
}

// --- Check B: usage ---
const { violations, declaredCount } = checkUsage(root);

if (violations.length > 0) {
  const grouped = new Map();
  for (const v of violations) {
    const byFile = grouped.get(v.file) ?? [];
    byFile.push(v);
    grouped.set(v.file, byFile);
  }
  console.error(`Check B — usage FAILED: ${violations.length} violation(s)`);
  for (const [file, lines] of grouped) {
    console.error(`  ${file}:`);
    for (const l of lines.sort((a, b) => a.line - b.line)) {
      console.error(`    line ${l.line}: ${l.clazz}`);
    }
  }
  console.error('Run node scripts/design/gen-tokens.mjs to fix.');
  process.exit(1);
}

console.log(`token contract OK: ${declaredCount} color tokens declared, 0 violations`);
process.exit(0);
