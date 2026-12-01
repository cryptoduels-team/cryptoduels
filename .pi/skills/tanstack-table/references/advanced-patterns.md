# TanStack Table — Advanced Patterns Reference

## Virtualization: Dynamic Height (v3.13+)

When rows have variable height (e.g. multi-line text), use `measureElement` instead of a fixed `estimateSize`.

**Key requirement:** `data-index` attribute on each row + `ref={rowVirtualizer.measureElement}` direct (not callback).

```tsx
const rowVirtualizer = useVirtualizer({
  count: rows.length,
  getScrollElement: () => parentRef.current,
  estimateSize: () => 60,             // estimate the MAXIMUM possible size
  measureElement: (el) => el.getBoundingClientRect().height,
  overscan: 5,
})

// Container: contain strict + overflowAnchor none
<div ref={parentRef} className="h-[600px] overflow-auto"
     style={{ contain: 'strict', overflowAnchor: 'none' }}>
  <div style={{ height: `${rowVirtualizer.getTotalSize()}px`, position: 'relative' }}>
    {rowVirtualizer.getVirtualItems().map((vRow) => {
      const row = rows[vRow.index]
      return (
        <div
          key={row.id}
          data-index={vRow.index}                    // REQUIRED for measureElement
          ref={rowVirtualizer.measureElement}        // direct ref, not callback
          className="absolute top-0 left-0 w-full"
          style={{ transform: `translateY(${vRow.start}px)` }}
        >
          {row.getVisibleCells().map((cell) => (
            <div key={cell.id} className="flex-1 px-3 py-2">
              {flexRender(cell.column.columnDef.cell, cell.getContext())}
            </div>
          ))}
        </div>
      )
    })}
  </div>
</div>
```

**v3.13.13 fix:** `getTotalSize()` auto-updates when `count` changes — critical for filtered lists.
**v3.13.8 regression:** `scrollToIndex` with dynamic-size items may not scroll fully to bottom. Use v3.13.13+.

---

## Column Pinning — Full Sticky Implementation

Full `getCommonPinningStyles` helper including shadow cues for the start/end boundaries. v9 renamed the vocabulary (`start`/`end`, no deprecated aliases), so `column.getIsPinned()` returns `'start' | 'end' | false`:

```typescript
import type { Column, CSSProperties } from '@tanstack/react-table'

export const getCommonPinningStyles = (column: Column<unknown>): CSSProperties => {
  const isPinned = column.getIsPinned()
  const isLastStartPinned = isPinned === 'start' && column.getIsLastColumn('start')
  const isFirstEndPinned = isPinned === 'end' && column.getIsFirstColumn('end')

  return {
    boxShadow: isLastStartPinned
      ? '-4px 0 4px -4px hsl(var(--border)) inset'
      : isFirstEndPinned
        ? '4px 0 4px -4px hsl(var(--border)) inset'
        : undefined,
    left: isPinned === 'start' ? `${column.getStart('start')}px` : undefined,
    right: isPinned === 'end' ? `${column.getAfter('end')}px` : undefined,
    position: isPinned ? 'sticky' : 'relative',
    zIndex: isPinned ? 1 : 0,
    width: column.getSize(),
    opacity: isPinned ? 0.95 : 1,
    background: isPinned ? 'hsl(var(--background))' : undefined,
  }
}
```

Apply to both `<TableHead>` and `<TableCell>` via `style={getCommonPinningStyles(header.column)}`.

Table setup:
```typescript
const features = tableFeatures({ columnPinningFeature })

const table = useTable({
  features,
  initialState: {
    columnPinning: { start: ['game'], end: ['tx'] },
  },
})
```

> Note: requires `border-collapse: separate` on the `<table>` element for sticky + borders to work.

---

## Column Resizing — Performant CSS Variables Pattern

Sizes are calculated once per update and distributed as CSS vars; each cell then reads a var instead of calling `column.getSize()` during the drag.

**React Compiler (this repo):** the object is built inline, not in `useMemo` — the compiler memoizes it and `useMemo`/`useCallback` are rejected by lint. Sources: [React Compiler guide](https://tanstack.com/table/latest/docs/framework/react/guide/react-compiler#can-i-remove-usememo-and-usecallback).

```typescript
// 1. Build all column sizes as CSS variables — recomputed when sizing state changes,
//    memoized by the React Compiler (no useMemo in apps/web).
const state = table.state // or a Subscribe over columnResizing/columnSizing
const columnSizeVars: Record<string, number> = {}
for (const header of table.getFlatHeaders()) {
  columnSizeVars[`--header-${header.id}-size`] = header.getSize()
  columnSizeVars[`--col-${header.column.id}-size`] = header.column.getSize()
}

// 2. Apply to the outermost wrapper
<div style={{ ...columnSizeVars, width: table.getTotalSize() }}>

// 3. Each header: width from CSS var (no getSize() call per cell)
<div style={{ width: `calc(var(--header-${header.id}-size) * 1px)` }}>

// 4. Each data cell:
<div style={{ width: `calc(var(--col-${cell.column.id}-size) * 1px)` }}>
```

**Body split.** During an active drag the body must not re-render per frame. In v8 that was `React.memo(TableBody, prev.data === next.data)`; in v9 a body whose only prop is the stable core `table` can be skipped by the compiler, so give it an explicit `Subscribe` over the sizing slice instead:

```tsx
function TableBody({ table }: { table: CoreTable<typeof features, DuelRecord> }) {
  return (
    <Subscribe source={table.store} selector={(s) => s.columnSizing}>
      {() => table.getRowModel().rows.map((row) => /* ... */)}
    </Subscribe>
  )
}
```

Pass `data` (or the rows) as a prop as well when the rows arrive from a refetch or a WS push — a selector cannot see external data replacement.

**Config:** `columnResizeMode: 'onEnd'` (default) avoids per-frame recalculations. Use `'onChange'` only with the CSS var pattern active.

---

## Custom Feature — Type-Safe Example (v9)

V9 registers custom features through the same `tableFeatures()` object as the built-ins; the v8 `_features: [DensityFeature]` array and the `createTable` hook are gone. `TableFeature` in v9 exposes `getInitialState`, `getDefaultTableOptions`, `getDefaultColumnDef`, `constructTableAPIs` (`assignTableAPIs`), and per-row/column/header counterparts. ([Custom Features guide](https://tanstack.com/table/latest/docs/framework/react/guide/custom-features))

Step 1 — declare the types for the feature's state, options and APIs, then register them in the feature maps so TS infers them only on tables that include the feature:

```ts
declare module '@tanstack/react-table' {
  interface Plugins {
    densityPlugin: TableFeature
  }
  interface TableState_FeatureMap {
    densityPlugin: TableState_Density
  }
  interface TableOptions_FeatureMap<TFeatures extends TableFeatures, TData extends RowData> {
    densityPlugin: TableOptions_Density
  }
  interface Table_FeatureMap<TFeatures extends TableFeatures, TData extends RowData> {
    densityPlugin: Table_Density
  }
}
```

Step 2 — the feature object itself:

```ts
export const densityPlugin: TableFeature = {
  getInitialState: (initialState) => ({ density: 'md', ...initialState }), // initialState last
  getDefaultTableOptions: (table) => ({
    enableDensity: true,
    onDensityChange: makeStateUpdater('density', table),
  }),
  constructTableAPIs: (table) => {
    assignTableAPIs('densityPlugin', table, {
      table_setDensity: { fn: (updater: Updater<DensityState>) => table.options.onDensityChange?.(updater) },
      table_toggleDensity: { fn: (value?: DensityState) => { /* … */ } },
    })
  },
}
```

Step 3 — register it by key, alongside any built-ins:

```ts
const features = tableFeatures({ densityPlugin, rowSortingFeature })
const table = useTable({ features, columns, data })
```

> For CryptoDuels this is almost always overkill: table-level extras are cheaper as plain `useState` next to the table (the guide says so explicitly). Reach for a feature only when the extra state must participate in `table.state`/atoms — and then it must be read through `Subscribe`/`useSelector` like any other slice, because the same React Compiler skip rule applies.

