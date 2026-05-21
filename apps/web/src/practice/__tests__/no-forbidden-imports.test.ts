/**
 * no-forbidden-imports.test.ts — static import boundary invariant.
 *
 * AC#6: practice domain MUST NOT import from wallet/, worker/, contracts/,
 * shared/lib/ws, wagmi, viem, or WebSocket. This is the client-only boundary.
 *
 * Scans only production source files (excludes *.test.ts and __tests__/).
 * The test file itself lists forbidden strings — that's intentional and safe
 * because this scan explicitly excludes test files from the glob.
 */

import { readFileSync } from 'node:fs';
import { globSync } from 'glob';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const PRACTICE_SRC_ROOT = resolve(__dirname, '..');

/** Glob returns only production .ts files — no test files, no __tests__ dir. */
function getPracticeProductionFiles(): string[] {
  return globSync('**/*.ts', {
    cwd: PRACTICE_SRC_ROOT,
    absolute: true,
    ignore: [
      '**/*.test.ts',
      '**/*.test.tsx',
      '**/__tests__/**',
    ],
  });
}

/** Patterns that must NOT appear in practice production source files. */
const FORBIDDEN_IMPORT_PATTERNS: RegExp[] = [
  /from ['"].*?wagmi.*?['"]/,
  /from ['"].*?viem.*?['"]/,
  /from ['"].*?wallet\/.*?['"]/,
  /from ['"].*?worker\/.*?['"]/,
  /from ['"].*?contracts\/.*?['"]/,
  /from ['"].*?shared\/lib\/ws.*?['"]/,
  // Match WebSocket as actual code (not inside a comment line)
  /^(?!\s*[\/*]).*\bnew WebSocket\b/,
  /^import\b.*\bWebSocket\b/,
];

describe('practice domain — no forbidden imports', () => {
  it('FBI.1 — no wagmi imports in production files', () => {
    const files = getPracticeProductionFiles();
    expect(files.length).toBeGreaterThan(0);

    const violations: string[] = [];
    for (const file of files) {
      const content = readFileSync(file, 'utf-8');
      const lines = content.split('\n');
      lines.forEach((line, idx) => {
        if (FORBIDDEN_IMPORT_PATTERNS.some((p) => p.test(line))) {
          violations.push(`${file}:${idx + 1} → ${line.trim()}`);
        }
      });
    }

    if (violations.length > 0) {
      throw new Error(
        `Forbidden imports found in practice domain:\n${violations.join('\n')}`,
      );
    }
  });

  it('FBI.2 — no viem imports in production files', () => {
    const files = getPracticeProductionFiles();
    const viemPattern = /from ['"].*?viem.*?['"]/;

    for (const file of files) {
      const content = readFileSync(file, 'utf-8');
      expect(content, `viem import found in ${file}`).not.toMatch(viemPattern);
    }
  });

  it('FBI.3 — no wallet/ or worker/ path imports in production files', () => {
    const files = getPracticeProductionFiles();
    const pathPatterns = [
      /from ['"].*?@\/wallet\//,
      /from ['"].*?@\/worker\//,
      /from ['"].*?@\/contracts\//,
      /from ['"].*?@\/shared\/lib\/ws/,
    ];

    for (const file of files) {
      const content = readFileSync(file, 'utf-8');
      for (const pattern of pathPatterns) {
        expect(content, `Forbidden path import in ${file}: ${pattern}`).not.toMatch(pattern);
      }
    }
  });

  it('FBI.4 — no WebSocket constructor or import in production files', () => {
    const files = getPracticeProductionFiles();
    // Match code-level WebSocket usage: new WebSocket() or import ... WebSocket
    // Excludes lines that are pure comments (start with optional whitespace then // or *)
    const wsCodePattern = /^(?!\s*[/*]).*\bnew WebSocket\b|^import\b.*\bWebSocket\b/m;

    for (const file of files) {
      const content = readFileSync(file, 'utf-8');
      expect(content, `WebSocket usage found in ${file}`).not.toMatch(wsCodePattern);
    }
  });
});
