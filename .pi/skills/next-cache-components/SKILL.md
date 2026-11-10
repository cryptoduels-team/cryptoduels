---
name: next-cache-components
description: Next.js 16 Cache Components — PPR, use cache, cacheLife, cacheTag, updateTag, revalidateTag, Instant Navigations, Partial Prefetching
scope: frontend
auto_invoke:
  - "Use when relevant: Next.js 16 Cache Components - PPR, use cache directive, cacheLife, cacheTag, updateTag"
---

# Cache Components (Next.js 16.3+)

> Actualizado 2026-11-12: proyecto en `next@16.4.3`; npm latest **16.4.6** (2026-11-09, LTS active). **UPGRADE a 16.4.5 obligatorio** — 7 CVEs moderate en `use cache` (GHSA-mfr8: disclosure cross-tenant, GHSA-rhh4: cross-user binary args), cache poisoning via placeholder params [verified] https://github.com/vercel/next.js/releases/tag/v16.4.5 . 16.4.6: auto-compression de responses, fixes de GC — sin seguridad nueva [verified] https://github.com/vercel/next.js/releases/tag/v16.4.6 .
> `use cache` NOT supported in proxy.ts (16.5.0 canary.42) [verified] https://github.com/vercel/next.js/releases/tag/v16.5.0-canary.42 .

> Verificado: 2026-11-12 contra Next.js 16.4.5 (security release). Pin del proyecto: `16.4.3` (apps/web/package.json). **UPGRADE a 16.4.5 obligatorio** — ver sección 16.4.5 Security. 16.4.4 = 2026-11-02 (bugfix backports, CSP nonce Turbopack+PPR fix #100907). 16.4.3 = 2026-10-27 (proyecto pin). 16.4.2 = 2026-10-14 (bugfix). 16.4.1 = 2026-10-09 (security: 2 Critical CVEs: GHSA-673q typed arrays RCE, CVE-2026-96889 SVG RCE). 16.4.0 = 2026-10-07. 16.3.8 = 2026-09-30. 16.3.7 = 2026-09-29. 16.3.6 = 2026-09-22 (GHSA-vcvr-r3jv-pc5j). 16.3.3 = security: RCE Windows + RCE AVIF.
> Canary watch-list (16.5.0, en curso: v16.5.0-canary.46 a 2026-11-09): no es estable, no se pinea. `use cache` NOT supported in proxy.ts (16.5.0 canary.42) [verified] https://github.com/vercel/next.js/releases/tag/v16.5.0-canary.42 . `unstable_cache` NO persiste entre deployments (16.5.0 canary.35) [verified] https://github.com/vercel/next.js/releases/tag/v16.5.0-canary.35 .
> Actualizaciones recientes: release estable 16.3 (Jun 25, 2026), `partialPrefetching` stable, `instant` route config, `validationLevel` config, `exposeTestingApiInProductionBuild`, `Link prefetch={true}`, `PageProps` type, Navigation Inspector, `@next/playwright` instant(), `blocking-*` insights, `cacheComponents` stable, `catchError()`, `next/root-params`, Better ISR, `experimental.useOffline`, Rust-based React Compiler, immutable static assets, TS 7, Turbopack build cache. 16.4.0 (2026-10-07): ver sección below.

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

**Mitigación**: UPGRADE a 16.4.5+ (16.4.1 mínimo, 16.4.4 sin cambios, 16.4.5 LTS active).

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

> **⚠️ URGENTE: Actualizar a Next.js 16.4.5 como prioridad máxima.** CVEs de `use cache` (GHSA-mfr8: disclosure cross-tenant, GHSA-rhh4: cross-user binary args) y SVG (CVE-2026-96889 / GHSA-2464-fhr4-w9xw) afectan a CryptoDuels. UPGRADE a `16.4.5` antes de cualquier otra tarea.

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

## `use cache` NOT supported in proxy.ts (16.5.0 canary.42)

> `use cache` is not supported inside `proxy.ts` (formerly `middleware.ts`) [verified] https://github.com/vercel/next.js/releases/tag/v16.5.0-canary.42 .

This confirms the CryptoDuels CSP-7 architecture decision: do NOT enable `cacheComponents` while nonce-based CSP is active in `proxy.ts`. The restriction is now explicitly documented by Next.js.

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
- **CryptoDuels**: 16.4.2 recomendado como mínimo (16.4.1 con CVEs crítico). Ver abajo: UPGRADE a 16.4.5 OBLIGATORIO.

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

### CryptoDuels: UPGRADE a 16.4.5 como prioridad máxima

Todos los CVEs de 16.4.5 son moderados pero afectan directamente el patron de uso de CryptoDuels (cachear datos por jugador/duelo).

---

## Next.js 16.4.6 — LTS Active (2026-11-09)

[release notes](https://github.com/vercel/next.js/releases/tag/v16.4.6)

- **Auto-compresion de respuestas de Route Handlers (#101280)**: respuesta comprimen automaticamente. No breaking.
- **Fixes de GC/fuga de memoria en Turbopack dev (#100279, #100370, #101308)**: relevante solo para dev.
- No breaking changes. 16.4.4 y 16.4.6 son backports de bugfixes sin breaking changes entre 16.4.3 y 16.4.6.
- **CryptoDuels**: 16.4.6 es LTS active. UPGRADE a 16.4.6 cuando se actualice el pin.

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

## Material de referencia

El contenido de profundidad de este documento vive en [`references/instant-navigations-stable-in-16-3.md`](references/instant-navigations-stable-in-16-3.md): Instant Navigations (stable in 16.3), Known Issues & Limitations, Migration from `unstable_cache`, References.
