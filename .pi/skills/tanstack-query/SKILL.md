---
name: tanstack-query
description: TanStack Query v5 patterns for CryptoDuels — setup, queries, mutations, optimistic updates, cache invalidation, Next.js App Router integration, Wagmi v2 coordination. Triggers on useQuery, useMutation, queryClient, invalidateQueries, QueryClientProvider, staleTime, queryKey, tanstack, react-query, data fetching, cache, optimistic, prefetch, HydrationBoundary, queryOptions.
scope: frontend
auto_invoke:
  - "Use when relevant: TanStack Query v5 patterns for CryptoDuels — setup, queries, mutations, optimistic updates, cache invalidation, Next.js App Router integration, Wagmi v2 coordination"
---

> **Verificado 2026-11-23**: `@tanstack/react-query` latest **5.108.4** (release 2026-11-23); proyecto `^5.107.1` [verified] https://registry.npmjs.org/-/package/@tanstack/react-query/dist-tags + https://github.com/TanStack/query/releases. 5.108.1→5.108.4 es **patch-only, sin breaking changes nuevos** (la única novedad de tipos: `queryClient.infiniteQuery` ya exige `getNextPageParam` — ver Pagination).
>
> **Deprecaciones vigentes** (caducan en el próximo major): `fetchQuery`, `prefetchQuery`, `fetchInfiniteQuery`, `prefetchInfiniteQuery` y `ensureQueryData` → `queryClient.query()` / `queryClient.infiniteQuery()` (verificado en los `.d.ts` publicados de `query-core@5.108.0`) https://registry.npmjs.org/@tanstack/query-core/-/query-core-5.108.0.tgz. `ensureQueryData` tiene reemplazo de semántica exacta: `queryClient.query({ ...options, staleTime: "static" })`.
>
> **Breaking desde 5.102.0** [verified] #11221 #11233 #11245: se eliminó la propiedad experimental `promise` de los query results, los hooks `experimental_beforeQuery`/`experimental_afterQuery`, y `NoInfer` de los tipos de retorno de `useQuery`.
>
> **Fixes que sí importan en este repo**: 5.104.1 los optimistic fetches respetan las options del query (staleTime corto en withdraw/deposit) #12131; 5.105.0-5.105.3 los static queries sin data ya no quedan huérfanos tras `invalidate`/`reset` (queries de config con `staleTime: 0`) #12497; 5.107.0 fija timestamp estable en errores de `select` y corta los infinite render loops con React 19 + React Compiler #12540.
>
> `@tanstack/react-query-devtools` sigue anclado en `^5.103.1` — el caret resuelve a 5.108.4, no hay desalineación real (no entra en el bundle de producción). **Novedad 5.108.2** [verified] https://github.com/TanStack/query/blob/main/packages/query-devtools/CHANGELOG.md: devtools abandona goober por una hoja de estilos estática (funciona con CSP que bloquea `<style>` inline; `styleNonce` queda **deprecado**) y añade la opción `trustedTypesPolicy` para páginas con `require-trusted-types-for 'script'` (#12643). Aplica en CryptoDuels: `proxy.ts` añade directivas de Trusted Types a la CSP y `shared/providers/TrustedTypesProvider.tsx` monta la policy — si devtools deja de renderizar en desarrollo con Trusted Types activo, se pasa `trustedTypesPolicy`. Peer deps: `react ^18 || ^19`. **No hay v6 para React**: `@tanstack/solid-query` v6 (pre-release) es exclusivo de Solid. Changelog detallado 5.100→5.108: `references/version-history.md`.

## Context Economy

> **Lazy-load rule**: Do NOT read sub-files upfront. Only load when the specific topic is needed:
> - `references/optimistic-updates.md` — load only when implementing optimistic updates with rollback
> - `references/advanced-patterns.md` — load only when implementing server-side prefetching, WS→Query sync, or infinite scroll
> - `references/version-history.md` — load only when auditando una versión concreta, un fix upstream o un upgrade
> - `references/api-recipes.md` — load only for Suspense queries, `useQueries` + `combine`, `useMutationState`, paginación por cursor o error boundary
> - `references/setup-nextjs.md` — load only when tocando el singleton `QueryClient`, el provider o el query key factory
> - `references/dependency-security.md` — load only when evaluando añadir un paquete `@tanstack/*` o auditando la dependencia
>
> Si cambias versiones o patrones de esta skill, sincroniza `references/rules.yaml` en el mismo commit.

## Setup — Next.js 16 App Router

El código ya existe; no lo reescribas: `apps/web/src/shared/lib/query-client.ts` (defaults + singleton por
navegador), `apps/web/src/shared/lib/get-query-client.ts` (variante por request con `cache()` de React) y
`apps/web/src/shared/providers/QueryProvider.tsx` (`QueryClientProvider` + devtools solo en development).

Defaults del singleton: `staleTime: 60_000`, `gcTime: 5 * 60_000`, `retry: 2`, `refetchOnWindowFocus: false`.

> **Rename v5**: `cacheTime` → `gcTime` ([guia de migracion](https://raw.githubusercontent.com/TanStack/query/main/docs/framework/react/guides/migrating-to-v5.md)). Pasar `cacheTime` en v5 no falla: TS lo rechaza si el objeto está tipado, y en runtime se ignora, así que el GC queda en el default de 5 min sin que nadie lo note.
>
> `environmentManager.isServer()` (v5.101+) sigue siendo la vía pública en lugar de `typeof window === "undefined"`; `isServer` continúa exportado pero es el alias legacy (verificado en `query-core@5.108.0`).

Detalle: `references/setup-nextjs.md`

## Render Optimizations con React Compiler activo

Esta es la parte que más impacta a CryptoDuels: el lobby re-renderiza con cada evento WS, y TanStack
Query aplica tres optimizaciones automáticas que el React Compiler **no** sustituye. Fuente primaria:
https://raw.githubusercontent.com/TanStack/query/main/docs/framework/react/guides/render-optimizations.md
(no existe una guía dedicada de React Compiler en Query).

| Optimización | Regla operativa en este repo |
|---|---|
| **structural sharing** (default `true`) | Comparación profunda sin serializar JSON (query-core `replaceEqualDeep`, ≥5: primitivas con `===`, BigInt mantiene identidad). La convención USDC-como-`string` se mantiene por serialización de borde (WS/wire), no por structural sharing. |
| **identidad referencial** | El objeto top-level de `useQuery` **no** es estable entre renders; `data` y `error` sí lo son mientras no cambien. Depende de `data` en `useEffect`/deps, nunca del resultado completo. |
| **tracked properties** (`Proxy`) | Solo re-renderiza por las props que el componente realmente lee. Rest destructuring lo desactiva (ver abajo). |

### Rest destructuring mata el tracking

```ts
// MAL — desactiva tracked properties: se re-renderiza por TODO cambio, incluso isFetching
const { data, ...rest } = useQuery(balanceOptions);

// BIEN
const query = useQuery(balanceOptions); // se lee query.data / query.isPending puntualmente
```

El `get` trap del Proxy solo se dispara al acceder a la propiedad; el rest destructuring las enumera
todas y suscribe el componente al resultado completo. Guard: regla `no-rest-destructuring` de
`@tanstack/eslint-plugin-query` ([doc](https://raw.githubusercontent.com/TanStack/query/main/docs/eslint/no-rest-destructuring.md)).
**El plugin no está instalado en este repo** — si se añade, se hace vía `evaluate-dependency`.

> Coste real: cada evento WS del worker (`DUEL_RESOLVED`, `MATCH_FOUND`) hace `invalidateQueries` y
> dispara refetch en todas las pestañas conectadas. Sin tracked properties, cada componente que
> destructura el resultado completo re-renderiza aunque solo pinte `data`; con miles de conexiones
> por instancia eso se convierte en trabajo de React proporcional al número de queries vivas, no al
> de datos que cambiaron.

### `select` y React Compiler

`select` solo se re-ejecuta si (a) cambia la referencia de la función o (b) cambia `data`. La doc
oficial recomienda `useCallback` — **aquí es inválido** (React Compiler activo, `useCallback`
rechazado). Opciones legales en CryptoDuels, en orden de preferencia:

```ts
// 1) Referencia estable a nivel de módulo — garantía explícita, no depende del compiler
const selectUsdc = (raw: string) => formatUnits(BigInt(raw), 6);
export const useUsdcBalance = (address: string) =>
  useQuery({ ...balanceOptions(address), select: selectUsdc });

// 2) select inline — el compiler memoiza el closure, pero no lo tomes como contrato
```

Nunca metas `select` que cree objetos nuevos sin memoizar: si `select` devuelve `{ a, b }` en cada
llamada, `data` cambia de referencia y arrastra re-renders (y con structural sharing activo, se
compara estructuralmente en cada refetch).

> Precedente: 5.107.0 fijó un timestamp estable en errores de `select` justo para cortar infinite
> render loops con React 19 + React Compiler (#12540). 5.108.3 amplió la familia: #12649 corta render
> loops cuando placeholder data o un selector producen un resultado nuevo cada render, y #12575
> mantiene el placeholder memoizado cuando `select` lo mapea a `undefined` con `keepPreviousData`
> (el query ya no oscila entre `pending` y `success`). Fue un bug de la librería, no del proyecto;
> el patrón de arriba sigue siendo la vía sana.

## Query Key Factory

`apps/web/src/shared/lib/query-keys.ts` (alias `@/shared/lib/query-keys`) es la única fuente de keys. Forma
canónica `[dominio, recurso, ...params]`, con la identidad siempre dentro (address, duelId):
`wallet.balance(address)` → `["wallet", "balance", address]`, `duels.detail(duelId)` → `["duels", "detail", duelId]`.

Detalle: `references/setup-nextjs.md`

## staleTime por Dominio

| Query | staleTime | Justificación |
|-------|-----------|---------------|
| Balance / Escrow | `5_000` | Cambia con cada depósito/duel |
| Duel activo | `5_000` | VRF puede resolver en segundos |
| Historial duels | `60_000` | Estable |
| Config / fee tiers | `5 * 60_000` | Rara vez cambia |

## Queries

### queryOptions() — config reutilizable tipada

```ts
export const usdcBalanceOptions = (address: string) =>
  queryOptions({
    queryKey: queryKeys.wallet.balance(address),
    queryFn: () => fetchUsdcBalance(address),
    staleTime: 5_000,
    enabled: !!address,
  });

// Uso: const { data } = useQuery(usdcBalanceOptions(address))
```

> **Estado real del repo (2026-11-17)**: `apps/web/src/shared/lib/query-options.ts` solo exporta `staleTimes` — todavía no hay factories con `queryOptions()`. El patrón es el objetivo, no código existente: si escribes una factory nueva, vive ahí y toma el `staleTime` de `staleTimes`, que ya está cubierto por tests.

### useQuery — polling condicional

```ts
export function useDuelStatus(duelId: string | null) {
  return useQuery({
    queryKey: queryKeys.duels.detail(duelId ?? ""),
    queryFn: () => fetchDuelStatus(duelId!),
    enabled: !!duelId,
    refetchInterval: (query) => {
      const data = query.state.data;
      return data?.status === "resolved" ? false : 5_000;
    },
  });
}
```

### retryOnMount — re-fetch por condición (v5.100+)

```ts
export function useDuelDetail(duelId: string) {
  return useQuery({
    queryKey: queryKeys.duels.detail(duelId),
    queryFn: () => fetchDuelDetail(duelId),
    retryOnMount: (query) => query.state.isInvalidated,
  });
}
```

> `retryOnMount: true` re-fetch siempre al mount. `retryOnMount: false` nunca. `retryOnMount: (query) => boolean` condicional — útil cuando dato puede estar stale pero no invalidado (ej: tab switch). `QueryState` en v5 no expone `dataStatus` (era de v4); el flag booleano es `state.isInvalidated` (verificado en `query-core@5.108.0`).

## Mutations

Secuencia obligatoria del patrón optimista: `cancelQueries` → snapshot en `onMutate` → `setQueryData` optimista →
rollback en `onError` desde `context` → `invalidateQueries` en `onSettled` (siempre, success o error). USDC se
opera como string BigInt, nunca `number`.

> **Firma v5.100+**: `onMutate(variables, context)`; `onError`/`onSuccess`/`onSettled` reciben 4-5 args con
> `onMutateResult` y `context` (`MutationFunctionContext`, incluye `client`). El `context` de 4º argumento es lo
> que hace posible el rollback — la firma vieja de 2-3 args ya no aplica.
>
> **Cuándo usar cache-level**: si el dato se muestra en múltiples lugares (header + modal + historial), va con
> `onMutate`/`onError`. Si se muestra en 1 lugar, `mutation.variables` + `isPending` directo.
>
> **Nunca optimizar** datos del chain que otro jugador puede cambiar (escrow ajeno, resultado de duelo).

Detalle: `references/optimistic-updates.md` (withdraw + deposit completos con rollback)

## Server-Side Prefetching

v5.102+: `queryClient.query()` (no `prefetchQuery`, deprecated). Sin `await` = streaming. Envolver en
`<HydrationBoundary state={dehydrate(queryClient)}>`; el cliente usa la misma factory `queryOptions()`.

> **Diferencia que rompe SSR si se ignora**: `prefetchQuery()` resolvía sin lanzar nunca; `queryClient.query()`
> **rechaza** con el error del fetch. En fire-and-forget (`void`) eso es un unhandled rejection en cada request
> fallido → `.catch(noop)` obligatorio, o `await` dentro de `try/catch`. Verificado en los JSDoc de
> `query-core@5.108.0`: *"You can swallow errors with `.catch(noop)`"* https://registry.npmjs.org/@tanstack/query-core/-/query-core-5.108.0.tgz
>
> **`ensureQueryData` tambien esta deprecado** → `queryClient.query({ ...options, staleTime: "static" })`.
> `staleTime` acepta `number | "static"` desde esta línea (`StaleTime` en `query-core@5.108.0`): `"static"` marca
> el dato como no-stale para siempre, que es exactamente la semántica vieja de `ensureQueryData`.

> **Estado real del repo (2026-11-17)**: `wallet/page.tsx`, `lobby/page.tsx` y `history/page.tsx` siguen usando
> `void queryClient.prefetchQuery({...})`. Funciona hoy (deprecado, no eliminado) pero se cae en el próximo major:
> la migración es `void queryClient.query({...}).catch(noop)`. Además esas llamadas usan
> `queryKey: ['wallet', 'balance']` sin address, que es justo el anti-pattern de la tabla de abajo — al migrar,
> ambas cosas se arreglan en el mismo cambio.

Detalle: `references/advanced-patterns.md`

## Suspense + React 19

`useSuspenseQuery` exige `<Suspense>` boundary arriba y devuelve `data` siempre definido, pero **no acepta
`enabled: false`**: si el dato puede no estar disponible, `useQuery`. Parejas: `useSuspenseInfiniteQuery`,
`useSuspenseQueries`.

## useQueries — combine (v5.100+)

`combine` recibe `UseQueryResult[]` y devuelve un valor derivado sin render extra — dashboard que compara al
player con su oponente. No crear objetos nuevos sin memoizar, misma razón que `select`.

> 5.108.3 (#12633) corrigió que `combine` devolviera un resultado stale calculado con las queries
> anteriores cuando una de ellas se actualizaba antes del `setQueries` con las nuevas [verified]
> https://github.com/TanStack/query/pull/12633

## useMutationState

`useMutationState({ filters: { mutationKey, status: "pending" }, select })` lee las variables de mutaciones en
vuelo (deposit/withdraw pending) sin `useState` local duplicando el estado de la mutación.

Detalle: `references/api-recipes.md`

## Wagmi v2 Coordination

Wagmi v2 declares `@tanstack/react-query` as **mandatory peer dependency**. Single `QueryClient` for everything (Wagmi + own queries).

> **BigInt + structuralSharing (verificado en query-core 5.107.1)**: `replaceEqualDeep` compara profundo sin serializar JSON — primitivas (BigInt incluido) con `===`; un `queryFn` que devuelve BigInt NO rompe la comparación de structural sharing. El claim contrasentido de wevm/wagmi #4233 aplica a problemas de JSON.stringify en caches custom, no al query-core. La convención CryptoDuels de devolver USDC como `string` sigue vigente por el borde de serialización (WS/wire), no por este motivo.

| Dato | Herramienta | Por qué |
|------|-------------|---------|
| Balance RON | `useBalance` (Wagmi) | Optimized for Ronin |
| Balance USDC on-chain | `useReadContract` (Wagmi) | Direct contract read |
| Historial off-chain | `useQuery` (TanStack) | Own API |
| Approve USDC | `useWriteContract` (Wagmi) | Writes contract |

### WS → Query Cache sync

Pass `onMessage` callback to WS hook — NEVER `useEffect` + `lastMessage`. On `DUEL_RESOLVED`: invalidate `duels.detail`, `wallet.escrow`, `duels.history`.

## Pagination

`useInfiniteQuery` con `initialPageParam`, `getNextPageParam` y `maxPages: 3` (v5.101+). `getNextPageParam`
devuelve `undefined` para terminar la lista (no `null`). Cursor, no número de página: el historial es estable
ante inserts. `maxPages` descarta páginas viejas del cache automáticamente; aplanado con
`data.pages.flatMap(p => p.items)`.

> **5.108.1 (#12636)**: `queryClient.infiniteQuery` ahora exige `getNextPageParam` en los tipos (también en los
> métodos deprecated y `usePrefetchInfiniteQuery`): sin `pages`, una query stale puede refetchar varias páginas
> cacheadas y necesita el callback. Reutiliza la misma `infiniteQueryOptions` que pasas a `useInfiniteQuery`
> [verified] https://github.com/TanStack/query/pull/12636

## Error Handling

`QueryErrorResetBoundary` con un botón que hace `reset()` y `retry()`. En `retry`, el segundo argumento es
`unknown`: hay que estrechar antes de leer `.status`.

Detalle: `references/api-recipes.md`

## Anti-Patterns

| Anti-pattern | Correcto |
|---|---|
| `useEffect` + `useState` para fetch | `useQuery` siempre |
| `useEffect` + `lastMessage` para WS | Callback `onMessage` al hook WS |
| `queryKey: ["balance"]` sin address | `["wallet", "balance", address]` |
| USDC como `number` | USDC como `string` BigInt |
| `invalidateQueries()` sin key | Scope específico siempre |
| `staleTime: 0` en producción | Define staleTime por dominio |
| Dos hooks para mismo dato | Un `queryOptions()` compartido |
| `setQueryData` sin `cancelQueries` | Cancelar antes de update optimista |
| Wagmi + TanStack para mismo on-chain | Usar Wagmi; TanStack para off-chain |
| `BigInt` raw en `queryFn` con Wagmi | Retornar `string` siempre |
| `cacheTime` en QueryClient config | `gcTime` (v5 renombró `cacheTime` → `gcTime`) |
| `const { data, ...rest } = useQuery(...)` | Acceso puntual a `query.data` — el rest destructuring apaga tracked properties |
| `select` que devuelve objeto nuevo sin memoizar | Referencia estable a nivel de módulo (no `useCallback`: React Compiler) |
| `prefetchQuery` / `fetchQuery` / `ensureQueryData` | `queryClient.query()` / `queryClient.infiniteQuery()` — deprecados, se eliminan en el próximo major |
| `void queryClient.query(...)` sin captura | `void queryClient.query(...).catch(noop)` (rechaza, a diferencia de `prefetchQuery`) |
| `query.state.dataStatus` | `query.state.isInvalidated` (`dataStatus` no existe en v5) |

## Decision Tree

```
¿Dato on-chain? → useReadContract / useBalance (Wagmi)
¿Dato de API/worker? → useQuery con queryOptions()
¿Necesito en servidor (SEO)? → queryClient.query() + HydrationBoundary
¿Escritura? → useMutation → ¿Afecta UI? → optimistic + rollback
¿Lista larga? → useInfiniteQuery
¿Wagmi hook ya existe? → Usarlo. No reimplementar.
```

## Seguridad de la dependencia

`CVE-2024-24558` (GHSA-997g-27x8-43rf, High 8.2) afecta solo a `@tanstack/react-query-next-experimental`
(parcheado en `>=5.18.0`). **N/A en CryptoDuels**: usamos `@tanstack/react-query` directo con App Router; si
alguien añade el paquete experimental, exige `>=5.18.0`.

Detalle: `references/dependency-security.md`

---

> Verificado 2026-11-23 (detalle en la cabecera): latest **5.108.4**; nuevo en 5.108.x: `trustedTypesPolicy` en devtools (#12643) y `getNextPageParam` obligatorio en los tipos de `queryClient.infiniteQuery` (#12636); antes: `cacheTime`→`gcTime`, `dataStatus`→`isInvalidated`, deprecados `prefetchQuery`/`fetchQuery`/`infiniteQuery` variants/`ensureQueryData` → `query()`/`infiniteQuery()` con `staleTime: "static"`.
