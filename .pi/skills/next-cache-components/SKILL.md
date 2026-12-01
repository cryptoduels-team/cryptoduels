---
name: next-cache-components
description: Next.js 16 Cache Components — PPR, use cache, cacheLife, cacheTag, updateTag, revalidateTag, Instant Navigations, Partial Prefetching
scope: frontend
verified: 2026-11-16
next_version: 16.4.6
auto_invoke:
  - "Use when relevant: Next.js 16 Cache Components - PPR, use cache directive, cacheLife, cacheTag, updateTag, revalidateTag"
  - "activar cacheComponents / partialPrefetching en apps/web (requiere re-check de CSP-7 en proxy.ts)"
  - "elegir o auditar cacheLife/cacheTag/revalidateTag/updateTag en una ruta o Server Action"
  - "duda sobre cache cross-tenant/cross-user, cache poisoning o advisories de cache en Next.js"
---

# Cache Components (Next.js 16.3+)

> verified: 2026-11-16 · Pin del proyecto: **`next@16.4.5`** (`apps/web/package.json`, release de seguridad — ya aplicado). npm latest **16.4.6** (2026-11-09, LTS active): backports sin advisories nuevos [verified] https://github.com/vercel/next.js/releases/tag/v16.4.6 . 16.4.5 aporta 7 CVEs moderate en `use cache`/`unstable_cache` (cross-tenant disclosure, cross-user binary args, cache poisoning por placeholder route params, SVG bypass, HttpOnly cookie en Edge, cross-client response injection) [verified] https://github.com/vercel/next.js/releases/tag/v16.4.5 .
> Docs de referencia (URLs vigentes — la ruta `building-your-application/optimizing/cache-components` da 404 desde la reorg de docs):
> - https://nextjs.org/docs/app/api-reference/config/next-config-js/cacheComponents (lastUpdated 2026-10-15)
> - https://nextjs.org/docs/app/api-reference/directives/use-cache (lastUpdated 2026-11-06)
> - https://nextjs.org/docs/app/api-reference/directives/use-cache-private · https://nextjs.org/docs/app/api-reference/directives/use-cache-remote
> - https://nextjs.org/docs/app/api-reference/functions/cacheLife · .../cacheTag · .../revalidateTag · .../updateTag
> `use cache` no tiene efecto en `proxy.ts` — documentado en estable: «Proxy does not apply directive transforms, so `use cache` has no effect in Proxy». [verified] https://nextjs.org/docs/app/api-reference/directives/use-cache#examples

> Verificado: 2026-11-16 contra Next.js 16.4.6 (LTS) y docs de nextjs.org (última revisión: use-cache 2026-11-06, cacheComponents 2026-10-15). 16.4.4 = 2026-11-02 (bugfix backports, CSP nonce Turbopack+PPR fix #100907). 16.4.3 = 2026-10-27. 16.4.2 = 2026-10-14 (bugfix). 16.4.1 = 2026-10-09 (security: 2 Critical CVEs: GHSA-673q typed arrays RCE, CVE-2026-96889 SVG RCE). 16.4.0 = 2026-10-07. 16.3.8 = 2026-09-30. 16.3.7 = 2026-09-29. 16.3.6 = 2026-09-22 (GHSA-vcvr-r3jv-pc5j). 16.3.3 = security: RCE Windows + RCE AVIF.
> Canary watch-list (16.5.0, en curso): no es estable, no se pinea. Nada de canary entra en este documento como comportamiento vigente. La no-persistencia entre deploys ya está en docs estables, no solo en canary: «Neither caching directive carries over to a new deploy, because the cache key includes the build (or `deploymentId`) ID». [verified] https://nextjs.org/docs/app/api-reference/directives/use-cache#runtime-caching-considerations
> Actualizaciones recientes: release estable 16.3 (Jun 25, 2026), `partialPrefetching` stable, `instant` route config, `validationLevel` config, `exposeTestingApiInProductionBuild`, `Link prefetch={true}`, `PageProps` type, Navigation Inspector, `@next/playwright` instant(), `blocking-*` insights, `cacheComponents` stable, `catchError()`, `next/root-params`, Better ISR, `experimental.useOffline`, Rust-based React Compiler, immutable static assets, TS 7, Turbopack build cache. 16.4.0 (2026-10-07): ver sección below.

PPR (Partial Prerendering) con Cache Components habilita static shell + dynamic holes. `use cache`, `cacheLife`, `cacheTag`, `revalidateTag`, `updateTag` son APIs estables. `cacheComponents` reemplaza `experimental.ppr` + `experimental.dynamicIO` y **es la propia señal de PPR** (docs: «`cacheComponents` implements Partial Prerendering (PPR) as the default behavior... the `experimental.ppr` configuration flag and the `experimental_ppr` route segment configuration... have been removed») [verified] https://nextjs.org/docs/app/api-reference/config/next-config-js/cacheComponents .

**Three directives**: `'use cache'` (in-memory LRU del servidor), `'use cache: private'` (reuso por request + memoria del router cliente), `'use cache: remote'` (handler de plataforma, compartido y durable).

---

## `use cache` Literal Exports (16.3.1+)

16.3.1 habilita literal exports desde archivos con `'use cache'` (#97312). Antes rotos en game metadata/tiers.

```tsx filename="app/lib/game-meta.ts"
'use cache'
import { cacheLife } from 'next/cache'

export const GAME_META = { /* ... */ }  // Ahora valido en 16.3.1+
cacheLife('max')
export default GAME_META  // Tambien valido
```

Fuente: https://github.com/vercel/next.js/pull/97312

---

## Security Advisories — Next.js 16.3.x

### GHSA-p293-qw3h-jr36 / CVE-2026-75604 — RCE on Windows (Critical)
Unauthenticated RCE en apps con Pages Router + App Router (sin Cache Components) en filesystem Windows. Linux/macOS no afectados. No workaround.
**Mitigación**: Deploy en Linux/macOS. UPGRADE a 16.3.3+ obligatorio (16.3.4 mantiene el fix).

### GHSA-2xp9-vwfh-vxw4 — RCE via AVIF Image Optimization (Critical)
Vulnerabilidad en libheif (via sharp) permite RCE al optimizar imágenes AVIF controladas por atacante. Mitigación inicial en 16.3.3: AVIF optimization deshabilitado. **16.3.4 re-habilita AVIF Image Optimization** con el fix upstream ([#97949](https://github.com/vercel/next.js/pull/97949), fuente: https://github.com/vercel/next.js/releases/tag/v16.3.4).
**Mitigación**: En >=16.3.4 AVIF vuelve a ser seguro — la prohibición de usar AVIF queda OBSOLETA. Solo para deployments forzados a <=16.3.3: NO usar formato AVIF. UPGRADE a 16.3.5 obligatorio (16.3.3 es el mínimo absoluto con el parche).

### GHSA-68g3-v927-f742 — Cache Confusion of Response Bodies (Moderate)
Response bodies pueden ser malinterpretados entre cache y no-cache.
**Mitigación**: tags y cacheLife profiles explícitos, usar `updateTag` para mutations, no `revalidateTag` solo.

### GHSA-4633-3j49-mh5q — Cache Confusion (Moderate)
Otra variante de cache confusion.
**Mitigación**: misma que GHSA-68g3.

### GHSA-4c39-4ccg-62r3 — Unbounded Server Action Payload in Edge (Moderate)
DoS por consumo de memoria con Server Actions en Edge.
**Mitigación**: usar Node.js runtime para Server Actions. NO configurar `runtime: 'edge'` en Server Action route handlers. Patch en 16.3.3+.

### 16.3.7 Bugfix Backports (2026-09-29)
Bugfix backports — all deployments should use >=16.3.7 ([release notes](https://github.com/vercel/next.js/releases/tag/v16.3.7)). No breaking changes respecto a 16.3.6.

### GHSA-673q-mjm6-r5xr — RCE en `use cache` returning typed arrays (Critical) — PARCHEDA EN 16.4.1+

Unauthenticated RCE en funciones con `'use cache'` que devuelven typed arrays (`Uint8Array`, `Int8Array`, `DataView`).

**CryptoDuels**: `GAME_META` y `TIER_CONFIG` son plain objects (no typed arrays). Auditar TODOS los `'use cache'` exports.

**Mitigación**: pin en 16.4.5+ (16.4.1 mínimo, 16.4.4 sin cambios, 16.4.5 = lo que pinea `apps/web`).

**Check de auditoría para CryptoDuels**:
```bash
grep -r "use cache" apps/ --include='*.ts' --include='*.tsx' -A 20 | grep -i 'Uint8Array\|Int8Array\|DataView\|ArrayBuffer\|typed array'
```

Fuente: https://github.com/vercel/next.js/security/advisories/GHSA-673q-mjm6-r5xr · https://github.com/vercel/next.js/releases/tag/v16.4.1

### CVE-2026-96889 / GHSA-2464-fhr4-w9xw — RCE en Image Optimization API (SVG) (Critical)

Unauthenticated RCE cuando SVGs controlados por atacante se procesan via Image Optimization API. Patched en 16.4.1.

Fuente: https://github.com/vercel/next.js/security/advisories/GHSA-2464-fhr4-w9xw · https://github.com/vercel/next.js/releases/tag/v16.4.1

### CVEs adicionales (16.3.x)
GHSA-mg66-mrh9-m8jx (High, DoS), GHSA-wfc6-r584-vfw7 (Moderate, cache poisoning), GHSA-ffhc-5mcf-pf4q (Moderate, XSS via CSP nonces).

---

## CryptoDuels Usage Constraints

> **Estado del pin (2026-11-16)**: `apps/web/package.json` ya está en **`next@16.4.5`** — los CVEs de `use cache` (GHSA-mfr8 cross-tenant, GHSA-rhh4 cross-user binary args), SVG (CVE-2026-96889) y Edge HttpOnly cookie están cubiertos. No queda deuda de upgrade de seguridad; `16.4.6` es backport sin advisories nuevos y es opcional.

**Do NOT enable `cacheComponents: true` in CryptoDuels.**

`proxy.ts` genera nonce por request para CSP — arquitectónicamente incompatible con PPR:

- PPR construye el static shell en deploy time: no hay nonce por request disponible.
- Leer `headers()` en el layout para el nonce queda fuera de cualquier cache scope: con Cache Components activo eso obliga a `<Suspense>` (error `Uncached data was accessed outside of <Suspense>`). Dentro de un scope `'use cache'` el error es otro: `next-request-in-use-cache` ([doc del mensaje](https://nextjs.org/docs/messages/next-request-in-use-cache)).
- Wrapping del script con nonce en `<Suspense>` anula su propósito.
- Issue abierta [#89754](https://github.com/vercel/next.js/issues/89754) — «Nonce-based CSP with inline `<head>` scripts is incompatible with cacheComponents» — verificado **abierto** el 2026-11-16. Sin workaround limpio.

**Rule (CSP-7):** Do not enable PPR/`cacheComponents` mientras el CSP nonce-based esté activo.

> **Corolario verificable**: `partialPrefetching: true` no se puede activar "por separado" — requiere `cacheComponents` y rompe la config validation sin él. Si alguien intenta el prefetch shell sin PPR, `pnpm --filter web build` falla. [verified] https://nextjs.org/docs/app/api-reference/config/next-config-js/partialPrefetching

### What IS cacheable in CryptoDuels

| Content | Cache? | Rationale |
|---------|--------|-----------|
| Game metadata (`GAME_META`) | Yes — `cacheLife('max')` | Never changes between deploys (revalidate 30d) |
| Tier configuration | Yes — `cacheLife('days')` | Changes on contract upgrade |
| Static landing page | Yes — `cacheLife('days')` | Marketing copy |
| Legal/FAQ pages | Yes — `cacheLife('weeks')` | Rarely updated |
| Wallet balance | No | Real-time, on-chain |
| Duel state | No | WebSocket-driven |
| Duel prices / entry fees | No | Real-time on-chain, vulnerable a GHSA-68g3/GHSA-4633 cache confusion |

> **Contraint de hosting (Vercel = serverless)**: con el handler in-memory por defecto, las entradas **no persisten entre requests** en serverless (cada request puede caer en otra instancia); el caching de build sí funciona normal. Traducción para CryptoDuels: `use cache` solo paga si el valor se calcula en **prerender** (los 4 primeros de la tabla). Para cache compartido en runtime haría falta `'use cache: remote'` + handler — y hoy no hay ninguno de los dos. [verified] https://nextjs.org/docs/app/api-reference/directives/use-cache#runtime-caching-considerations

### Cache invalidation best practices in CryptoDuels

| Mutation type | Pattern | Rationale |
|---------------|---------|-----------|
| Server Action (crear duelo, depositar) | `updateTag('duel-prices')` | Read-your-own-writes, inmediata |
| Route Handler externo (webhooks, CMS) | `revalidateTag('duel-prices', { expire: 0 })` | Stale nunca servido: el próximo request bloquea y revalida |
| Refresh router del cliente | `refresh()` | Actualizar contadores sin tags |
| Stale-while-revalidate | `revalidateTag('tag', 'max')` | SWSR, revalida al visitar |
| Evitar | `revalidateTag('tag')` sin profile | Deprecated, contribuye a cache confusion (GHSA-68g3) |

### Workaround: `use cache: private`

Permite `cookies()`/`headers()`/`searchParams` dentro del scope cacheado. **Semántica real (docs, no "browser-only")**: en producción **no se guarda en un cache de servidor entre requests** — solo se reusan llamadas coincidentes dentro del mismo request; el router cliente puede retener el output en memoria por el tiempo `stale` del `cacheLife` y **no sobrevive a un reload**. No resuelve el problema del static-shell nonce, pero sirve para datos por usuario post-CSP-rework y para requisitos de compliance donde no se puede refactorizar el paso de argumentos. [verified] https://nextjs.org/docs/app/api-reference/directives/use-cache-private

---

## `use cache` en `proxy.ts` — documentado en estable

> «Proxy does not apply directive transforms, so `use cache` has no effect in Proxy. A function that is cached elsewhere in your application runs as an ordinary function when Proxy imports it. Calling `cacheLife` or `cacheTag` in that function throws because Proxy does not create a cache scope.» [verified] https://nextjs.org/docs/app/api-reference/directives/use-cache#examples · file convention: https://nextjs.org/docs/app/api-reference/file-conventions/proxy

Dos consecuencias para CryptoDuels `proxy.ts` (CSP nonce + auth de redirects):

1. No intentar cachear el cálculo del nonce ni lógica de CSP: no hay cache scope, y `cacheLife`/`cacheTag` ahí **lanzan**.
2. Importar una función cacheada en `proxy.ts` la ejecuta como función normal — el cache no ayuda y el coste se paga igual.

Refuerza la decisión CSP-7: no habilitar `cacheComponents` mientras el CSP nonce-based viva en `proxy.ts`. La restricción la asume también el issue abierto [#89754](https://github.com/vercel/next.js/issues/89754).

## Enable Cache Components (future reference)

```ts
const nextConfig: NextConfig = {
  cacheComponents: true,      // stable — replaces experimental.ppr + experimental.dynamicIO
  partialPrefetching: true,   // en la práctica obligatorio: sin él, warning en build/dev
}
```

> **`partialPrefetching` no es opcional en proyectos nuevos con `cacheComponents: true`.** La doc de `cacheComponents` pide fijarlo explícitamente: dejarlo sin definir **loguea un warning** con Cache Components activo; ambos flags quedarán activos en el próximo major y las opciones se eliminarán. [verified] https://nextjs.org/docs/app/api-reference/config/next-config-js/cacheComponents
>
> **Orden de validación**: `partialPrefetching` *requiere* `cacheComponents`. Sin él, `next dev` y `next build` **lanzan error de config validation**, no un warning. [verified] https://nextjs.org/docs/app/api-reference/config/next-config-js/partialPrefetching

Sincronizar con skill `nextjs16-skills`, skill `security-hardening-app` (CSP-7 re-check post-enable), y skill `next-upgrade` (codemod `migrate-to-cache-components`).

### Next.js 16.3 Top-Level Config Options

#### `partialPrefetching` (stable — no experimental)

```ts
const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true, // stable — prefetch reusable shell POR RUTA, no por link
}
```

Prefetch un shell reutilizable por ruta visible. Click en cualquier link a `/duels` → un solo prefetch del shell. Links a `/duels/1`, `/duels/2` comparten shell. Con `prefetch={true}`, se hace per-link prefetch para contenido extra dependiente de URL data.

Valores: `true` = Partial Prefetching en toda la app · `false` = comportamiento previo (solo apps que adoptaron Cache Components antes de que la feature existiera) · sin definir = `false` + warning. [verified] https://nextjs.org/docs/app/api-reference/config/next-config-js/partialPrefetching

#### `validationLevel` — Instant Navigation (stable)

```ts
const nextConfig: NextConfig = {
  cacheComponents: true,
  experimental: {
    instantInsights: {
      validationLevel: 'warning', // 'manual-warning' = no validación automática
    },
  },
}
```

`validationLevel: 'warning'` (default): valida cada ruta que bloquea la navegación. `manual-warning`: no valida automáticamente, solo segmentos con `export const instant`.

#### `exposeTestingApiInProductionBuild` — e2e testing

```ts
const nextConfig: NextConfig = {
  cacheComponents: true,
  experimental: {
    exposeTestingApiInProductionBuild: true, // necesita para `next start` con instant()
  },
}
```

Habilita `@next/playwright`'s `instant()` helper en CI contra `next build && next start`.

### `varyParams` Tracking — Cached Navigations (Jul 2026 — PR [#92113](https://github.com/vercel/next.js/pull/92113))

```ts
const nextConfig: NextConfig = {
  cacheComponents: true,
  varyParams: ['session', 'theme'], // params explícitos para Vary headers
}
```

**CryptoDuels**: `varyParams` detecta `searchParams`/`params` automáticamente. No se necesita config manual.

### Standalone Mode Server Actions Fix (Jul 2026 — PR [#91711](https://github.com/vercel/next.js/pull/91711))

```ts
const nextConfig: NextConfig = {
  output: 'standalone',
  cacheComponents: true,
}
```

Sin esto, Server Actions pueden fallar con errores de cache resolution en standalone deployment.

### `serverFastRefresh` (Jul 2026 — PR [#91968](https://github.com/vercel/next.js/pull/91968))

```ts
const nextConfig: NextConfig = {
  // experimental: { serverFastRefresh: true } // ← YA NO NECESARIO
  serverFastRefresh: true, // ← top-level a partir de 16.2.x
}
```

---

## Three Content Types

### 1. Static (prerendered at build time)
Pure computations — baked into CDN edge response.

### 2. Cached (`use cache`)

```tsx
import { cacheLife, cacheTag } from 'next/cache'

async function GameMetadata() {
  'use cache'
  cacheLife('days')
  cacheTag('game-meta')
  const meta = await fetchGameConfig()
  return <GameConfigDisplay meta={meta} />
}
```

### 3. Dynamic (Suspense)

```tsx
<Suspense fallback={<DuelListSkeleton />}>
  <ActiveDuels />  {/* Dynamic — wallet-dependent */}
</Suspense>
```

---

## `use cache` Directive — Three Variants

| Directive | Storage | Runtime APIs | Shared | Use case |
|-----------|---------|-------------|--------|----------|
| `'use cache'` | In-memory LRU (server), evictable | No | No | Game metadata, tiers |
| `'use cache: private'` | Reuso intra-request + memoria del router cliente (no persiste reload) | Sí | No (per-request) | Per-user runtime data |
| `'use cache: remote'` | Handler de plataforma (Redis/KV) | No | Sí | Multi-instance shared cache |

Custom handlers: `references/cache-handlers.md`.

> **CryptoDuels**: `use cache: remote` not relevant — `cacheComponents` is OFF. Worker Redis is for matchmaking/sessions, NOT cache handler.

---

## Cache Profiles

### Built-in Profiles

```tsx
// RECOMMENDED: cacheLife ES EXPLICITO en cada use cache scope.
use cache
cacheLife('days')  // siempre explicit
```

```tsx
cacheLife('seconds')  // stale 30s | revalidate 1s | expire 1m  → EXCLUIDO de prerender
cacheLife('minutes')  // stale 5m  | revalidate 1m | expire 1h
cacheLife('hours')    // stale 5m  | revalidate 1h | expire 1d
cacheLife('days')     // stale 5m  | revalidate 1d | expire 1w
cacheLife('weeks')    // stale 5m  | revalidate 1w | expire 30d
cacheLife('max')      // stale 5m  | revalidate 30d | expire 1y
/** default (sin cacheLife) */ // stale 5m | revalidate 15m | expire never
```

> **Corrección 2026-11-16 (los valores previos eran erróneos)**: `stale` es **5 minutos en todos los presets** salvo `seconds`/`default`; `minutes` no son 5m de `expire` sino **1h**; `days` expira en **1 semana**, no 2; **`max` NO es "permanente hasta el próximo deploy"** — es `revalidate: 30d` / `expire: 1y` (y por diseño de cache keys tampoco sobrevive a un deploy nuevo: la key incluye el build ID). [verified] https://nextjs.org/docs/app/api-reference/functions/cacheLife#preset-cache-profiles
>
> **Validación**: si fijas `revalidate` y `expire`, `expire` debe ser mayor que `revalidate` — Next.js lanza error ante configuraciones inválidas.

> **Critical — umbrales de prerender (3 reglas distintas, no una)**:
> 1. `revalidate: 0` **o** `expire < 5min` → excluido del prerender, "dynamic hole" resuelto en request time.
> 2. `stale < 30s` → excluido del prerender (el prefetch expiraría antes del click).
> 3. `stale` entre 30s y 5min → **sí** entra en el prerender pero queda fuera del [App Shell](https://nextjs.org/docs/app/glossary#app-shell) de la ruta.
>
> De los presets solo `seconds` cae en alguno de esos umbrales (su `expire` de 1 minuto). [verified] https://nextjs.org/docs/app/api-reference/functions/cacheLife#prerendering-behavior
>
> **Best practice**: siempre `cacheLife()` explícito — omitirlo hace el lifetime dependiente de los `use cache` anidados y dificulta razonar el comportamiento.

### Inline Configuration

```tsx
cacheLife({ stale: 3600, revalidate: 7200, expire: 86400 })
```

Omitted fields inherit from `'default'` profile.

### Custom Profiles (next.config.ts)

```ts
const nextConfig: NextConfig = {
  cacheComponents: true,
  cacheLife: {
    editorial: { stale: 600, revalidate: 3600, expire: 86400 },
    days: { stale: 3600, revalidate: 900, expire: 86400 }, // override built-in
  },
}
```

Custom profile names work as second arg to `revalidateTag`.

### Dynamic cacheLife from data

```tsx
cacheLife({ revalidate: post.revalidateSeconds ?? 3600 })  // CMS-driven TTL
```

---

## Cache Invalidation

### `cacheTag()` — Tag cached content

```tsx
cacheTag('game-meta', `game-${gameType}`)
```

**Tag limits** (docs 2026-09-29): una sola llamada a `cacheTag()` acepta **hasta 128 tags**, cada uno de **máx 256 chars**. Los tags >256 chars se saltan y los que pasan del 128 en una misma llamada se descartan — ambos casos **loguean un console warning** (no fallan el build). Aplicar el mismo tag varias veces es idempotente. [verified] https://nextjs.org/docs/app/api-reference/functions/cacheTag#good-to-know

### `updateTag()` vs `revalidateTag()`

| | `updateTag` | `revalidateTag` |
|---|---|---|
| **Where** | Server Actions ONLY (no Route Handlers, no Client) | Server Functions + Route Handlers (no Client, no Proxy) |
| **Semantics** | Expira ya: el siguiente request **espera** data fresca, no se sirve stale | Stale-while-revalidate: sirve stale y revalida en background |
| **Use case** | User mutations (read-your-own-writes) | Webhooks, CMS pushes, delayed updates |

**Client cache side effect**: llamar `updateTag`/`revalidateTag`/`revalidatePath`/`refresh` desde un Server Action **limpia el client cache entero inmediatamente**, saltándose el `stale` time — no solo las entradas con tag. [verified] https://nextjs.org/docs/app/api-reference/functions/cacheLife#client-cache-behavior

**La revalidación la dispara un request, no la llamada**: las páginas con ese tag revalidan según se visitan, no todas a la vez. [verified] https://nextjs.org/docs/app/api-reference/functions/revalidateTag

### `revalidateTag(tag, { expire: 0 })` — Immediate expiration en Route Handlers

`updateTag` es Server Actions-only. Para Route Handlers, usar `revalidateTag` con `expire: 0` para expiración inmediata:

```ts filename="app/api/webhooks/stripe/route.ts"
import { revalidateTag } from 'next/cache'

export async function POST(req: Request) {
  revalidateTag('duel-prices', { expire: 0 })  // stale nunca servido: el próximo request bloquea y revalida
}
```

`{ expire: 0 }` = "no sirvas stale nunca, el próximo request es un blocking revalidate/cache miss". Se usa cuando el caller necesita el dato fuera ya y no puede llamar a `updateTag`. Con un profile (`'max'`) el segundo argumento fija **cuánto tiempo se puede servir stale** — solo se lee su `expire`. [verified] https://nextjs.org/docs/app/api-reference/functions/revalidateTag#revalidation-behavior

### `refresh()` — Refrescar router del cliente

Nuevo en 16.2. Solo Server Actions. Limpia router cache del cliente sin tags:

```ts filename="app/actions.ts"
'use server'

import { refresh } from 'next/cache'

export async function markDuelRead(id: string) {
  await db.duels.markRead(id)
  refresh()  // actualiza conteos/notificaciones en header
}
```

> **Deprecation**: la forma `revalidateTag('tag')` de un solo argumento está deprecada y equivale a `{ expire: 0 }`. Hoy funciona si se suprimen los errores de TypeScript, pero puede desaparecer. Migrar a `updateTag` (en Server Actions) o a `revalidateTag('tag', 'max')`. Usar la forma single-arg contribuye a cache confusion (GHSA-68g3, GHSA-4633). [verified] https://nextjs.org/docs/app/api-reference/functions/revalidateTag#revalidation-behavior

---

## Next.js 16.4.0 — Cambios Estables

16.4.0 publicado 07 Oct 2026 como "Latest" en npm dist-tag latest. [verified] https://registry.npmjs.org/-/package/next/dist-tags | https://github.com/vercel/next.js/releases

### Breaking: Legacy PPR code paths removidos

- `experimental.ppr` eliminado de next.config — Cache Components es ahora la única señal interna de PPR ([#96868](https://github.com/vercel/next.js/pull/96868), [#96827](https://github.com/vercel/next.js/pull/96827)).
- Si el proyecto aún tiene `experimental.ppr` en next.config, debe migrar a `cacheComponents: true`.
- **CryptoDuels**: No afecta — `cacheComponents` ya está documentado como OFF (CSP-7), no se usa PPR.

### Fix: Server Actions en rutas dynamic PPR fallback ([#96932](https://github.com/vercel/next.js/pull/96932))

Server Actions en rutas que fallback a `dynamic` dentro de un layout PPR ahora funcionan correctamente. Previo a 16.4, las llamadas a Server Actions desde componentes dinámicos en rutas PPR podían fallar con errores de cache resolution.

### Fix: Stale data after navigation ([#95439](https://github.com/vercel/next.js/pull/95439))

Bug donde datos cacheados podían persistir tras navegación después de una revalidación. Las rutas que usan `revalidateTag` ahora invalidan correctamente el cache del cliente durante la navegación.

### Fix: `use cache` over/under-invalidation (dev) ([#96235](https://github.com/vercel/next.js/pull/96235))

Arreglado comportamiento de invalidación en desarrollo — entradas cacheadas podían ser invalidadas incorrectamente o no invalidadas según el orden de los tags.

### New: Guía de autenticación con Cache Components

Next.js 16.4 incluye guía oficial para usar Cache Components con autenticación (cookies/sesiones) — patrón relevante para CryptoDuels cuando se remueva CSP-7 en el futuro.

### New: `next analyze` export

Nueva herramienta `next analyze` para analizar el bundle y detectar dependencias grandes. [doc #99738](https://github.com/vercel/next.js/issues/99738).

### New: Instant Navigation quick start

Guía quick-start para Instant Navigations (estable en 16.3, ahora documentada como feature principal).

### New: Client-side fetching guide

Nueva guía oficial de client-side fetching, complementa la docs de `use cache`.

### Canary-gated en 16.4+

- `create-next-app` opción Cache Components ([#97695](https://github.com/vercel/next.js/pull/97695)) — ahora en stable.
- `next analyze` export ([doc #99738](https://github.com/vercel/next.js/issues/99738)) — ahora en stable.
- `durableUseCacheEntries` expuesto en workStore ([#97926](https://github.com/vercel/next.js/pull/97926)) — ahora en stable.
- `navigation()` fixes en prospective prerenders PPF ([#98000](https://github.com/vercel/next.js/pull/98000)) — ahora en stable.
- **`use cache` keys más granulares** ([#95233](https://github.com/vercel/next.js/pull/95233)) — SOLO en canary, NO afirmar como estable.

### Nota: CVE fixture bump en canary

Fix de CVE-2026-94483 en canary ([#99838](https://github.com/vercel/next.js/pull/99838)). Solo canary: no aplica a CryptoDuels, que pinea la linea 16.4.x estable. No afirmar alcance sin advisory oficial.

---

## Next.js 16.4.1 — Security Release (URGENTE)

16.4.1 publicado 2026-10-09 como security release. **OBLIGATORIO UPGRADE.** [release notes](https://github.com/vercel/next.js/releases/tag/v16.4.1)

### Critical: RCE en `use cache` functions returning typed arrays — GHSA-673q-mjm6-r5xr

See Security Advisories section above for full details and CryptoDuels audit checklist.

### Critical: RCE en Image Optimization SVG — CVE-2026-96889 / GHSA-2464-fhr4-w9xw

See Security Advisories section above.

---

## Next.js 16.4.2 — Bugfix Release

16.4.2 publicado 2026-10-14 como bugfix-only. [release notes](https://github.com/vercel/next.js/releases/tag/v16.4.2)

- No breaking changes.
- No security advisories.
- Supersede a 16.4.1 (que incluye los CVEs arriba).
- **CryptoDuels**: 16.4.2 recomendado como mínimo (16.4.1 con CVEs crítico). Hoy el pin es 16.4.5.

---

## Next.js 16.4.4 — Bugfix Release (2026-11-02)

[release notes](https://github.com/vercel/next.js/releases/tag/v16.4.4)

- **CSP nonce en bootstrap con Turbopack + PPR (#100907)**: el nonce ya se aplica correctamente al bootstrap cuando PPR está activo con Turbopack.
  - **CryptoDuels**: relevante para CSP-7 cuando se remueva la restricción en el futuro.
- No breaking changes.
- **Next reemplaza jsonwebtoken por fast-jwt (#100885)**: no relevante para CryptoDuels.

---

## Next.js 16.4.5 — Security Release (2026-11-03) — OBLIGATORIO

[release notes](https://github.com/vercel/next.js/releases/tag/v16.4.5) · 7 CVEs moderate

### GHSA-mfr8-8qww-v76h — Disclosure cross-tenant en `use cache`/`unstable_cache` (Moderate)

Cross-tenant disclosure permite a un tenant ver datos cacheados de otro tenant. **Exactamente el patrón de CryptoDuels**: cachear datos por jugador/duelo, donde diferentes jugadores acceden a datos cacheados con keys similares.

**Mitigación**: UPGRADE a 16.4.5+ obligatorio.

### GHSA-rhh4-g77r-r9qj — Disclosure cross-user con binary args en cache keys (Moderate)

Binary args en cache keys puede causar disclosure entre usuarios.

**Mitigación**: UPGRADE a 16.4.5+ obligatorio.

### Cache poisoning via placeholder route params

Placeholder params en rutas dinámicas pueden causar cache poisoning si un usuario malicioso controla los params.

**Mitigación**: UPGRADE a 16.4.5+ obligatorio. Auditar los `use cache` que usen `params` de rutas.

### Bypass de validacion SVG en Image Optimization (Moderate)

Bypass en validación de SVG. Solo relevante si CryptoDuels procesa SVGs controlados por usuario via Image Optimization.

### Exposicion de cookie HttpOnly en Edge runtime (Moderate)

Cookies HttpOnly expuestas en Edge. CryptoDuels: Server Actions deben usar Node.js, no Edge runtime.

### Inyeccion de respuesta cross-client (Moderate)

Inyección de respuesta entre clientes.

### CryptoDuels: estado — pin ya en 16.4.5

Todos los CVEs de 16.4.5 son moderados pero tocan el patrón exacto de CryptoDuels (cachear datos por jugador/duelo). El pin `apps/web/package.json` ya está en 16.4.5 (verificado 2026-11-16), así que **no queda acción de seguridad pendiente**. Lo que sí sigue vigente: **no introducir `use cache` con datos por jugador sin revisar esta sección** — con `cacheComponents` OFF el vector no existe, y es la razón número dos (tras CSP-7) para no habilitarlo mientras no haya una política de cache keys por usuario.

---

## Next.js 16.4.6 — LTS Active (2026-11-09)

[release notes](https://github.com/vercel/next.js/releases/tag/v16.4.6)

- **Auto-compresion de respuestas de Route Handlers (#101280)**: respuesta comprimen automaticamente. No breaking.
- **Fixes de GC/fuga de memoria en Turbopack dev (#100279, #100370, #101308)**: relevante solo para dev.
- No breaking changes. 16.4.4 y 16.4.6 son backports de bugfixes sin breaking changes entre 16.4.3 y 16.4.6.
- **CryptoDuels**: 16.4.6 es LTS active; el pin (`16.4.5`) ya cubre todos los advisories. Subir a 16.4.6 es housekeeping, no seguridad — hacerlo junto al próximo bump de `next`/`@next/bundle-analyzer` (van pinneados a la misma versión en `apps/web/package.json`).

---

## Nested `use cache` Behavior

- **El lifetime del cache externo gana**, sea más largo o más corto que el interno. Un `cacheLife` explícito siempre tiene precedencia.
- Cada nivel mantiene su propio set de tags; invalidar el tag interno no invalida el externo.
- **Implicación**: `cacheLife('days')` anidado dentro de `cacheLife('max')` se comporta como `'max'`.
- **Error de build**: anidar un cache short-lived (`revalidate: 0` o `expire < 5min`) dentro de un `use cache` **sin `cacheLife` explícito** es un error durante el prerender — sin la declaración exterior, la vida corta se propagaría silenciosamente. El scope interno puede venir de un módulo importado o de una dependencia de terceros. Fix: declarar `cacheLife` en el scope externo. [verified] https://nextjs.org/docs/app/api-reference/functions/cacheLife#nested-short-lived-caches

See `references/cache-handlers.md` for nesting examples.

---

## Runtime Data Constraint

Cannot access `cookies()`, `headers()`, or `searchParams` inside `use cache`. Pass as arguments. La restricción **sigue la call stack**: un helper que la función cacheada llama y que lee uno de esos APIs falla igual, con el error `next-request-in-use-cache`. En una ruta dinámica el fallo aparece en runtime — puede pasar `next build` y romper en `next start`. [verified] https://nextjs.org/docs/app/api-reference/directives/use-cache#request-time-apis

Exception: `'use cache: private'` allows them but no hay cache de servidor entre requests (ver sección arriba).

Pass runtime values as props:

```tsx
async function ProfileContent() {
  const session = (await cookies()).get('session')?.value
  return <CachedContent sessionId={session} />
}

async function CachedContent({ sessionId }: { sessionId: string }) {
  'use cache'
  // sessionId becomes part of the cache key
  const data = await fetchUserData(sessionId)
  return <div>{data}</div>
}
```

---

## `connection()` — Deferring to Request Time

### Runtime data (random, timestamps)

Para `Math.random()`, `Date.now()`, `crypto.randomUUID()`: usar `await connection()` + `<Suspense>`:

```tsx
import { connection } from 'next/server'

async function UniqueContent() {
  await connection()
  const uuid = crypto.randomUUID()
  return <p>Request ID: {uuid}</p>
}

export default function Page() {
  return (
    <Suspense fallback={<p>Loading...</p>}>
      <UniqueContent />
    </Suspense>
  )
}
```

O usar `use cache` para compartir valor entre usuarios (build-time constant).

### Runtime `process.env` con `connection()`

Para evitar inlining de build-time (Docker multi-env): `await connection()` antes de leer env vars en `use cache`:

```tsx
import { connection } from 'next/server'

async function MyRoute() {
  'use cache'
  await connection()  // opta a render dinámico — env evaluado en runtime
  const config = process.env.RUNTIME_CONFIG
  return <div>{config}</div>
}
```

Nota: `serverRuntimeConfig`/`publicRuntimeConfig` eliminados en v16. Usar `process.env` directo (server) o `NEXT_PUBLIC_` prefix (client) + `connection()` para runtime.

---

## Serialization & Cache Keys — regla de seguridad

Argumentos y return values deben ser serializables (React Server Components para argumentos, más restrictivo; Client Components para returns). [verified] https://nextjs.org/docs/app/api-reference/directives/use-cache#serialization

| | Tipos |
|---|---|
| **Soportados (args y returns)** | primitives, plain objects, arrays, `Date`, `Map`, `Set`, **`TypedArray`, `ArrayBuffer`** |
| **Solo pass-through** | React elements, Server Actions |
| **No soportados** | class instances, `Symbol`, `WeakMap`/`WeakSet`, **`URL` instances**, funciones (salvo pass-through) |

**Por qué importa en CryptoDuels (16.4.5)**: los valores binarios (`Uint8Array`, `ArrayBuffer`, `DataView`) son argumentos **legítimos y soportados**, así que entran al cálculo de la cache key. De ahí salen dos de los moderates de 16.4.5 — GHSA-rhh4 (cross-user disclosure con binary args en la key) y GHSA-673q (RCE con returns `TypedArray`). Con `cacheComponents` OFF nada de esto se ejecuta, pero es el argumento para **no** pasar buffers/bytes a `use cache` el día que se habilite: si hay que pasar bytes (seeds, hashes, blobs), serializar a `string` hex/base64 en el borde. Coherente con el invariante del repo de que `BigInt` viaja como `string`, nunca como número ni binario.

---

## Troubleshooting

- **Verbose cache logging**: `NEXT_PRIVATE_DEBUG_CACHE=1 pnpm --filter web dev` (también loguea ISR).
- **Console logs con prefijo `Cache`** en dev = replay de logs de funciones cacheadas.
- **Build colgado 50s**: `Filling a cache during prerender timed out, likely because request-specific arguments such as params, searchParams, cookies() or uncached data were used inside "use cache"` — un Promise de runtime se creó fuera del boundary (pasado como prop, por closure, o desde un `Map` compartido). Leer `cookies()`/`headers()` directo dentro de `use cache` **no** espera 50s: falla al instante con `next-request-in-use-cache`.
- **Platform support**: Node server y Docker = sí; static export = **no**.

[verified] https://nextjs.org/docs/app/api-reference/directives/use-cache#troubleshooting · https://nextjs.org/docs/app/api-reference/directives/use-cache#platform-support

---

## Material de referencia

El contenido de profundidad de este documento vive en [`references/instant-navigations-stable-in-16-3.md`](references/instant-navigations-stable-in-16-3.md): Instant Navigations (stable in 16.3), Known Issues & Limitations, Migration from `unstable_cache`, References. Handlers custom para `use cache: remote`: [`references/cache-handlers.md`](references/cache-handlers.md).
