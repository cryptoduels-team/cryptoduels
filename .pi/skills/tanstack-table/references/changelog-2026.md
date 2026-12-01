# TanStack Table — Row Model & Release Notes (9.2.x–9.3.1)

Referenciado desde `SKILL.md` § Features Pattern (notas) y § Verificación. El pin de
versión y el resumen de una línea viven en `SKILL.md`; aquí está el detalle
`[verified]` con sus fuentes primarias.

## Row Model Behavioral Notes (9.2.x)

- **9.2.3:** hierarchical filtered `flatRows` are now parent-first in both filtering
  modes; grouped and downstream worker `flatRows` emit parent-first preorder; filter
  metadata is preserved on cloned rows; nested data round-trips correctly through
  worker-backed row models ([#6568](https://github.com/TanStack/table/pull/6568),
  [#6576](https://github.com/TanStack/table/pull/6576)). Relevant when rendering
  tree/grouped tables from `getFlatRowModel()` order.
- **9.2.4:** stale worker results can no longer crash the table — missing core rows
  are skipped when rebuilding a worker row-model payload
  ([#6561](https://github.com/TanStack/table/pull/6561)). Only matters if CryptoDuels
  adopts worker-backed row models; current server-side `manual*` tables are unaffected.

## Tree-Shaking Improvements (9.2.8 + 9.3.1)

- **9.2.8** ([#6623](https://github.com/TanStack/table/pull/6623)): importing one
  built-in `filterFn_*`, `sortFn_*`, or `aggregationFn_*` now bundles only that
  function instead of its whole module. Core row model, header building, and
  filtered/sorted/grouped row models no longer import code from features a table
  doesn't register — minimal table is ~0.6 kB (brotli) smaller. Added
  `table.autoResetSorting()`. Devtools Features panel now shows measured
  minified+brotli sizes.
- **9.3.1** ([#6626](https://github.com/TanStack/table/pull/6626)): core no longer
  bundles column ordering, column pinning, or row expanding code used for
  leaf/header/display order — minimal table ~0.27 kB (brotli) smaller. Features no
  longer bundle code from other features a table doesn't register (column
  sizing/ordering/cell selection without pinning/visibility, pinning without
  visibility, row pinning without expanding, paginated model without expanding,
  faceted unique/min/max without global filtering). Memoized row/column/header/cell
  APIs allocate less (no unnecessary `onAfterUpdate` wrapper). Devtools sizes
  regenerated.
- **9.2.6** ([#6611](https://github.com/TanStack/table/pull/6611)): Intent skills
  refactored into smaller entry points. If using
  `pnpm dlx @tanstack/intent@latest install`, replace retired feature/composition IDs
  with their owning entry points.
- **9.3.1** ([#6620](https://github.com/TanStack/table/pull/6620)): `.d.ts` fix for
  TS2883 (inferred types not portable).

## Verification snapshots

> Actualizado 2026-11-30: `@tanstack/react-table` y `@tanstack/table-core` **9.3.1** siguen siendo el `latest` publicado
> (2026-10-12) y coinciden con el proyecto (`^9.3.1`). La release 9.3.2 (2026-11-14) solo publica
> `@tanstack/react-table-devtools` y los adapters svelte/solid/angular/ember — sin cambios en
> react-table/table-core [verified] https://registry.npmjs.org/@tanstack/react-table +
> https://github.com/TanStack/table/releases +
> https://raw.githubusercontent.com/TanStack/table/main/packages/react-table/CHANGELOG.md

> Verificado 2026-11-30 — @tanstack/react-table 9.3.1 (tree-shaking 9.2.8 #6623 +
> 9.3.1 #6626; .d.ts TS2883 fix #6620; Intent skills refactor 9.2.6 #6611;
> parent-first hierarchical/grouped `flatRows` + filter-metadata preservation +
> nested-data round-trip 9.2.3 #6568 #6576; stale worker row-model crash fix 9.2.4
> #6561; AppTable context refresh under compiler cache 9.3.1 #6631);
> @tanstack/react-virtual `^3.14.26` (virtual-core 3.19.11 — ResizeObserver loop fix,
> viewport hold on shrink, scrollToIndex from live measurements); v9 natively React
> Compiler compatible (TanStack Store), ESM-only + ES2022 target, useReactTable →
> useTable, mandatory `tableFeatures()`, `sortingFn` → `sortFn`, `left`/`right` →
> `start`/`end` pinning, columnSizing/columnResizing split,
> `filterFns`/`sortFns`/`aggregationFns` registries deprecated in favour of individual
> `*Fn_*` imports, `useLegacyTable` a temporary shim, TanStack Intent
> `pnpm dlx @tanstack/intent@latest install` (v9+).