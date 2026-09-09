---
name: next-cache-components
description: Next.js 16 Cache Components — PPR, use cache, cacheLife, cacheTag, updateTag, revalidateTag, Instant Navigations, Partial Prefetching
scope: frontend
auto_invoke:
  - "Use when relevant: Next.js 16 Cache Components - PPR, use cache directive, cacheLife, cacheTag, updateTag"
---

# Cache Components (Next.js 16.3+)

> Verificado: 2026-08-31 contra Next.js 16.3.4 (latest stable, Aug 31 2026 — follow-up de 16.3.3 que re-habilita AVIF Image Optimization ([#97949](https://github.com/vercel/next.js/pull/97949)), sin breaking changes; fuente: https://github.com/vercel/next.js/releases/tag/v16.3.4). Pin `^16.3.2` del proyecto resuelve a 16.3.4. 16.3.3 fue security release — 2 Critical CVEs: RCE on Windows, RCE via AVIF image opt. PPR no cambia constraint CSP-7 (#89754 sigue open).
> Canary watch-list (16.4.0, aún NO stable — no tratar como disponible): opción Cache Components en create-next-app ([#97695](https://github.com/vercel/next.js/pull/97695), canary.10), cache keys más granulares para `use cache` ([#95233](https://github.com/vercel/next.js/pull/95233), canary.11), `durableUseCacheEntries` expuesto en workStore ([#97926](https://github.com/vercel/next.js/pull/97926), canary.10), fixes de `navigation()` en prospective prerenders PPF ([#98000](https://github.com/vercel/next.js/pull/98000), canary.11). Sin promoción de Cache Components a stable entre 2026-08-26 y 2026-08-31; fuente: https://github.com/vercel/next.js/releases
> Actualizaciones recientes: release estable 16.3 (Jun 25, 2026), `partialPrefetching` stable (no experimental), `instant` route config, `validationLevel` config, `exposeTestingApiInProductionBuild` e2e testing, `Link prefetch={true}` per-link, `PageProps` type, Navigation Inspector estable, `@next/playwright` instant() estable, `blocking-*` insights, `cacheComponents` stable, `catchError()` custom error boundaries, `next/root-params`, Better ISR, `experimental.useOffline`, Rust-based React Compiler (34% cold / 46% warm faster), immutable static assets, TS 7 type checking, Turbopack build cache.

PPR (Partial Prerendering) con Cache Components habilita static shell + dynamic holes. `use cache`, `cacheLife`, `cacheTag`, `revalidateTag`, `updateTag` son APIs estables. `cacheComponents` reemplaza `experimental.ppr` + `experimental.dynamicIO`. `partialPrefetching` prefetch reutilizable shell por ruta (no por link).

**Three directives**: `'use cache'` (in-memory LRU), `'use cache: private'` (browser-only), `'use cache: remote'` (durable shared cache).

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
**Mitigación**: En >=16.3.4 AVIF vuelve a ser seguro — la prohibición de usar AVIF queda OBSOLETA. Solo para deployments forzados a <=16.3.3: NO usar formato AVIF. UPGRADE a 16.3.4 obligatorio (16.3.3 es el mínimo absoluto con el parche).

### GHSA-68g3-v927-f742 — Cache Confusion of Response Bodies (Moderate)
Response bodies pueden ser malinterpretados entre cache y no-cache.
**Mitigación**: tags y cacheLife profiles explícitos, usar `updateTag` para mutations, no `revalidateTag` solo.

### GHSA-4633-3j49-mh5q — Cache Confusion (Moderate)
Otra variante de cache confusion.
**Mitigación**: misma que GHSA-68g3.

### GHSA-4c39-4ccg-62r3 — Unbounded Server Action Payload in Edge (Moderate)
DoS por consumo de memoria con Server Actions en Edge.
**Mitigación**: usar Node.js runtime para Server Actions. NO configurar `runtime: 'edge'` en Server Action route handlers.

### CVEs adicionales
GHSA-mg66-mrh9-m8jx (High, DoS), GHSA-wfc6-r584-vfw7 (Moderate, cache poisoning), GHSA-ffhc-5mcf-pf4q (Moderate, XSS via CSP nonces).

---

## CryptoDuels Usage Constraints

**Do NOT enable `cacheComponents: true` in CryptoDuels.**

`proxy.ts` generates per-request nonce for CSP headers — architecturally incompatible with PPR:

- PPR builds static HTML shell at deploy time. No access to per-request nonce.
- Reading `headers()` inside layout for nonce throws `"Uncached data accessed outside of <Suspense>"`.
- Wrapping nonce script in `<Suspense>` defeats its purpose.
- Open bug: [issue #89754](https://github.com/vercel/next.js/issues/89754) — no clean workaround as of 2026.

**Rule (CSP-7):** Do not enable PPR/`cacheComponents` while nonce-based CSP is active.

### What IS cacheable in CryptoDuels

| Content | Cache? | Rationale |
|---------|--------|-----------|
| Game metadata (`GAME_META`) | Yes — `cacheLife('max')` | Never changes between deploys |
| Tier configuration | Yes — `cacheLife('days')` | Changes on contract upgrade |
| Static landing page | Yes — `cacheLife('days')` | Marketing copy |
| Legal/FAQ pages | Yes — `cacheLife('weeks')` | Rarely updated |
| Wallet balance | No | Real-time, on-chain |
| Duel state | No | WebSocket-driven |
| Duel prices / entry fees | No | Real-time on-chain, vulnerable to GHSA-68g3/GHSA-4633 cache confusion |

### Cache invalidation best practices in CryptoDuels

| Mutation type | Pattern | Rationale |
|---------------|---------|-----------|
| Server Action (crear duelo, depositar) | `updateTag('duel-prices')` | Read-your-own-writes, inmediata |
| Route Handler externo (webhooks, CMS) | `revalidateTag('duel-prices', { expire: 0 })` | Expiración inmediata sin revalidación |
| Refresh router del cliente | `refresh()` | Actualizar contadores sin tags |
| Stale-while-revalidate | `revalidateTag('tag', 'max')` | SWSR, revalida al visitar |
| Evitar | `revalidateTag('tag')` sin profile | Deprecated, contribuye a cache confusion (GHSA-68g3) |

### Workaround: `use cache: private`

Allows `headers()`/`cookies()` inside cached scope, stored browser-only. Does NOT solve PPR static-shell nonce problem, but useful for per-user runtime data post-CSP-rework.

---

## Enable Cache Components (future reference)

```ts
const nextConfig: NextConfig = { cacheComponents: true } // stable — replaces experimental.ppr
```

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
| `'use cache'` | In-memory LRU (server) | No | No | Game metadata, tiers |
| `'use cache: private'` | Browser memory | Yes | N/A | Per-user runtime data |
| `'use cache: remote'` | External handler (Redis/KV) | No | Yes | Multi-instance shared cache |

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
cacheLife('seconds')  // ⚠️ Short-lived → dynamic hole (auto-excluded from prerender)
cacheLife('minutes')  // stale: 1m, revalidate: 1m, expire: 5m
cacheLife('hours')    // stale: 1h, revalidate: 1h, expire: 1d
cacheLife('days')     // stale: 1d, revalidate: 1d, expire: 2w
cacheLife('weeks')    // stale: 1w, revalidate: 1w, expire: 30d
cacheLife('max')      // effectively permanent until next deploy
```

> **Critical**: `'seconds'`, `revalidate: 0`, or `expire < 5 minutes` → **dynamic hole**. Use `'minutes'`+ for PPR.
>
> **Best practice**: Siempre usar `cacheLife()` explicito. `next build` produce warnings si no se especifica.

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

**Tag limits**: max 256 chars per tag, max 128 tags per entry.

### `updateTag()` vs `revalidateTag()`

| | `updateTag` | `revalidateTag` |
|---|---|---|
| **Where** | Server Actions ONLY | Server Actions + Route Handlers |
| **Semantics** | Immediate expire (no stale) | Stale-while-revalidate |
| **Use case** | User mutations (read-your-own-writes) | Webhooks, CMS pushes, delayed updates |

**Client cache side effect**: calling `updateTag`/`revalidateTag`/`router.refresh()` from a Server Action **clears the entire client-side router cache** — not just tagged entries.

### `revalidateTag(tag, { expire: 0 })` — Immediate expiration en Route Handlers

`updateTag` es Server Actions-only. Para Route Handlers, usar `revalidateTag` con `expire: 0` para expiración inmediata:

```ts filename="app/api/webhooks/stripe/route.ts"
import { revalidateTag } from 'next/cache'

export async function POST(req: Request) {
  revalidateTag('duel-prices', { expire: 0 })  // expira ya — cliente ve dato nuevo SIN stale
}
```

`{ expire: 0 }` es SEMANTICAMENTE diferente a `updateTag` — no genera revalidación automática, solo invalida entrada. Cliente hace refetch en próxima interacción.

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

> **Deprecation**: `revalidateTag('tag')` single-arg form deprecated. Always pass profile (`revalidateTag('tag', 'max')`) or `{ expire }`. Single-arg usage contribuye a cache confusion (GHSA-68g3, GHSA-4633).

---

## Nested `use cache` Behavior

- **Outer cache's lifetime always wins** — inner declarations ignored when nested.
- Each level maintains its own tag set; invalidating inner tag does not invalidate outer.
- **Implication**: nesting `cacheLife('days')` inside `cacheLife('max')` effectively makes it `'max'`.

See `references/cache-handlers.md` for nesting examples.

---

## Runtime Data Constraint

Cannot access `cookies()`, `headers()`, or `searchParams` inside `use cache`. Pass as arguments.

Exception: `'use cache: private'` allows them but storage is browser-only.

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

## Instant Navigations (stable in 16.3)

> CryptoDuels: NO habilitar hasta que CSP-7 se resuelva.

### Quick start (cuando `cacheComponents: true`)

```ts filename="next.config.ts"
const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
}
```

### How it works

- `use cache` → navigation instantánea (cached)
- `<Suspense>` → navigation instantánea con loading shell (streaming)
- `export const instant = false` → bloquea navegación (opt-out)

### `Link prefetch={true}` — Per-link prefetching

Con `partialPrefetching` activo, se prefetchea un shell POR RUTA. Para prefetchear más contenido dependiente de URL data:

```tsx
<Link href="/duels/123" prefetch>
  Duel 123
</Link>
```

`prefetch={true}` hace per-link prefetch: resuelve `params` y `searchParams` del link antes del click, incluyendo contenido cached dependiente de URL.

### Instant Insights (dev overlay)

Validation surface errores con fix cards:
- **Stream** con `<Suspense>` → loading shell instantáneo
- **Cache** con `'use cache'` → UI cached instantánea
- **Block** con `export const instant = false` → desactiva instant navigation

Error insights más granulares en 16.3:
- `blocking-route` → ruta que bloquea navegación
- `blocking-prerender-random` → `Math.random()` / `crypto.randomUUID()` en prerender
- `blocking-prerender-current-time` → `Date.now()` en prerender
- `blocking-prerender-crypto` → crypto operations en prerender

### Navigation Inspector (DevTools)

Congela la navegación en el loading shell para ver qué se prefetchea. Disponible cuando `cacheComponents: true`.

### Testing con `@next/playwright`

```ts filename="e2e/navigation.test.ts"
import { test, expect } from '@playwright/test'
import { instant } from '@next/playwright'

test('lobby navigation is instant', async ({ page }) => {
  await page.goto('/lobby')
  await instant(page, async () => {
    await page.click('a[href="/duels/123"]')
    await page.waitForURL((url) => url.pathname === '/duels/123')
    await expect(page.locator('h1')).toContainText('Duel 123')
    await expect(page.getByText('Checking inventory...')).toBeVisible()
  })
  await expect(page.getByText('Ready')).toBeVisible()
})
```

Producir CI requiere `exposeTestingApiInProductionBuild: true`.

### `PageProps` type pattern

```tsx
export default function ProductPage(props: PageProps<'/store/[slug]'>) {
  return (
    <Suspense fallback={<p>Loading product...</p>}>
      <ProductInfo params={props.params} />
    </Suspense>
  )
}

type Params = PageProps<'/store/[slug]'>['params']

async function ProductInfo({ params }: { params: Params }) {
  const { slug } = await params
  const product = await getProduct(slug)
  return <h1>{product.name}</h1>
}
```

### `instant = false` route config

```tsx filename="app/dashboard/layout.tsx"
export const instant = false
```

Opta el segmento fuera de validación instantánea. Navegación bloquea en servidor.

---

## Known Issues & Limitations

- **Navigation stalls**: `cacheComponents: true` + `next-intl` causes 30s–3min stalls (#94550). Audit every `"use cache"` for request-time API leaks.
- **Edge runtime not supported** — requires Node.js
- **Static export (`output: 'export'`) not supported**
- **`Math.random()` / `Date.now()`** inside `use cache` execute at build time
- **`dynamic` route config incompatible with `cacheComponents`**
- **`unstable_cache` is legacy** — replace with `use cache`
- **Testing**: `next dev` caching differs from production. Test with `next build && next start`.
- **cacheHandlers keys include deployment ID** (16.2.6+): multi-deployment environments scope per-deployment.
- Todos los bugs de 16.3 Preview se resolvieron en el stable release (Jun 25, 2026).
---

## Migration from `unstable_cache`

```tsx
// Before: unstable_cache(['key'], { tags, revalidate })
// After:
async function getCachedTiers() {
  'use cache'
  cacheTag('tier-config')
  cacheLife('days')
  return fetchTiers()
}
```

### Incremental Adoption Path (Next.js 16.3+)

Staged migration workflow. **Nunca convertir todo de golpe.**

| # | Fase | Validación | Acción |
|---|---|-----------|--------|
| 0 | **Enable flag** | `cacheComponents: true` sin errores de build | `next build` limpio |
| 1 | **Validate** | Verificar cada route que NO tenga sync IO | `next build` — si falla → **stop** |
| 2 | **Opt out** | Routes problemáticas → `export const instant = false` | `next build` limpio |
| 3 | **Fix sync IO** | Mover `cookies()`/`headers()` a `<Suspense>` + `connection()` o Client Component | `next build` limpio |
| 4 | **Convert route-by-route** | Cada route convertida individualmente | Cada route bajo `.next/dev` |

> **Critical**: Synchronous IO prerender errors (ej. `cookies()` en layout) NO se pueden defer con `instant = false`. Fix obligatorio: `await connection()` + `<Suspense>` wrapping, O mover a Client Component.

---

## References

- [Caching (Getting Started)](https://nextjs.org/docs/app/getting-started/caching)
- [use cache Directive](https://nextjs.org/docs/app/api-reference/directives/use-cache)
- [use cache: private Directive](https://nextjs.org/docs/app/api-reference/directives/use-cache-private)
- [use cache: remote Directive](https://nextjs.org/docs/app/api-reference/directives/use-cache-remote)
- [cacheComponents Config](https://nextjs.org/docs/app/api-reference/config/next-config-js/cacheComponents)
- [cacheLife](https://nextjs.org/docs/app/api-reference/functions/cacheLife)
- [cacheTag](https://nextjs.org/docs/app/api-reference/functions/cacheTag)
- [updateTag](https://nextjs.org/docs/app/api-reference/functions/updateTag)
- [revalidateTag](https://nextjs.org/docs/app/api-reference/functions/revalidateTag)
- [connection()](https://nextjs.org/docs/app/api-reference/functions/connection)
- [Instant Navigation Guide](https://nextjs.org/docs/app/guides/instant-navigation)
- [Optimizing Prefetching](https://nextjs.org/docs/app/guides/optimizing-prefetching)
- [PPR Platform Guide](https://nextjs.org/docs/app/guides/ppr-platform-guide)
- [Upgrading to Next.js 16](https://nextjs.org/docs/app/guides/upgrading/version-16)
- [Migrating to Cache Components](https://nextjs.org/docs/app/guides/migrating-to-cache-components)
- [Next.js 16 Release Notes](https://nextjs.org/blog/next-16)
- [Next.js 16.2 Release Notes](https://nextjs.org/blog/next-16-2)
- [Next.js 16.3 Instant Navigations](https://nextjs.org/blog/next-16-3-instant-navigations)
- [Next.js 16.3 AI Improvements](https://nextjs.org/blog/next-16-3-ai-improvements)
- [GH Issue #89754: Nonce-based CSP incompatibility](https://github.com/vercel/next.js/issues/89754)
- [GH Discussion #94550: Navigation stalls](https://github.com/vercel/next.js/discussions/94550)
- [refresh() — Server Action router refresh](https://nextjs.org/docs/app/api-reference/functions/refresh)
- [Environment Variables — runtime with connection()](https://nextjs.org/docs/app/guides/environment-variables)
- [PR #95325 — Incremental adoption path](https://github.com/vercel/next.js/pull/95325)
- [PR #95311 — Explicit cacheLife recommendation](https://github.com/vercel/next.js/pull/95311)
- [PR #95760 — revalidateTag { expire: 0 } for route handlers](https://github.com/vercel/next.js/pull/95760)
- [PR #92113 — varyParams tracking](https://github.com/vercel/next.js/pull/92113)
- [PR #91968 — serverFastRefresh top-level](https://github.com/vercel/next.js/pull/91968)
- [PR #91711 — Server Actions cache fix standalone](https://github.com/vercel/next.js/pull/91711)
- [CVE GHSA-68g3-v927-f742 — Cache Confusion of Response Bodies](https://github.com/vercel/next.js/security/advisories)
- [CVE GHSA-4633-3j49-mh5q — Cache Confusion](https://github.com/vercel/next.js/security/advisories)
- [CVE GHSA-4c39-4ccg-62r3 — Unbounded Server Action Payload in Edge](https://github.com/vercel/next.js/security/advisories)
- [CVE GHSA-p293-qw3h-jr36 — RCE on Windows (Critical, 16.3.3)](https://github.com/vercel/next.js/security/advisories/GHSA-p293-qw3h-jr36)
- [CVE GHSA-2xp9-vwfh-vxw4 — RCE via AVIF Image Optimization (Critical, 16.3.3)](https://github.com/vercel/next.js/security/advisories/GHSA-2xp9-vwfh-vxw4)
- [August 2026 Security Release (16.3.3)](https://nextjs.org/blog/august-2026-security-release)
- [Next.js v16.3.4 Release — AVIF re-enabled (#97949)](https://github.com/vercel/next.js/releases/tag/v16.3.4)
- [Next.js Releases — 16.4.0 canary watch-list (#97695, #95233, #97926, #98000)](https://github.com/vercel/next.js/releases)
- [Next.js 16.3 Release Notes](https://nextjs.org/blog/next-16-3)