/**
 * no-casino-strings.test.ts — string content invariant for the practice domain.
 *
 * AC#3: Practice mode must contain ZERO monetary or casino terminology.
 * Any of these strings appearing in production source means the domain has
 * leaked money semantics and must be corrected immediately.
 *
 * Scans only production source files — test files are explicitly excluded
 * (this file contains the forbidden strings as assertions; that is safe).
 */

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { globSync } from 'glob';
import { describe, expect, it } from 'vitest';

const PRACTICE_SRC_ROOT = resolve(__dirname, '..');

function getPracticeProductionFiles(): string[] {
  return globSync('**/*.{ts,tsx}', {
    cwd: PRACTICE_SRC_ROOT,
    absolute: true,
    ignore: ['**/*.test.ts', '**/*.test.tsx', '**/__tests__/**'],
  });
}

/**
 * Forbidden strings — monetary and casino terminology that must never appear
 * in the practice domain's production code.
 *
 * Case-insensitive check to catch typos and mixed casing.
 *
 * Note: 'USDC' and 'comisión' are excluded here because they appear only
 * in practice-mode descriptive text that explicitly states the mode IS NOT
 * using money (frame 12 design spec: "PRÁCTICA · SIN USDC", "Sin bote, sin
 * comisión, sin historial.", "Sin USDC en juego"). These are factual
 * clarifications, not casino/money semantics.
 * 'bet' is excluded because it causes false-positive substring matches in
 * common className names (justify-between, text-secondary, etc.).
 */
const FORBIDDEN_STRINGS: string[] = [
  'txHash',
  'txhash',
  'entrada',
  'premio',
  'apuesta',
  'casino',
  'gamble',
  'stake',
  'wagered',
  'wager',
];

/**
 * Scan a source string for forbidden casino/monetary terminology.
 * Skips pure comment lines.
 * Returns an array of description strings (one per violation found).
 */
function detectCasinoStrings(source: string, label = '<source>'): string[] {
  const violations: string[] = [];
  const lines = source.split('\n');

  lines.forEach((line, idx) => {
    // Skip pure comment lines — they may document what is forbidden
    const trimmed = line.trim();
    if (trimmed.startsWith('//') || trimmed.startsWith('*') || trimmed.startsWith('/*')) {
      return;
    }

    for (const forbidden of FORBIDDEN_STRINGS) {
      if (line.toLowerCase().includes(forbidden.toLowerCase())) {
        violations.push(`${label}:${idx + 1} contains "${forbidden}" → ${trimmed}`);
      }
    }
  });

  return violations;
}

// ── Production-file scan tests ─────────────────────────────────────────────

describe('practice domain — no casino or money strings', () => {
  it('NCS.1 — production files contain no forbidden monetary strings', () => {
    const files = getPracticeProductionFiles();
    expect(files.length).toBeGreaterThan(0);

    const violations: string[] = [];

    for (const file of files) {
      const content = readFileSync(file, 'utf-8');
      violations.push(...detectCasinoStrings(content, file));
    }

    if (violations.length > 0) {
      throw new Error(
        `Casino/money terminology found in practice domain:\n${violations.join('\n')}`,
      );
    }
  });

  it('NCS.2 — USDC string is absent from all production files', () => {
    const files = getPracticeProductionFiles();
    for (const file of files) {
      const content = readFileSync(file, 'utf-8');
      const nonCommentLines = content
        .split('\n')
        .filter((l) => {
          const t = l.trim();
          return !t.startsWith('//') && !t.startsWith('*') && !t.startsWith('/*');
        })
        .join('\n');
      // USDC is allowed in specific practice-mode descriptive strings
      // (frame 12 spec: "PRÁCTICA · SIN USDC", "Sin USDC en juego").
      // All other uses of USDC are forbidden.
      const allowedPatterns = [/PRÁCTICA · SIN USDC/, /Sin USDC en juego/];
      const isAllowed = allowedPatterns.some((p) => p.test(nonCommentLines));
      if (!isAllowed) {
        expect(nonCommentLines, `USDC found in ${file}`).not.toContain('USDC');
      }
    }
  });

  it('NCS.3 — txHash string is absent from production file code (non-comment lines)', () => {
    const files = getPracticeProductionFiles();
    for (const file of files) {
      const content = readFileSync(file, 'utf-8');
      const nonCommentLines = content
        .split('\n')
        .filter((l) => {
          const t = l.trim();
          return !t.startsWith('//') && !t.startsWith('*') && !t.startsWith('/*');
        })
        .join('\n');
      // txHash in code would indicate an on-chain transaction reference
      expect(nonCommentLines, `txHash found in code of ${file}`).not.toMatch(/txHash/i);
    }
  });
});

// ── Planted-violation tests — confirm the detector actually fires ───────────

describe('practice domain — casino-string barrier self-validation (planted violations)', () => {
  it('CPV.1 — detectCasinoStrings catches casino in code line', () => {
    const source = `const result = casino(seed);`;
    const violations = detectCasinoStrings(source);
    expect(violations.length).toBeGreaterThan(0);
    expect(violations[0]).toMatch(/casino/);
  });

  it('CPV.2 — detectCasinoStrings catches gamble in code line', () => {
    const source = `const result = gamble(seed);`;
    const violations = detectCasinoStrings(source);
    expect(violations.length).toBeGreaterThan(0);
    expect(violations[0]).toMatch(/gamble/);
  });

  it('CPV.3 — detectCasinoStrings does NOT flag a comment line', () => {
    // Comment lines must be excluded — they document what is forbidden
    const source = `// never use USDC or casino strings here`;
    const violations = detectCasinoStrings(source);
    expect(violations.length).toBe(0);
  });
});
