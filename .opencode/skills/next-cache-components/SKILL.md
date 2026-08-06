---
name: next-cache-components
description: Next.js 16 Cache Components - PPR, use cache directive, cacheLife, cacheTag, updateTag
scope: frontend
auto_invoke:
  - "Use when relevant: Next.js 16 Cache Components - PPR, use cache directive, cacheLife, cacheTag, updateTag"
---

# Cache Components (Next.js 16.2+)

> Verificado: 2026-08-03 contra Next.js ^16.2.12 (stable). 16.3 en preview — Instant Navigations, Partial Prefetching, Actionable Errors. No cambia constraint CSP-7.
> Actualizaciones recientes: CVEs de seguridad 16.2.11 (Jul 27), `revalidateTag` con perfil cacheLife semantics (Jul 14+), `updateTag` read-your-own-writes best practice (Jul 14), `revalidateTag` `{ expire: 0 }` (Jul 14), `refresh()` API (Jul 14), `connection()` runtime env (Jul 14), explicit `cacheLife` recommendation (Jul 1), incremental adoption path (Jul 10), `varyParams` tracking para Cached Navigations (Jul 20+), `serverFastRefresh` como config top-level (Jul 20+), Server Actions fix con `cacheComponents` en standalone mode (Jul 13+).

Cache Components enable Partial Prerendering (PPR) — mix static, cached, and dynamic content. Stable in Next.js 16: `cacheLife`, `cacheTag`, `revalidateTag`, `updateTag` no longer `unstable_`. `cacheComponents` replaces `experimental.ppr` + `experimental.dynamicIO`.

**Three directives stable**: `use cache` (in-memory LRU), `use cache: private` (browser-only, runtime APIs OK), `use cache: remote` (durable shared cache).

---

## Security Advisories — Next.js 16.2.11 (Critical)

> **Fecha verificación**: 2026-07-27. Todos verificados contra advisories oficiales.

### GHSA-68g3-v927-f742 — Cache Confusion of Response Bodies (Moderate)
Response bodies pueden ser malinterpretados entre cache y no-cache en ciertas combinaciones de directivas. **Impacto**: posible servir contenido out-of-sync.
**Mitigación**: asegurar que tags y cacheLife profiles están explícitos, no usar `revalidateTag` solo — combinar con `updateTag` para mutations.
[Fuente](https://github.com/vercel/next.js/security/advisories)

### GHSA-4633-3j49-mh5q — Cache Confusion (Moderate)
Otra variante de cache confusion en response bodies. Se aplica al mismo patr root pero con diferentes combinaciones de `use cache` directives.
**Mitigación**: misma que GHSA-68g3 — explicitar siempre tags y profiles.
[Fuente](https://github.com/vercel/next.js/security/advisories)

### GHSA-4c39-4ccg-62r3 — Unbounded Server Action Payload in Edge (Moderate)
Server Actions ejecutadas en Edge runtime sin límites de payload pueden causar DoS por consumo de memoria.
**Impacto**: CryptoDuels — si proxy.ts delega algún Server Action a Edge runtime (no es el caso actual, TODO verificar cuando se muevan Server Actions a Edge), este es un riesgo.
**Mitigación**: usar Node.js runtime para Server Actions (default). NO configurar `runtime: 'edge'` en Server Action route handlers.
**CryptoDuels rule**: Server Actions en `app/actions/` o `app/api/` deben usar `export const runtime = 'nodejs'` explícitamente si se mueven a edge en el futuro.
[Fuente](https://github.com/vercel/next.js/security/advisories)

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

Cuando se hace mutation (crear duelo, depositar USDC, retirar) y se invalida cache, usar el patrón correcto:

- **Server Action mutations** (crear duelo, depositar): usar `updateTag('duel-prices')` para invalidacion inmediata (read-your-own-writes). El cliente ve el resultado al instante tras la mutation.
- **Route Handlers externos** (webhooks, CMS): usar `revalidateTag('duel-prices', { expire: 0 })` para expiracion inmediata sin revalidacion automatica, o `revalidateTag('duel-prices', 'hours')` para stale-while-revalidate.
- **Refresh router del cliente**: `refresh()` tras mutation para actualizar contadores en header sin tags.
- **Evitar**: `revalidateTag('tag')` sin segundo argumento — deprecado en 16.2.11 y contribuye a cache confusion (GHSA-68g3).

### Workaround: `use cache: private`

Allows `headers()`/`cookies()` inside cached scope, stored browser-only. Does NOT solve PPR static-shell nonce problem, but useful for per-user runtime data post-CSP-rework.

---

## Enable Cache Components (future reference)

```ts
const nextConfig: NextConfig = { cacheComponents: true } // replaces experimental.ppr
```

Sincronizar con skill `nextjs16-skills`, skill `security-hardening-app` (CSP-7 re-check post-enable), y skill `next-upgrade` (codemod `migrate-to-cache-components`).

### Next.js 16.2.x Additional Top-Level Config

#### `serverFastRefresh` (Jul 2026 — PR [#91968](https://github.com/vercel/next.js/pull/91968))

`serverFastRefresh` ahora es config top-level en `next.config.ts`, ya no necesita `.swcrc`:

```ts
const nextConfig: NextConfig = {
  // experimental: { serverFastRefresh: true } // ← YA NO NECESARIO
  serverFastRefresh: true, // ← top-level a partir de 16.2.x
}
```

Habilita Fast Refresh para archivos de servidor sin `--fast-refresh` CLI flag.

#### `varyParams` Tracking — Cached Navigations (Jul 2026 — PR [#92113](https://github.com/vercel/next.js/pull/92113))

`cacheComponents: true` tracking automático de `searchParams` y `params` vía headers `Vary`:

```ts
const nextConfig: NextConfig = {
  cacheComponents: true,
  varyParams: ['session', 'theme'], // params explícitos para Vary headers
}
```

**CryptoDuels**: `varyParams` se usa para Cached Navigations y Partial Prefetching. Cada param listado genera un header `Vary` que permite al navegador/CDN servir variaciones cacheadas por ese parametro. Para CryptoDuels con SPA-style navigation, no se necesita config manual — Next.js detecta `searchParams`/`params` automaticamente.

### Standalone Mode Server Actions Fix (Jul 2026 — PR [#91711](https://github.com/vercel/next.js/pull/91711))

Server Actions con `cacheComponents: true` en standalone mode (output: 'standalone') necesitan `cacheComponents` explícito en standalone config:

```ts
const nextConfig: NextConfig = {
  output: 'standalone',
  cacheComponents: true,
}
```

Sin esto, Server Actions pueden fallar con errores de cache resolution en standalone deployment.

---

### Incremental Adoption Path (Next.js 16.2+)

---

### Incremental Adoptation Path (Next.js 16.2+)

Staged migration workflow para adopción de cacheComponents con verificación automatica. **Nunca convertir todo de golpe.**

#### Fases

| # | Fase | Validación | Acción |
|---|---|-----------|--------|
| 0 | **Enable flag** | `cacheComponents: true` sin errores de build | `next build` limpio |
| 1 | **Validate** | Verificar cada route que NO tenga sync IO | `next build` — si falla → **stop** |
| 2 | **Opt out** | Routes problemáticas → `export const instant = false` (o codemod `cache-components-instant-false`) | `next build` limpio |
| 3 | **Fix sync IO** | Mover `cookies()`/`headers()` a `<Suspense>` + `connection()` o Client Component | `next build` limpio |
| 4 | **Convert route-by-route** | Cada route convertida individualmente | Cada route bajo `.next/dev` |

> **Critical**: Synchronous IO prerender errors (ej. `cookies()` en layout) NO se pueden defer con `instant = false`. `throwIfSyncIOUsed` corre antes del gate `allowEmptyStaticShell`. Fix obligatorio: `await connection()` + `<Suspense>` wrapping, O mover a Client Component.

#### Codemod de salto: `cache-components-instant-false`

```bash package="pnpm"
pnpm dlx @next/codemod@canary cache-components-instant-false .
```

Agrega automáticamente `export const instant = false` a TODAS las routes. Útil para fase 0-1 — despues se opt-out manual por ruta.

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
// Dejar sin profile = "default" = implicit y mas dificil de auditar.
use cache
cacheLife('days')  // siempre explicit
```

```tsx
cacheLife('seconds')  // ⚠️ Short-lived — becomes a DYNAMIC HOLE (auto-excluded from prerender)
cacheLife('minutes')  // stale: 1m, revalidate: 1m, expire: 5m
cacheLife('hours')    // stale: 1h, revalidate: 1h, expire: 1d
cacheLife('days')     // stale: 1d, revalidate: 1d, expire: 2w
cacheLife('weeks')    // stale: 1w, revalidate: 1w, expire: 30d
cacheLife('max')      // effectively permanent until next deploy
```

> **Critical**: `'seconds'`, `revalidate: 0`, or `expire < 5 minutes` → **dynamic hole**. Use `'minutes'`+ for PPR.
>
> **Best practice (Jul 2026):** Siempre usar `cacheLife()` explicito. La version 16.2+ recomienda explicitar profile en cada `use cache` scope. Perfil por defecto ("default") produce warnings en `next build` si no se especifica.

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

Custom profile names also work as second arg to `revalidateTag`.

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
| **Semantics** | Immediate expire | Stale-while-revalidate |
| **Use case** | User mutations | Webhooks, CMS pushes, delayed updates |

**Client cache side effect**: calling `updateTag`/`revalidateTag`/`router.refresh()` from a Server Action **clears the entire client-side router cache** — not just tagged entries.

### `revalidateTag(tag, { expire: 0 })` — Immediate expiracion en Route Handlers

`updateTag` es Server Actions-only. Para Route Handlers, usar `revalidateTag` con `expire: 0` para expiracion inmediata (SEMANTICA DISTINTA a stale-while-revalidate):

```ts filename="app/api/webhooks/stripe/route.ts"
import { revalidateTag } from 'next/cache'

export async function POST(req: Request) {
  // procesar webhook...
  revalidateTag('duel-prices', { expire: 0 })  // expira ya — cliente ve dato nuevo SIN stale
}
```

{ expire: 0 } es SEMANTICAMENTE diferente a `updateTag` — no genera revalidacion automatica, solo invalida entrada. Cliente hace refetch en proxima interaccion.

### `refresh()` — Refrescar router del cliente

Nuevo en 16.2. Solo Server Actions. Limpia router cache del cliente sin requerir tags:

```ts filename="app/actions.ts"
'use server'

import { refresh } from 'next/cache'

export async function markDuelRead(id: string) {
  await db.duels.markRead(id)
  refresh()  // actualiza conteos/notificaciones en header
}
```

No acepta args — refresca el router entero. Para actualizaciones mas granulares, usar `updateTag` con tags especificos.

> **Deprecation**: `revalidateTag('tag')` single-arg form deprecated en 16.2.11+. Always pass profile (`revalidateTag('tag', 'hours')`) or `{ expire }`. Single-arg usage puede contribuir a cache confusion (GHSA-68g3, GHSA-4633).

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

---

## `connection()` — Deferring to Request Time

Use `await connection()` for non-deterministic ops. **Often an anti-pattern** — opts entire route into dynamic rendering. Prefer `<Suspense>` + `"use cache"`.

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

## Known Issues & Limitations

- **Navigation stalls**: `cacheComponents: true` + `next-intl` causes 30s–3min stalls (#94550). Audit every `"use cache"` for request-time API leaks.
- **Edge runtime not supported** — requires Node.js
- **Static export (`output: 'export'`) not supported**
- **`Math.random()` / `Date.now()`** inside `use cache` execute at build time
- **`dynamic` route config incompatible with `cacheComponents`**
- **`unstable_cache` is legacy** — replace with `use cache`
- **Testing**: `next dev` caching differs from production. Test with `next build && next start`.
- **cacheHandlers keys include deployment ID** (16.2.6+): multi-deployment environments scope per-deployment.
- **CVEs**: GHSA-mg66-mrh9-m8jx (High, DoS), GHSA-wfc6-r584-vfw7 (Moderate, cache poisoning), GHSA-ffhc-5mcf-pf4q (Moderate, XSS via CSP nonces). Full catalog: `nextjs16-skills`.

---

## Next.js 16.3 — Instant Navigations (Preview)

> **Estado**: Preview (junio 2026). NO usar en producción. CryptoDuels: NO habilitar aún.

### Instant Insights

Cuando `cacheComponents: true`, cada `await` en servidor presenta un error con 3 opciones:

- **Stream** con `<Suspense>` → loading shell instantáneo
- **Cache** con `'use cache'` → UI cached instantánea
- **Block** con `export const instant = false` → desactiva instant navigation para esa ruta

### Navigation Inspector

DevTools de Next.js 16.3 incluye **Navigation Inspector** para pausar navegaciones en el shell y ver qué se prefetchea.

### Partial Prefetching

En lugar de prefetch por link → prefetch reusable shell por ruta:

```typescript
const nextConfig = {
  cacheComponents: true,
  partialPrefetching: true, // nuevo en 16.3
}
```

### Actionable Errors

- **Copy prompt** button para paste-ready prompts de agents
- Structured console output en `next build`
- Error pages escritas para agents en `nextjs.org/docs/messages`

### Testing

```typescript
import { instant } from '@next/playwright'

test('navigation is instant', async ({ page }) => {
  await instant(page, async () => {
    await page.click('a[href="/dashboard"]')
    await expect(page.locator('h1')).toContainText('Dashboard')
  })
})
```

### CryptoDuels Impacto en CSP-7

La constraint **NO cambia**: `cacheComponents: true` + nonce-based CSP siguen incompatibles.
El `export const instant = false` no ayuda porque el problema es el shell prerenderizado, no la navegación instantánea.

### Sources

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
- [Migrating to Cache Components — incremental adoption](https://nextjs.org/docs/app/guides/migrating-to-cache-components)
- [PR #95325 — Incremental adoption path](https://github.com/vercel/next.js/pull/95325)
- [PR #95311 — Explicit cacheLife recommendation](https://github.com/vercel/next.js/pull/95311)
- [PR #95760 — revalidateTag { expire: 0 } for route handlers](https://github.com/vercel/next.js/pull/95760)
- [PR #92113 — varyParams tracking for Cached Navigations](https://github.com/vercel/next.js/pull/92113)
- [PR #91968 — serverFastRefresh top-level config](https://github.com/vercel/next.js/pull/91968)
- [PR #91711 — Server Actions cache fix for standalone mode](https://github.com/vercel/next.js/pull/91711)
- [CVE GHSA-68g3-v927-f742 — Cache Confusion of Response Bodies](https://github.com/vercel/next.js/security/advisories)
- [CVE GHSA-4633-3j49-mh5q — Cache Confusion](https://github.com/vercel/next.js/security/advisories)
- [CVE GHSA-4c39-4ccg-62r3 — Unbounded Server Action Payload in Edge](https://github.com/vercel/next.js/security/advisories)
