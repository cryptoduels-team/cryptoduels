/**
 * Invariant: every production component that calls `useReactTable` MUST opt out
 * of the React Compiler with a `'use no memo'` directive.
 *
 * Why: TanStack Table v8 is incompatible with the React Compiler (React Compiler
 * PR #31820 lists `@tanstack/react-table`). `useReactTable` returns a stable
 * `table` object whose methods (`getRowModel`, `getHeaderGroups`) read mutable
 * internal state — the compiler memoizes the render and the table silently stops
 * reacting to data/sorting/pagination changes in a production build. The compiler
 * does NOT run under Vitest, so a unit/RTL test cannot catch this; this static
 * invariant is the guard. `next.config.ts` has `reactCompiler: true`.
 *
 * If this fails: add `'use no memo'` as the first statement inside the component
 * function (see DataTable.tsx / TransactionList.tsx).
 *
 * Scope: this is a PRESENCE check (the directive string appears in the file),
 * not a syntactic-position check — it catches the common "directive entirely
 * missing" case, not a misplaced one. Test files (`.test.`/`.spec.`/`__tests__/`/
 * `test/`) are excluded.
 */

import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const SRC_DIR = path.resolve(import.meta.dirname, '../..');

function productionTsxFiles(): string[] {
  return readdirSync(SRC_DIR, { recursive: true, encoding: 'utf8' })
    .filter(
      (f) =>
        f.endsWith('.tsx') &&
        !f.includes('.test.') &&
        !f.includes('.spec.') &&
        !f.includes('__tests__') &&
        !f.includes(`${path.sep}test${path.sep}`),
    )
    .map((f) => path.join(SRC_DIR, f));
}

function usesReactTable(src: string): boolean {
  return src.includes('useReactTable') && src.includes('@tanstack/react-table');
}

function hasNoMemoDirective(src: string): boolean {
  return src.includes("'use no memo'") || src.includes('"use no memo"');
}

describe('React Compiler opt-out for TanStack Table (PR #31820)', () => {
  it('every production component using useReactTable declares "use no memo"', () => {
    const offenders = productionTsxFiles()
      .filter((file) => {
        const src = readFileSync(file, 'utf8');
        return usesReactTable(src) && !hasNoMemoDirective(src);
      })
      .map((file) => path.relative(SRC_DIR, file));

    expect(offenders).toEqual([]);
  });
});
