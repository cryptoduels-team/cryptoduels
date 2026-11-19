# TanStack Table — Virtualization (fixed height)

Referenciado desde `SKILL.md` § Virtualization. Qué tablas virtualizar y las reglas
duras viven en `SKILL.md`; aquí está el patrón completo y el historial de versiones.
Altura dinámica (`measureElement` + `data-index`): `advanced-patterns.md`.

## Fixed height pattern (recommended)

```tsx
const rowVirtualizer = useVirtualizer({
  count: rows.length,
  getScrollElement: () => parentRef.current,
  estimateSize: () => 48,
  overscan: 10,
})

return (
  <div ref={parentRef} className="h-[600px] overflow-auto"
       style={{ contain: 'strict', overflowAnchor: 'none' }}>
    <div style={{ height: `${rowVirtualizer.getTotalSize()}px`, position: 'relative' }}>
      {rowVirtualizer.getVirtualItems().map((vRow) => {
        const row = rows[vRow.index]
        return (
          <div key={row.id} className="absolute top-0 left-0 w-full flex"
               style={{ transform: `translateY(${vRow.start}px)`, height: 48 }}>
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
)
```

**Rules:** `<div>` with flex (not `<table>` — `position: absolute` breaks native
`<tr>/<td>` layout). Virtualize over TanStack's already-sorted/filtered `rows`.
**DO NOT mix virtualization + pagination.**

## `@tanstack/react-virtual` version notes

> **Virtual 3.19.x** (project: `3.14.26` → core `3.19.11`): `3.19.11` calcula
> `scrollToIndex`/`getOffsetForIndex` desde las medidas actuales y no desde el último
> render ([#1363](https://github.com/TanStack/virtual/pull/1363)); `3.19.10` mantiene
> un viewport completo de filas cuando el offset queda más allá del final tras encoger
> la lista ([#1351](https://github.com/TanStack/virtual/pull/1351)); `3.19.9` elimina
> los errores de *ResizeObserver loop* al montar/desmontar filas de forma síncrona
> ([#1348](https://github.com/TanStack/virtual/pull/1348)). Los tres importan en
> `LeaderboardTable`/`LobbyPlayerList`, donde filtros y push WS encogen y crecen la
> lista. Baseline histórico: `3.13.13+` arregló que `getTotalSize()` se actualizara al
> cambiar `count`.
> [CHANGELOG virtual-core](https://raw.githubusercontent.com/TanStack/virtual/main/packages/virtual-core/CHANGELOG.md)