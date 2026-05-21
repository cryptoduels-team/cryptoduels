/**
 * no-forbidden-imports.test.ts — static import boundary invariant.
 *
 * AC#6: practice domain MUST NOT import from wallet/, worker/, contracts/,
 * shared/lib/ws, wagmi, viem, or WebSocket. This is the client-only boundary.
 *
 * Scans only production source files (excludes *.test.ts/tsx and __tests__/).
 * The test file itself lists forbidden strings — that is intentional and safe
 * because this scan explicitly excludes test files from the glob.
 *
 * Coverage: static imports, side-effect imports, and dynamic imports().
 */

import { readFileSync } from 'node:fs';
import { globSync } from 'glob';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const PRACTICE_SRC_ROOT = resolve(__dirname, '..');

/**
 * Glob returns only production .ts/.tsx files — no test files, no __tests__ dir.
 * Includes .tsx so the barrier covers PR 3 UI components as soon as they land.
 */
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
 * Forbidden module substrings. Any import matching one of these paths must
 * never appear in practice domain production code.
 */
const FORBIDDEN_MODULE_SUBSTRINGS: string[] = [
  'wagmi',
  'viem',
  '@/wallet/',
  '@/worker/',
  '@/contracts/',
  '@/shared/lib/ws',
];

/**
 * Build a set of RegExp patterns that cover all three import forms for a given
 * forbidden module substring:
 *  1. Static:      import ... from 'module'  /  import type ... from 'module'
 *  2. Side-effect: import 'module'
 *  3. Dynamic:     import('module')
 */
function buildPatternsForModule(moduleSubstring: string): RegExp[] {
  // Escape special regex chars in the substring (mainly '/' and '@')
  const escaped = moduleSubstring.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return [
    // Static / type import
    new RegExp(`from\\s+['"][^'"]*${escaped}[^'"]*['"]`),
    // Side-effect import
    new RegExp(`import\\s+['"][^'"]*${escaped}[^'"]*['"]`),
    // Dynamic import()
    new RegExp(`import\\s*\\(\\s*['"][^'"]*${escaped}[^'"]*['"]\\s*\\)`),
  ];
}

/** All forbidden patterns derived from the module list. */
const FORBIDDEN_IMPORT_PATTERNS: Array<{ module: string; pattern: RegExp }> =
  FORBIDDEN_MODULE_SUBSTRINGS.flatMap((mod) =>
    buildPatternsForModule(mod).map((pattern) => ({ module: mod, pattern })),
  );

/**
 * Scan a source string for any forbidden import pattern.
 * Returns an array of description strings (one per violation found).
 * Skips pure comment lines.
 */
export function detectForbiddenImports(source: string, label = '<source>'): string[] {
  const violations: string[] = [];
  const lines = source.split('\n');
  lines.forEach((line, idx) => {
    const trimmed = line.trim();
    // Skip lines that are entirely comments
    if (trimmed.startsWith('//') || trimmed.startsWith('*') || trimmed.startsWith('/*')) {
      return;
    }
    for (const { module: mod, pattern } of FORBIDDEN_IMPORT_PATTERNS) {
      if (pattern.test(line)) {
        violations.push(`${label}:${idx + 1} [${mod}] → ${trimmed}`);
      }
    }
  });
  return violations;
}

// ── WebSocket patterns (kept separate — not a module path, but a constructor / type) ──

const WS_PATTERNS: RegExp[] = [
  // Code-level: new WebSocket(...) — not inside a comment
  /^(?!\s*[/*]).*\bnew WebSocket\b/,
  // Import of WebSocket type/value
  /^import\b.*\bWebSocket\b/,
];

function detectWebSocketUsage(source: string, label = '<source>'): string[] {
  const violations: string[] = [];
  const lines = source.split('\n');
  lines.forEach((line, idx) => {
    const trimmed = line.trim();
    if (trimmed.startsWith('//') || trimmed.startsWith('*') || trimmed.startsWith('/*')) {
      return;
    }
    if (WS_PATTERNS.some((p) => p.test(line))) {
      violations.push(`${label}:${idx + 1} [WebSocket] → ${trimmed}`);
    }
  });
  return violations;
}

// ── Production-file scan tests ─────────────────────────────────────────────

describe('practice domain — no forbidden imports', () => {
  it('FBI.1 — no wagmi imports in production files (static, side-effect, dynamic)', () => {
    const files = getPracticeProductionFiles();
    expect(files.length).toBeGreaterThan(0);

    const allViolations: string[] = [];
    for (const file of files) {
      const content = readFileSync(file, 'utf-8');
      allViolations.push(...detectForbiddenImports(content, file));
    }

    if (allViolations.length > 0) {
      throw new Error(
        `Forbidden imports found in practice domain:\n${allViolations.join('\n')}`,
      );
    }
  });

  it('FBI.2 — no viem imports in production files', () => {
    const files = getPracticeProductionFiles();
    const viemPatterns = buildPatternsForModule('viem');

    for (const file of files) {
      const content = readFileSync(file, 'utf-8');
      for (const pattern of viemPatterns) {
        expect(content, `viem import found in ${file}`).not.toMatch(pattern);
      }
    }
  });

  it('FBI.3 — no wallet/ or worker/ path imports in production files', () => {
    const files = getPracticeProductionFiles();
    const pathModules = ['@/wallet/', '@/worker/', '@/contracts/', '@/shared/lib/ws'];

    for (const file of files) {
      const content = readFileSync(file, 'utf-8');
      for (const mod of pathModules) {
        for (const pattern of buildPatternsForModule(mod)) {
          expect(content, `Forbidden path import [${mod}] in ${file}`).not.toMatch(pattern);
        }
      }
    }
  });

  it('FBI.4 — no WebSocket constructor or import in production files', () => {
    const files = getPracticeProductionFiles();
    const wsCodePattern = /^(?!\s*[/*]).*\bnew WebSocket\b|^import\b.*\bWebSocket\b/m;

    for (const file of files) {
      const content = readFileSync(file, 'utf-8');
      expect(content, `WebSocket usage found in ${file}`).not.toMatch(wsCodePattern);
    }
  });
});

// ── Planted-violation tests — confirm the detector actually fires ───────────

describe('practice domain — import barrier self-validation (planted violations)', () => {
  it('PV.1 — detectForbiddenImports catches a static wagmi import', () => {
    const source = `import { useAccount } from 'wagmi';`;
    const violations = detectForbiddenImports(source);
    expect(violations.length).toBeGreaterThan(0);
    expect(violations[0]).toMatch(/wagmi/);
  });

  it('PV.2 — detectForbiddenImports catches a side-effect wagmi import', () => {
    const source = `import 'wagmi';`;
    const violations = detectForbiddenImports(source);
    expect(violations.length).toBeGreaterThan(0);
    expect(violations[0]).toMatch(/wagmi/);
  });

  it('PV.3 — detectForbiddenImports catches a dynamic wagmi import', () => {
    const source = `const mod = await import('wagmi');`;
    const violations = detectForbiddenImports(source);
    expect(violations.length).toBeGreaterThan(0);
    expect(violations[0]).toMatch(/wagmi/);
  });

  it('PV.4 — detectForbiddenImports does NOT flag a comment line', () => {
    const source = `// import { useAccount } from 'wagmi'`;
    const violations = detectForbiddenImports(source);
    expect(violations.length).toBe(0);
  });

  it('PV.5 — detectWebSocketUsage catches new WebSocket() usage', () => {
    const source = `const ws = new WebSocket('wss://example.com');`;
    const violations = detectWebSocketUsage(source);
    expect(violations.length).toBeGreaterThan(0);
    expect(violations[0]).toMatch(/WebSocket/);
  });
});
