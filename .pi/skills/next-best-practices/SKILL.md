---
name: next-best-practices
description: Next.js best practices - file conventions, RSC boundaries, data patterns, async APIs, metadata, error handling, route handlers, image/font optimization
trigger: "cuando trabajes con Next.js App Router, RSC, data fetching, metadata, o route handlers"
scope: frontend
auto_invoke:
  - "crear paginas/layouts Next.js"
  - "implementar data fetching patterns"
  - "configurar metadata/SEO"
  - "optimizar imagenes/fonts"
allowed-tools: Read, Edit, Write, Glob, Grep, Bash
---

> Verificado: 2026-08-31. Proyecto CryptoDuels usa `next@^16.3.2` → resuelve a stable **16.3.4** (2026-08-31, bugfix-only; re-habilita AVIF Optimization #97949). Precedente: **16.3.3** (2026-08-25, security release). Canary: **16.4.0-canary.x** (previews no estables — no presentar como disponible). 16.3 introduce Instant Navigation, Partial Prefetching, Turbopack memory eviction, root params, import.meta.glob stable. 16.3.1 trae: optimistic routing fix (#97325), headers() live view restore (#97311), back-before-hydration (#97321), literal exports in 'use cache' (#97312), HMR dynamic imports from layouts (#97317), Turbopack shared runtime fix (#96653). 16.3.3 parcha dos Critical CVEs (RCE Windows, AVIF RCE). Ver `nextjs16-skills` §Version History para detalle completo.

## Context Economy

> **Lazy-load rule**: Do NOT read sub-files in this skill directory upfront. Only load when the specific topic is needed:
> - `references/nextjs-best-practices-extended.md` — load only when needing deeper coverage (advanced caching, streaming, advanced RSC patterns)

# Next.js Best Practices

## File Conventions

- Special files: `page.tsx`, `layout.tsx`, `loading.tsx`, `error.tsx`, `not-found.tsx`, `default.tsx`, `route.ts`
- Route segments: `[param]` dynamic, `[...param]` catch-all, `[[...param]]` optional catch-all
- Route groups: `(group)` — no URL impact, organizes layouts
- Parallel routes: `@slot` — require explicit `default.tsx` (v16 breaking)
- Intercepting routes: `(.)`, `(..)`, `(...)` for modals
- `proxy.ts` reemplaza `middleware.ts` (v16). Edge runtime NO soportado en proxy. `proxy` usa `nodejs` solo.
- **Root params** (16.3+): `import { lang } from 'next/root-params'` para acceder a params de root layout desde cualquier Server Component sin prop-drilling. Ideal para i18n.
- **Cobertura proxy**: cambiar el `matcher` o mover un Server Function a otra ruta puede eliminar cobertura del proxy. Verificar auth/autorizacion DENTRO de cada Server Function, NO depender solo del proxy. Ver §Data Security abajo.

## RSC Boundaries

- Server Components: default. No hooks, no event handlers, no browser APIs
- `'use client'`: marca boundary — componente Y hijos son client
- `'use server'`: solo en funciones async (Server Actions). NO en componentes
- Props entre Server → Client deben ser serializables (no funciones, no Date, no Decimal)
- Async client components invalidos — si necesitas async, hazlo en Server Component y pasa datos como props

## Async APIs (v16 Breaking)

```typescript
const params = await props.params
const searchParams = await props.searchParams
const cookieStore = await cookies()
const headerList = await headers()
const draft = await draftMode()
```

Codemod: `npx @next/codemod@latest next-async-request-api .`
Type helpers: `npx next typegen` genera `PageProps`, `LayoutProps`, `RouteContext`

## Data Patterns

- **Server Components**: fetch datos directamente (sin API routes)
- **Server Actions**: mutaciones (`'use server'`). Revalidar con `updateTag()` o `revalidateTag()`
- **Route Handlers**: solo APIs publicas, webhooks, integraciones externas
- **Evitar waterfalls**: `Promise.all()` + `<Suspense>` para streaming
- **Client data**: TanStack Query v5. No `useEffect` + `fetch`

## Data Security (v16 — GGA CRITICO)

> Fuente: https://nextjs.org/docs/app/guides/data-security

### Re-autenticar en cada Server Action

La verificacion de auth a nivel de PAGINA NO se extiende a los Server Actions definidos dentro de ella. Cada Server Action es un endpoint independiente y debe verificar el caller por su cuenta:

```tsx
// app/admin/page.tsx
export default async function AdminPage() {
  const session = await auth()
  if (!session?.user?.isAdmin) redirect('/login')

  return (
    <form
      action={async () => {
        'use server'
        const session = await auth() // ← CRITICO: re-check dentro del action
        if (!session?.user?.isAdmin) throw new Error('Unauthorized')
        await db.record.deleteMany()
      }}
    >
      <button>Delete Records</button>
    </form>
  )
}
```

### Data Access Layer (DAL) con `server-only`

Para proyectos nuevos, crear una DAL dedicada que:
- Solo corre en server
- Realiza verificaciones de autorizacion
- Retorna DTOs seguros (campos minimos)

```ts filename="data/auth.ts"
import { cache } from 'react'
import { cookies } from 'next/headers'

export const getCurrentUser = cache(async () => {
  const cookieStore = await cookies()
  const token = cookieStore.get('AUTH_TOKEN')
  const decodedToken = await decryptAndValidate(token)
  return new User(decodedToken.id) // No exponer tokens secretos
})
```

```ts filename="data/duel.ts"
import 'server-only' // ← Previene importacion desde client bundle
import { getCurrentUser } from './auth'

export async function getDuelDTO(id: string) {
  const currentUser = await getCurrentUser()
  const duel = await db.duel.findUnique({ where: { id } })
  // Solo campos publicos — NO pasar registro DB crudo
  return { id: duel.id, status: duel.status, tier: duel.tier }
}
```

### Validacion de input del cliente

NUNCA confiar en `searchParams` directamente para logica de seguridad:

```tsx
// BAD: Confia en searchParams del cliente
export default async function Page({ searchParams }) {
  const isAdmin = (await searchParams).isAdmin
  if (isAdmin === 'true') return <AdminPanel />
}

// GOOD: Re-verificar siempre
export default async function Page() {
  const cookieStore = await cookies()
  const token = cookieStore.get('AUTH_TOKEN')
  const isAdmin = await verifyAdmin(token)
  if (isAdmin) return <AdminPanel />
}
```

### Controlling return values

Los return values de Server Actions se serializan y envian al cliente. Solo devolver lo que la UI necesita:

```tsx
// BAD: Retorna registro DB completo (puede incluir campos internos)
export async function updatePlayer(data: FormData) {
  return db.player.update({ where: { id }, data })
}

// GOOD: Solo lo que la UI necesita
export async function updatePlayerSafe(data: FormData) {
  await db.player.update({ where: { id }, data })
  return { success: true }
}
```

### Server Actions como endpoints publicos

Por defecto, un Server Action es alcanzable via POST directo, NO solo desde la UI. Next.js:
- Crea IDs encriptados y no deterministicos (regenerados entre builds)
- Hace dead code elimination (acciones no usadas se eliminan del bundle)
- Usa `POST` para prevenir CSRF (SameSite cookies default)
- Compara `Origin` vs `Host` header (aborta si no coinciden)

Para deploy con reverse proxy multi-capa, usar `serverActions.allowedOrigins`:

```ts filename="next.config.ts"
export default {
  experimental: {
    serverActions: {
      allowedOrigins: ['app.cryptoduels.com', '*.cryptoduels.com'],
    },
  },
}
```

### Closures en Server Actions

Definir un Server Action dentro de un componente crea un closure donde la action accede al scope de la funcion outer. Las variables capturadas se envian al cliente y se encriptan automaticamente.

**NO depender de la encriptacion sola** para prevenir exposicion de valores sensibles.

### Anti-patron: Mutaciones en render

NUNCA hacer mutaciones (logout, actualizar DB, invalidar caches) como side-effect durante render:

```tsx
// BAD: Mutation durante rendering
export default async function Page({ searchParams }) {
  if ((await searchParams).logout) {
    const cookieStore = await cookies()
    cookieStore.delete('AUTH_TOKEN')
  }
  return <UserProfile />
}

// GOOD: Server Action para mutations
export default function Page() {
  return (
    <>
      <UserProfile />
      <form action={logout}>
        <button type="submit">Logout</button>
      </form>
    </>
  )
}
```

### Auditing checklist (GGA)

- [ ] **DAL**: Hay capa aislada? DB packages y env vars NO se importan fuera de DAL?
- [ ] **"use client"**: Props esperan datos privados? Type signatures overly broad?
- [ ] **"use server"**: Arguments validados? Re-authorizacion? Chequeo de ownership (IDOR)? Return values filtrados? DB access via `server-only` DAL?
- [ ] **`/[\[param\]]/.`**: Params validados?
- [ ] **`proxy.ts` y `route.ts`**: Auditados con penetration testing?
- [ ] **Cada Server Action**: Re-verifica auth propia, NO solo page-level?

## Caching (v16+)

- `cacheComponents: true` en `next.config.ts` — stable (antes experimental)
- Profiles: `'default'`, `'seconds'`, `'minutes'`, `'hours'`, `'days'`, `'weeks'`, `'max'`
- `cacheTag('tag')` + `updateTag('tag')` (Server Actions, read-your-writes)
- `revalidateTag('tag', profile)` — requiere **2do arg** cacheLife profile (16.3 breaking). `updateTag('tag')` para read-your-writes inmediato. `refresh()` para refrescar client router desde Server Actions.
- NO usar `cookies()`/`headers()` dentro de `use cache` — pasar como argumentos
- **Native Node.js streams (16.3):** Edge runtime DEPRECATED (solo nodejs). App Router usa streams nativos de Node.js — 22% más requests throughput. Middleware se ejecuta en `nodejs` runtime exclusivamente. Ver docs de Edge runtime deprecacion.
- **Partial Prefetching (16.3+):** `partialPrefetching: true` — prefetch shell per route en vez de per link. Mejor UX, menos requests. `prefetchInlining` default enabled en 16.3 (agrupa requests pequenas).
- `cacheLife` y `cacheTag` estables (sin `unstable_`). Import desde `next/cache`.
- **Immutable static assets** (16.3): assets nuevos en deploy son inmutables post-build. Se reusan entre deploys.
- Detalle completo: skill `next-cache-components`

## Error Handling

- `error.tsx`: boundary de error por segmento. Debe ser `'use client'`
- `global-error.tsx`: boundary root
- `not-found.tsx`: puede ser Server Component
- `redirect(url)`, `permanentRedirect(url)`, `forbidden()`, `unauthorized()` (v15+)
- `unstable_rethrow(error)` en catch blocks para no capturar errores de navegacion

### Request Insights (16.3+)

Con `cacheComponents: true`, cada `await` en el servidor es una decision. El **Instant Insights** panel surfacea navigaciones lentas en dev y ofrece tres fixes: **Stream** (Suspense), **Cache** (use cache), o **Block** (`instant = false`). Ver docs completas en `nextjs16-skills` §v16.3 Instant Navigation.

### `catchError` (Next.js 16.2+, stable en 16.3+)

**Reemplaza `react-error-boundary`**. Razones:
1. `react-error-boundary` intercepta `notFound()`/`redirect()` — rompe el framework
2. `resetErrorBoundary()` NO re-fetches server data

```tsx
// shared/ui/ErrorBoundary.tsx
'use client';
import { unstable_catchError as catchError, type ErrorInfo } from 'next/error';

function ErrorFallback(props: { title?: string }, { unstable_retry: retry }: ErrorInfo) {
  return (
    <div role="alert">
      <p>{props.title ?? 'Algo salió mal'}</p>
      <button type="button" onClick={() => retry()}>Reintentar</button>
    </div>
  );
}

export default catchError(ErrorFallback);
```

- `retry()` — re-fetch servidor + re-render. Usar para errores de datos.
- `reset()` — solo limpia estado error. Usar para errores puramente cliente.

```ts
// Try/catch en Server Components
import { unstable_rethrow } from 'next/navigation';
try { const data = await fetchData(); }
catch (err) { unstable_rethrow(err); throw new Error('Failed'); }
```

## Route Handlers

```typescript
export async function GET(request: NextRequest) { return NextResponse.json({ data: 'value' }) }
export async function POST(request: NextRequest) { return NextResponse.json({ success: true }) }
```

- No mezclar `route.ts` con `page.tsx` en mismo directorio
- Route handlers NO tienen acceso a React DOM
- Para mutaciones internas preferir Server Actions

## Metadata

```typescript
// Static
export const metadata = { title: 'CryptoDuels - Lobby', description: 'P2P duels platform on Ronin' }

// Dynamic
export async function generateMetadata({ params }) {
  const { id } = await params
  const duel = await getDuel(id)
  return { title: `Duel #${duel.id} - CryptoDuels` }
}
```

- OG images: `opengraph-image.tsx` (recibe `params` como Promise en v16)
- Multiple icon formats (v16.2): `icon`, `appleIcon`, `opengraphImage`, `twitterImage`
- Metadata images: `params` y `id` son **Promises** en 16.3+ (ya no sincronico)

## Image & Font

- Siempre `next/image` sobre `<img>`. Requiere `width`+`height` o `fill`
- `next/image`: `minimumCacheTTL` default cambiado a **4 horas** (antes 60s) en v16. `imageSizes` removio `16px`. `qualities` default `[75]`.
- `next/legacy/image` deprecated — usar `next/image` directamente.
- `images.domains` deprecated — usar `images.remotePatterns`.
- `images.localPatterns.search` requerido para imagenes locales con query strings (v16 breaking).
- `images.maximumRedirects` default: 3 redirects max (antes unlimited).
- `images.dangerouslyAllowLocalIP` — bloquea local IP por defecto (SSRF).
- `priority` en LCP images
- `images.maximumDiskCacheSize` (v16.1.7): LRU disk cache
- `ImageResponse` (v16.2): 2x–20x más rápido. Font default: Geist Sans
- `images.maximumResponseBody` (v16.2): limita tamano maximo respuesta optimization

## Bundling

Ver `references/nextjs-best-practices-extended.md` para: packages server-incompatibles, native bindings, ESM/CJS issues, bundle analysis (16.1+), Turbopack default.

### `import.meta.glob` (16.3+ stable)

Turbopack soporta glob imports Vite-compatible en Server Components:

```tsx
const posts = import.meta.glob('./posts/*.md', { eager: true })
```

## Anti-patron: `<a>` en vez de `<Link>`

SIEMPRE usar `next/link` para enlaces internos. `<a href>` causa full reload, pierde prefetching y scroll position.

Excepcion: enlaces externos (`https://...`) SI usan `<a>` nativo.

## Security Headers

Configurar en `next.config.ts` via `headers()`:

```typescript
async headers() {
  return [{
    source: '/(.*)',
    headers: [
      { key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains; preload' },
      { key: 'X-Content-Type-Options', value: 'nosniff' },
      { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
      { key: 'Permissions-Policy', value: 'geolocation=(), microphone=(), camera=()' },
      { key: 'Content-Security-Policy', value: "default-src 'self'; script-src 'self' 'nonce-${nonce}' 'strict-dynamic'; img-src 'self' data: https:; frame-ancestors 'self'" },
    ],
  }]
}
```

| Header | Que previene |
|--------|-------------|
| `Strict-Transport-Security` | HTTP downgrade |
| `X-Content-Type-Options` | MIME sniffing |
| `Referrer-Policy` | URL leaks |
| `Permissions-Policy` | Hardware access |
| `Content-Security-Policy` | XSS, injection |

**Input safety**: preferir `element.textContent` sobre `innerHTML`. NUNCA `dangerouslySetInnerHTML` con datos de usuario.

### Security Fixes

**v16.2.11** (2026-07-21, 8 advisories — UPGRADE OBLIGATORIO):

| CVE | Advisory | Severity | Impact |
|-----|----------|----------|--------|
| CVE-2026-64645 | GHSA-p9j2-gv94-2wf4 — SSRF en rewrites via hostname dinámico | High (8.3) | Afecta si usas `rewrites()`/`redirects()` con hostnames dinámicas controlados por usuario |
| CVE-2026-64641 | GHSA-m99w-x7hq-7vfj — DoS en App Router via Server Actions | High (8.2) | Requests crafted bloquean CPU, no hay workaround — upgrade obligatorio |
| CVE-2026-64642 | GHSA-6gpp-xcg3-4w24 — Proxy bypass en Turbopack + locale único | High (8.3) | Auth bypass si usas App Router + Turbopack + 1 locale en `config.i18n.locales` |
| CVE-2026-64649 | GHSA-89xv-2m56-2m9x — SSRF en Server Actions en custom servers | High (8.3) | Afecta custom servers sin `__NEXT_PRIVATE_ORIGIN` pinning de Host |
| CVE-2026-64643 | GHSA-4c39-4ccg-62r3 — Unbounded payload en Edge runtime | Moderate | Server Action payload ilimitado en Edge |
| CVE-2026-64644 | GHSA-955p-x3mx-jcvp — Disclosure de Server Function endpoints | Moderate | Endpoints internos expuestos sin auth |
| CVE-2026-64646 | GHSA-q8wf-6r8g-63ch — DoS en Image Optimization via SVGs | Moderate | SVGs maliciosos agotan CPU |
| CVE-2026-64647 | GHSA-68g3-v927-f742 — Cache confusion (response bodies) | Moderate | Confusion de response bodies con request bodies |

> **CriptoDuels**: Deployed a Railway con Railway pinning upstream → no afectado por SSRF custom server (GHSA-89xv). Pero SÍ afectado por DoS Server Actions (GHSA-m99w), SSRF rewrites (GHSA-p9j2), y Proxy bypass Turbopack (GHSA-6gpp). **Upgrade a 16.2.11 obligatorio.**

**16.3.3** (2026-08-25): CryptoDuels en Windows dev → afectado por CVE-2026-75604 (RCE Windows). Upgrade OBLIGATORIO. AVIF RCE (GHSA-2xp9) no requiere fix de app (sharp deshabilita AVIF). **16.3.4 re-habilita AVIF Image Optimization** (#97949).

**v16.2.6**: GHSA-26hh-7cqf-hhc6 — Proxy bypass via segment-prefetch (follow-up incomplete fix, CVE-2026-45109, High 7.5).

**v16.1.7**: CVE-2026-27978 (Server Actions privacy), CVE-2026-27977 (WS cross-site), CVE-2026-29057 (request smuggling), CVE-2026-27979 (cache components).

**v16.2.6** (13 advisories): GHSA-8h8q (DoS Server Components), GHSA-267c (proxy bypass), GHSA-mg66 (DoS Cache Components), GHSA-c4j6 (SSRF WS), GHSA-ffhc (XSS CSP nonces), GHSA-wfc6 (cache poisoning RSC).

**v16.2.4**: CVE-2026-23869 backport.

**16.3.0** (2026-08-03 — CRITICO): CVE-2025-13465 (lodash, #91558). CryptoDuels: backport desde 16.2.12 ya parcheado.

**16.3.1** (2026-08-13 — BUG FIX): Sin CVEs nuevos. Fixes: optimistic routing (#97325), headers() live view (#97311), back-before-hydration (#97321), literal exports 'use cache' (#97312), HMR dynamic imports (#97317), Turbopack shared runtime (#96653).

**16.3.3** (2026-08-25 — CRITICAL SECURITY): Dos vulnerabilidades criticas parcheadas.

| CVE | Advisory | Severity | Impact |
|-----|----------|----------|--------|
| CVE-2026-75604 | GHSA-p293-qw3h-jr36 — RCE no autenticado en Windows | Critical | Afecta Pages Router + App Router sin Cache Components en Windows. Linux/macOS no afectados. |
| GHSA-2xp9-vwfh-vxw4 | AVIF RCE via libheif/sharp — RCE no autenticado | Critical | Sharp deshabilita AVIF hasta fix upstream. No requiere fix de app. |

> Fuentes: https://nextjs.org/blog/august-2026-security-release, https://github.com/vercel/next.js/security/advisories/GHSA-p293-qw3h-jr36, https://github.com/vercel/next.js/security/advisories/GHSA-2xp9-vwfh-vxw4

**16.3.4** (2026-08-31 — BUG FIX, latest stable): Sin CVEs nuevos (ningun security release despues de 2026-08-25). No breaking changes. Re-habilita AVIF Image Optimization (#97949); backports: infinite recursion en testmode passthrough-fetch (#97691), build-error fix alias `@typescript/typescript6` (#97997), `crossOrigin` sin set en Turbopack manifests (#97930).
> Fuente: https://github.com/vercel/next.js/releases/tag/v16.3.4

> **Canary 16.4.0 (previews, NO estable)**: Pages Router React 18 deprecated en 16.4.0-canary.10 (#97689), opcion Cache Components en create-next-app (#97695), granular use-cache keys (#95233), PPR navigation() fixes (#98000). Cache Components NO promovido a stable entre 2026-08-26 y 2026-08-31.
> Fuente: https://github.com/vercel/next.js/releases

> **Full CVE catalog**: ver skill `nextjs16-skills` §Version History.

## Deprecated Browser APIs — Evitar

| Evitar | Usar |
|--------|------|
| `document.write()` | `createElement` + `appendChild` |
| Synchronous XHR | `await fetch()` |
| Non-passive scroll listeners | `{ passive: true }` |
| `<a>` sin `rel` en links externos | `rel="noopener noreferrer"` |

## Hydration Errors

Causas comunes:
- Browser APIs en render (`window`, `localStorage`, `navigator`)
- `Date.now()` o `Math.random()` diferente server/client
- HTML invalido (`<p>` dentro de `<p>`)
- **Atributo `style` con CSS custom properties** (Radix Collapsible, etc.)
- **Página desde HTTP cache** (v16.2.7 fix)

### Anti-patrones Hydration

- `suppressHydrationWarning` **solo suprime diffs de texto**, NO de atributos (`style`, `className`). Para mismatches de atributo: usar `dynamic({ ssr: false })` en wrapper `'use client'`.
- `dynamic({ ssr: false })` en Server Components requiere wrapper intermedio `'use client'`.

## Parallel & Intercepting Routes

- Parallel: `@slot` directories. Requieren `default.tsx` (v16 breaking)
- Intercepting: `(.)segment` para modals. Cerrar con `router.back()`

## v16.2 Performance & Highlights

- **~400% faster dev startup** vs 16.1 — Turbopack defers compilation
- **~50% faster rendering** — 350% faster RSC payload deserialization → **25-60% faster HTML render**
- **Server Fast Refresh** — hot-reload sin recarga completa (default 16.2). Desde PR #91968: `serverFastRefresh` ahora es config top-level en `next.config.ts`, no experimental. Ver §v16.2 Config Reference y §Config Reference abajo.
- **SRI** for JS files via Turbopack
- **Separate `.next/dev`** — concurrent dev + build. Dev tracing movido a `.next-profiles/` (ya no `next traces`). Ver PR: #92078
- **`images.qualities` default**: `[75]` solo — restaurar con `images: { qualities: [25, 50, 75, 100] }`
- **Turbopack File System Caching** stable. CSS HMR fix en Safari (PR #92123)
- **Server Function Logging** — logs en terminal dev (activo por defecto). styled-jsx race condition fix (PR #92459)
- **Hydration Diff Indicator** — `+ Client / - Server` overlay
- **Focus management rework** — default a `fragment-scroll` (antes `focus-down`). Mejora focus management al navegar — blurea elemento activo en vez de primer descendiente, mantiene scroll position contextual. Ver PR: #95378
- **Scroll behavior override removed** — Next.js ya no sobrescribe `scroll-behavior` CSS. `<html data-scroll-behavior="smooth">` se mantiene intacto

## v16.2 Bug Fixes (16.2.7)

- Hydration failure desde HTTP cache browser (#93492)
- Catch-all `router.query` corruption con `basePath` + `rewrites` (#93917)
- Non-ASCII cache tags encodeados correctamente (#93918)
- Server action forwarding loop con middleware rewrites (#93919)
- Turbopack hash: base40 → base38 (#93932)
- FormData entries no se pierden (#94240)

## v16.2 Config Reference

```typescript
const nextConfig: NextConfig = {
  logging: { browserToTerminal: true },
  serverFastRefresh: true,
  // images: { maximumResponseBody: 1_048_576 },
  // turbopack: { fileSystemCacheForBuild: true },
}
```

### Production debugger (16.2)

`next start --inspect` — debugger Node.js en produccion. Util para profiling en staging, NO en produccion publica.

### ESLint Flat Config default (16.2)

`@next/eslint-plugin-next` usa ESLint Flat Config por defecto. `eslint.config.js` / `eslint.config.mjs` reemplazan `.eslintrc.*`.

### Build Adapters stable (16.2)

`adapterPath` es stable desde 16.2. Build adapters permiten integracion con frameworks staticos (Astro, Nuxt, Remix) via `next build --experimental-adapter-path`. Ver PR: #95352

### Experimental: prefetchInlining (16.2)

Agrupa segmentos de ruta en una sola respuesta de prefetch. Tradeoff: menos requests vs mayor payload.

```typescript
const nextConfig = { experimental: { prefetchInlining: true } }
```

### `transitionTypes` en `<Link>` (16.2)

Especifica tipos de View Transition por navegacion. Solo App Router. Array de string: `['fade']`, `['same-Origin']`, `['cross-Origin']`, `['none']`.

```tsx
import Link from 'next/link';
// Fade para navegacions cross-origin
<Link href="/" transitionTypes={['fade', 'cross-Origin']}>Externo</Link>
// Sin transicion
<Link href="/lobby" transitionTypes={['none']}>Lobby</Link>
// Fade en misma origin
<Link href="/duels" transitionTypes={['fade', 'same-Origin']}>Duels</Link>
```

- `['fade']` — transicion suave entre paginas
- `['same-Origin']` / `['cross-Origin']` — solo aplica al tipo especifico
- `['none']` — desactiva View Transition para esa navegacion
- Ver docs: https://nextjs.org/blog/next-16-2#transitiontypes-prop-for-nextlink

## Deprecated / Breaking (v16.2+)

- **`next lint`** deprecated — migrar a ESLint Flat Config (`eslint.config.js`). Ver PR de upgrade v16.
- **`eslint` en `next.config.*`** removido — usar Flat Config solo. Ver docs upgrading v16.

## v16 Config Reference (16.3+)

```typescript
const nextConfig: NextConfig = {
  cacheComponents: true,   // stable (no experimental)
  reactCompiler: true,     // stable
  serverFastRefresh: true,  // top-level (16.3)
  partialPrefetching: true, // opt-in: Instant Navigation
  turbopack: {
    // filesystemCache default: true (16.3)
    // memoryEviction default: 'full' (16.3) – 90% menos RAM en dev
  },
}
```

> **16.3 breaking**: `prefetchInlining` default a `true`. Si configurabas `experimental.prefetchInlining: false`, remover para mantener comportamiento viejo. `moduleResolution: "node"` deprecated → migrar a `"bundler"` o `"nodesNext"` en tsconfig.

## v16.3 Instant Navigation + Partial Prefetch

Requiere `cacheComponents: true`. Conviene `await` en server components: cada async es una decision (Stream / Cache / Block).

### `export const unstable_instant` (16.3+)

Valida que la ruta produce un **static shell** instantaneo. En dev y build, surfacea errores si hay `await` sin `Suspense` o `use cache` en el path de la entrada.

```tsx filename="app/store/[slug]/page.tsx"
export const unstable_instant = { prefetch: 'static' }

import { Suspense } from 'react'

export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  return (
    <>
      <Suspense fallback={<p>Cargando...</p>}>
        {params.then(({ slug }) => <ProductInfo slug={slug} />)}
      </Suspense>
      <Suspense fallback={<p>Verificando stock...</p>}>
        <Inventory params={params} />
      </Suspense>
    </>
  )
}
```

- `{ prefetch: 'static' }` — valida solo contenido build-time
- `{ prefetch: 'allow-runtime' }` — permite content con cache-runtime en prefetch
- `export const unstable_instant = false` — desactiva validacion para la ruta (layouts muy dinamicos)

### Instant = false (layouts)

Para layouts que leen cookies o datos de usuario: `export const unstable_instant = false`.

### Page loads vs Client navigations

- **Page load:** render from root → todo Suspense aplica
- **Client nav:** re-render solo desde layout compartido → Suspense en root puede ser invisible
- `useSearchParams()` suspend en page load, resuelve sync en client nav

### `Instant Insights` (dev panel)

Surfacea navigaciones lentas como errores con Fixes listos. Ver `nextjs16-skills` §v16.3.

## Suspense Boundaries

- `useSearchParams()` requiere `<Suspense>` boundary — causa CSR bailout sin el
- `usePathname()` seguro sin Suspense

### Anti-patrones

- **NO duplicar JSON-LD nonce pattern** — extraer a `<JsonLd data={obj} module="name" />` compartido al 4to uso.
- **NO usar Suspense sin error boundary** — SIEMPRE envolver con `catchError` boundary.
- **NO hardcodear sufijo en title metadata** — usar `template: '%s — CryptoDuels'` del root layout.
- **NO usar `prefers-reduced-motion` para saltar animaciones de juego** — Windows usuarios sin animaciones ven el juego roto. Fix: `data-game-animation`. Ver `framer-motion-game-animations` skill §9.
- **`forwardRef` obsolete en React 19** — pasar `ref` como prop directamente.
- **NO usar `useEffect` directamente** — fuente #1 de race conditions. Usar estado derivado, event handlers, Server Components, TanStack Query. Escape hatch: `useMountEffect`.
- **NO usar `revalidateTag(tag)` sin profile** (16.3+ breaking) — requiere `revalidateTag(tag, 'max')` o `revalidateTag(tag, { expire: 0 })`.
- **NO usar `moduleResolution: "node"` en tsconfig** (16.3 deprecated) — migrar a `"bundler"` o `"nodesNext"`.
- **NO confiar en `experimental.useCache` o `experimental.dynamicIO`** (16.3 removed) — usar `cacheComponents: true` top-level.
