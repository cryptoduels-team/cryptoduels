# TanStack Query — Version History (v5)

Changelog detallado de la línea v5 relevante para CryptoDuels. Extraído de SKILL.md para mantenerlo bajo el límite de tamaño; la política de versiones (pin, deprecaciones, breaking) vive en SKILL.md.

Load when: auditing una versión concreta, comprobando si un fix upstream explica un bug, o evaluando un upgrade.

Fuente primaria: https://github.com/TanStack/query/releases · https://registry.npmjs.org/@tanstack/react-query

---

> **5.104.0**: build tooling — `query-core` pasa a Vite 8 (`#11650`). Sin cambios de API ni runtime. ([fuente](https://github.com/TanStack/query/releases/tag/%40tanstack%2Freact-query%405.104.0))

**5.105.x** (2026-10-28 ~):
- **5.105.0 – 5.105.3**: `query-core` fix — static queries sin `data` ya no se quedan huerfanos tras `invalidate`/`reset`. Antes, al invalidar un query sin dato (ej: `enabled: false` → `true`, o queries de config con `staleTime: 0`), el query se desmontaba sin actualizar su estado, generando UI inconsistente. 5.105.1: `fetchStatus` excluido de `isFetching`/`useIsFetching` (PR #12390). 5.105.2: `isMutating`/`useIsMutating` solo cuenta `status: "pending"` (ignora `error`/`success`), `shallowEqualObjects` compara solo own keys (PR #12480, #10777). [fuente](https://github.com/TanStack/query/pull/12497, #12390, #12480, #10777)

**5.106.x** (2026-11 ~):
- Sin cambios de API relevantes para CryptoDuels. bump de deps. [fuente](https://github.com/TanStack/query/releases)

**5.107.0** (2026-11 ~):
- `query-core` fix — timestamp estable en errores de `select` para evitar infinite render loops cuando React 19 + React Compiler re-renderizan el selector. Relevante para CryptoDuels: queries con `select` que derivan valor de estado (ej: formateo de USDC) ya no causan loops en strict mode. [fuente](https://github.com/TanStack/query/pull/12540)

**5.107.1 → 5.108.0** (2026-11-17): sin breaking changes ni deprecaciones nuevas; solo patches y bumps de dependencias. ([fuente](https://github.com/TanStack/query/releases))

**5.108.1 – 5.108.4** (2026-11-23):
- **5.108.1** (`query-core`): #12636 — los tipos exigen `getNextPageParam` en `queryClient.infiniteQuery`, los métodos deprecated y `usePrefetchInfiniteQuery`; sin `pages`, una query stale puede refetchar varias páginas cacheadas y necesita el callback. Reutiliza la misma `infiniteQueryOptions` que pasas a `useInfiniteQuery`.
- **5.108.2** (`query-devtools`): #12628 — abandono de goober, estilos como hoja de estilos estática (funciona con CSP que bloquea `<style>` inline; `styleNonce` deprecado; sin `shadowDOMTarget` para shadow roots); #12643 — opción `trustedTypesPolicy` para páginas con `require-trusted-types-for 'script'`; #12629 — la ventana picture-in-picture ya no usa `innerHTML` (Trusted Types).
- **5.108.3** (`query-core`): #12649 — sin render loops cuando placeholder data o un selector producen resultado nuevo cada render; #12575 — placeholder memoizado cuando `select` lo mapea a `undefined` con `keepPreviousData` (sin oscilar `pending`↔`success`); #12633 — `QueriesObserver` ya no devuelve `combine` stale tras update parcial; #12658 — `setQueries` (useQueries) ya no retiene en memoria los queries reemplazados; #12651 — `partialMatchKey` ya no matchea un elemento de array contra un objeto; #12677 — bundle menor (helper de páginas compartido).
- **5.108.4** (`query-core`): #12683 — se limpian los timers de GC al borrar entradas del cache; ya no se rearman desde fetch/observer cleanup. [fuente](https://github.com/TanStack/query/blob/main/packages/query-core/CHANGELOG.md) · [fuente](https://github.com/TanStack/query/blob/main/packages/query-devtools/CHANGELOG.md)

---

**5.104.1 – 5.104.5** (2026-10-19): release simultáneo de todos los paquetes TanStack.
- `query-core@5.104.1` — **Fix: "use supplied options for optimistic fetches" (#12131)**. Impacto moderado para CryptoDuels: los optimistic fetches ahora respetan las options originales del query (staleTime, networkMode, etc.) en lugar de usar valores por defecto. Corrige un comportamiento donde las opciones del query se perdían al hacer fetch optimista tras invalidate — relevante para los flujos de withdraw/deposit con optimistic updates que dependen de staleTime corto (5s) para refetch inmediato tras invalidate.
- `react-query@5.104.1` — **Fix: "recompute mutation state snapshots" (#12117)**. Corrección de consistencia de estado: `mutation.state` se vuelve a calcular correctamente tras actualizaciones, evitando snapshots stale en `useMutationState` y `mutation.variables`. Impacto bajo — CryptoDuels usa `mutation.variables` en deposit/withdraw UI para mostrar estado pending.
- Los paquetes restantes (`query-cursor-based-pagination`, `query-persist-client-core`, `query-devtools`, `solid-query`, `svelte-query`, `vue-query`) solo tienen bumps de deps y changelog. ([fuente](https://github.com/TanStack/query/releases/tag/%40tanstack%2Freact-query%405.104.1))
>
> **v5.100**: `retryOnMount` acepta callback `(query) => boolean`. Mutation callbacks firma cambiada: `onMutate` recibe `(variables, context)`, `onError`/`onSuccess`/`onSettled` reciben `(data/error, variables, onMutateResult, context)` — 4 args.
> **v5.100.14**: Fix `do not go into optimistic fetching state when not subscribed` (#10759).
> **v5.101**: `environmentManager` como API pública — reemplaza deprecated `isServer` export.
> **v5.101.3**: Performance special case for arrays in `partialMatchKey`.
> **v5.102.0** [BREAKING-DEPRECATION]: `queryClient.prefetchQuery()` / `fetchQuery()` / `prefetchInfiniteQuery()` / `fetchInfiniteQuery()` **DEPRECATED** → usar `queryClient.query()` / `queryClient.infiniteQuery()`. `usePrefetchQuery` y `usePrefetchInfiniteQuery` actualizados internamente. Removed `promise` property de query results. Removed `experimental_beforeQuery` / `experimental_afterQuery`.
> **v5.102.1**: Type hydration input como `Partial<DehydratedState>`.
> **v5.102.2**: Export `MutationCacheConfig` y `QueryCacheConfig`.
> **v5.102.4**: Avoid scheduling stale timeouts for disabled query observers (#11293).
> **v5.102.7 / v5.102.8** (2026-08-27): fixes exclusivamente de preact-query — propagación de errores falsy al error boundary (#11309) y `useQueries` unsubscribed idle (#11315). Las entradas de react-query en ambos releases son dependency bumps sin cambios.
> **5.104.5** (2026-10-19): sin cambios adicionales sobre 5.104.1 — release simultáneo de los mismos fixes (#12131, #12117) en la línea 5.104.x. ([fuente](https://github.com/TanStack/query/releases/tag/%40tanstack%2Freact-query%405.104.5))

**v5.103.2** (2026-09-21): fix(query-core) ignore stale query removals — `QueryCache.remove()` ya no destruye instancias stale / emite removed events cuando el query pasado no es la instancia cached actual. PR [#11524](https://github.com/TanStack/query/pull/11524). Relevante para races donde un query es reemplazado antes de que removal complete — común en Wagmi v2 coordination cuando queries refetch mientras son invalidados.
> Latest stable: **5.108.4** (release 2026-11-23). ([fuente](https://github.com/TanStack/query/releases) · https://registry.npmjs.org/-/package/@tanstack/react-query/dist-tags)

---

## Bloque de verificación original (2026-11-17)

>
> **No hay v6 para React**. `@tanstack/solid-query` v6.0.0-rc.1 (pre-release, 2026-08-28) trae breaking changes SOLO de Solid: `data` no-optional en query results, `mutateAsync` eliminado (`mutate` devuelve promise), API `create*` eliminada (solo `use*`), requiere solid-js >= 2.0. Sin impacto en react-query — su línea estable sigue en v5. ([fuente](https://github.com/TanStack/query/releases/tag/%40tanstack%2Fsolid-query%406.0.0-rc.1))
>
> **5.103.3**: sync-only — `query-core@5.103.3` reports "No changes"; `react-query` patch: fix codemods build script (`#11647`). ([fuente](https://github.com/TanStack/query/releases/tag/%40tanstack%2Freact-query%405.103.3))
> **5.104.0**: build tooling — `query-core` pasa a Vite 8 (`#11650`). Sin cambios de API ni runtime. ([fuente](https://github.com/TanStack/query/releases/tag/%40tanstack%2Freact-query%405.104.0))

**5.105.x** (2026-10-28 ~):
- **5.105.0 – 5.105.3**: `query-core` fix — static queries sin `data` ya no se quedan huerfanos tras `invalidate`/`reset`. Antes, al invalidar un query sin dato (ej: `enabled: false` → `true`, o queries de config con `staleTime: 0`), el query se desmontaba sin actualizar su estado, generando UI inconsistente. 5.105.1: `fetchStatus` excluido de `isFetching`/`useIsFetching` (PR #12390). 5.105.2: `isMutating`/`useIsMutating` solo cuenta `status: "pending"` (ignora `error`/`success`), `shallowEqualObjects` compara solo own keys (PR #12480, #10777). [fuente](https://github.com/TanStack/query/pull/12497, #12390, #12480, #10777)
