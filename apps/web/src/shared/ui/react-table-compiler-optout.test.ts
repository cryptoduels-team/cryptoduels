/**
 * Invariant: TanStack Table v9 is now React Compiler compatible — no component
 * that uses @tanstack/react-table should opt out with a 'use no memo' directive.
 *
 * Why: TanStack Table v9 (stockFeatures + useTable) uses TanStack Store atoms
 * instead of mutable internal state. The table instance is reactive and compatible
 * with the React Compiler's automatic memoization (React Compiler PR #44810).
 * The `'use no memo'` directive was needed for v8 (PR #31820) but is no longer
 * required.
 *
 * If this test fails: remove 'use no memo' from the component using TanStack
 * Table (see DataTable.tsx / TransactionList.tsx) and remove the associated
 * eslint-disable comment.
 *
 * Scope: this is a PRESENCE check (the directive string appears in the file),
 * not a syntactic-position check. Test files (.test./.spec./__tests__//test/)
 * are excluded.
 */

import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const SRC_DIR = path.resolve(import.meta.dirname, '../..');

function productionTsxFiles(): string[] {
  return readdirSync(SRC_DIR, { recursive: true, encoding: 'utf8' }).flatMap((f) =>
    f.endsWith('.tsx') &&
    !f.includes('.test.') &&
    !f.includes('.spec.') &&
    !f.includes('__tests__') &&
    !f.includes(`${path.sep}test${path.sep}`)
      ? [path.join(SRC_DIR, f)]
      : [],
  );
}

function usesReactTable(src: string): boolean {
  return src.includes('@tanstack/react-table') && !src.includes('useLegacyTable');
}

function hasNoMemoDirective(src: string): boolean {
  return src.includes("'use no memo'") || src.includes('"use no memo"');
}

describe('React Compiler compatibility for TanStack Table v9', () => {
  it('no production component using TanStack Table declares "use no memo"', () => {
    const offenders = productionTsxFiles().flatMap((file) => {
      const src = readFileSync(file, 'utf8');
      return usesReactTable(src) && hasNoMemoDirective(src) ? [path.relative(SRC_DIR, file)] : [];
    });

    expect(offenders).toEqual([]);
  });
});
