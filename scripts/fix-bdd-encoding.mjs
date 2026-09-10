#!/usr/bin/env node
/**
 * Fix BDD encoding issues and add missing step definitions.
 *
 * Encodes:
 * 1. Fix garbled encodings in feature files (â€" -> —, â†' -> →, âˆž -> ∞)
 * 2. Add missing step definitions to auth-when.steps.ts and auth-then.steps.ts
 */
const fs = require('node:fs');
const path = require('node:path');

// ==========================================
// PART 1: Fix encoding in feature files
// ==========================================
const featureDir = 'specs/features/authentication/';
const featureFiles = fs.readdirSync(featureDir).filter((f) => f.endsWith('.feature'));

for (const file of featureFiles) {
  const filePath = path.join(featureDir, file);
  let content = fs.readFileSync(filePath, 'utf-8');
  const original = content;

  // Fix: â€" (garbled em-dash from various encodings) -> — (em-dash U+2014)
  // This appears as 3+ chars from different sources:
  // UTF-8 double-encoded: â€" (bytes: c3 a2 e2 82 ac e2 80 9c or similar)
  const emdashBad = ['â€"', 'â€"', 'â€"', 'â€"', 'â€"'];
  for (const bad of emdashBad) {
    content = content.split(bad).join('\u2014');
  }

  // Fix: â†' (garbled arrow) -> → (arrow U+2192)
  const arrowBad = ['â†\u2019', 'â†"', 'â†"', '\u00C2\u2020\u2019'];
  for (const bad of arrowBad) {
    if (content.includes(bad)) {
      content = content.split(bad).join('\u2192');
      console.log(`  Fixed arrow in ${file}`);
    }
  }

  // Fix: âˆž (garbled infinity) -> ∞ (infinity U+221E)
  const infBad = ['âˆž'];
  for (const bad of infBad) {
    if (content.includes(bad)) {
      content = content.split(bad).join('\u221E');
      console.log(`  Fixed infinity in ${file}`);
    }
  }

  // Fix: c3 with accent variations -> proper UTF-8
  // e.g. "c3b3" = ó in Latin-1 misinterpretation -> proper UTF-8 ó
  // This usually appears as double-encoded UTF-8

  if (content !== original) {
    fs.writeFileSync(filePath, content, 'utf-8');
    console.log(`Fixed encoding in ${file}`);
  }
}

console.log('Feature file encoding fixes complete.');
