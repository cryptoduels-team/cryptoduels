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

Full `getCommonPinningStyles` helper including shadow cues for left/right boundaries:

```typescript
import type { Column, CSSProperties } from '@tanstack/react-table'

export const getCommonPinningStyles = (column: Column<unknown>): CSSProperties => {
  const isPinned = column.getIsPinned()
  const isLastLeftPinnedColumn = isPinned === 'left' && column.getIsLastColumn('left')
  const isFirstRightPinnedColumn = isPinned === 'right' && column.getIsFirstColumn('right')

  return {
    boxShadow: isLastLeftPinnedColumn
      ? '-4px 0 4px -4px hsl(var(--border)) inset'
      : isFirstRightPinnedColumn
        ? '4px 0 4px -4px hsl(var(--border)) inset'
        : undefined,
    left: isPinned === 'left' ? `${column.getStart('left')}px` : undefined,
    right: isPinned === 'right' ? `${column.getAfter('right')}px` : undefined,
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
const table = useReactTable({
  enableColumnPinning: true,
  initialState: {
    columnPinning: { left: ['game'], right: ['tx'] },
  },
  // ...
})
```

> Note: requires `border-collapse: separate` on the `<table>` element for sticky + borders to work.

---

## Column Resizing — Performant CSS Variables Pattern

Full implementation: calculate ALL sizes once, distribute via CSS vars, memoize the body.

```typescript
// 1. Memoize all column sizes as CSS variables — runs only when sizing state changes
const columnSizeVars = useMemo(() => {
  const headers = table.getFlatHeaders()
  const vars: Record<string, number> = {}
  for (const header of headers) {
    vars[`--header-${header.id}-size`] = header.getSize()
    vars[`--col-${header.column.id}-size`] = header.column.getSize()
  }
  return vars
}, [table.getState().columnSizingInfo, table.getState().columnSizing])

// 2. Apply to the outermost wrapper
<div style={{ ...columnSizeVars, width: table.getTotalSize() }}>

// 3. Each header: width from CSS var (no getSize() call per cell)
<div style={{ width: `calc(var(--header-${header.id}-size) * 1px)` }}>

// 4. Each data cell:
<div style={{ width: `calc(var(--col-${cell.column.id}-size) * 1px)` }}>
```

```typescript
// 5. Memoized TableBody — prevents re-renders of all rows during active resize drag
export const MemoizedTableBody = React.memo(
  TableBody,
  (prev, next) => prev.table.options.data === next.table.options.data,
) as typeof TableBody

// Usage: swap in/out based on resize state
{table.getState().columnSizingInfo.isResizingColumn
  ? <MemoizedTableBody table={table} />
  : <TableBody table={table} />}
```

**Config:** `columnResizeMode: 'onEnd'` (default) avoids per-frame recalculations. Use `'onChange'` only with CSS var pattern active.

---

## Custom Feature (_features) — Full Type-Safe Example

```typescript
// features/density-feature.ts
import type { TableFeature, RowData } from '@tanstack/react-table'

export type DensityState = 'sm' | 'md' | 'lg'

declare module '@tanstack/react-table' {
  interface TableState { density: DensityState }
  interface InitialTableState { density?: DensityState }
  interface TableOptionsResolved<TData extends RowData> {
    onDensityChange?: (density: DensityState) => void
  }
  interface Table<TData extends RowData> {
    setDensity: (density: DensityState) => void
    getDensity: () => DensityState
  }
}

export const DensityFeature: TableFeature = {
  getInitialState: (state) => ({ density: 'md', ...state }),
  createTable: (table) => {
    table.setDensity = (density) => table.options.onDensityChange?.(density)
    table.getDensity = () => table.getState().density
  },
}
```

Usage:
```typescript
const table = useReactTable({
  _features: [DensityFeature],
  state: { density },
  onDensityChange: setDensity,
  // ...
})
```
