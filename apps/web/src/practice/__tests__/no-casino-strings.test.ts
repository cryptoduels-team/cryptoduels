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
import { globSync } from 'glob';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const PRACTICE_SRC_ROOT = resolve(__dirname, '..');

function getPracticeProductionFiles(): string[] {
  return globSync('**/*.{ts,tsx}', {
    cwd: PRACTICE_SRC_ROOT,
    absolute: true,
    ignore: [
      '**/*.test.ts',
      '**/*.test.tsx',
      '**/__tests__/**',
    ],
  });
}

/**
 * Forbidden strings — monetary and casino terminology that must never appear
 * in the practice domain's production code.
 *
 * Case-insensitive check to catch typos and mixed casing.
 */
const FORBIDDEN_STRINGS: string[] = [
  'USDC',
  'txHash',
  'txhash',
  'entrada',
  'premio',
  'comisión',
  'comision',
  'apuesta',
  'casino',
  'gamble',
  'bet',
  'stake',
  'wagered',
  'wager',
];

describe('practice domain — no casino or money strings', () => {
  it('NCS.1 — production files contain no forbidden monetary strings', () => {
    const files = getPracticeProductionFiles();
    expect(files.length).toBeGreaterThan(0);

    const violations: string[] = [];

    for (const file of files) {
      const content = readFileSync(file, 'utf-8');
      const lines = content.split('\n');

      lines.forEach((line, idx) => {
        // Skip pure comment lines — they may document what is forbidden
        const trimmed = line.trim();
        if (trimmed.startsWith('//') || trimmed.startsWith('*') || trimmed.startsWith('/*')) {
          return;
        }

        for (const forbidden of FORBIDDEN_STRINGS) {
          if (line.toLowerCase().includes(forbidden.toLowerCase())) {
            violations.push(`${file}:${idx + 1} contains "${forbidden}" → ${trimmed}`);
          }
        }
      });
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
      expect(nonCommentLines, `USDC found in ${file}`).not.toContain('USDC');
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
