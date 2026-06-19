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

> Verificado: 2026-06-17. Proyecto CryptoDuels usa `next@16.2.9` (actualizado desde 16.2.6), `react@^19.2.6`. Ultimo estable: 16.2.9 (10/06/2026, sin cambios de codigo — release hygiene). Canary: 16.3.0-canary.53. Turbopack default en dev+build.

## Context Economy

> **Lazy-load rule**: Do NOT read sub-files in this skill directory upfront. Only load them when the specific topic is needed:
> - `references/nextjs-best-practices-extended.md` — load only when needing deeper coverage beyond what the main SKILL.md provides (advanced caching, streaming, advanced RSC patterns)
>
> Reading all sub-files eagerly wastes context tokens and degrades response quality.

# Next.js Best Practices

## File Conventions

- Special files: `page.tsx`, `layout.tsx`, `loading.tsx`, `error.tsx`, `not-found.tsx`, `default.tsx`, `route.ts`
- Route segments: `[param]` dynamic, `[...param]` catch-all, `[[...param]]` optional catch-all
- Route groups: `(group)` — no URL impact, organizes layouts
- Parallel routes: `@slot` — require explicit `default.tsx` (v16 breaking change)
- Intercepting routes: `(.)`, `(..)`, `(...)` for modals
- `proxy.ts` reemplaza `middleware.ts` (v16). Edge runtime NO soportado en proxy

## RSC Boundaries

- Server Components: default. No hooks (`useState`, `useEffect`), no event handlers, no browser APIs
- `'use client'`: marca el boundary — el componente Y sus hijos son client
- `'use server'`: solo en funciones async (Server Actions). NO en componentes
- Props entre Server → Client deben ser serializables (no funciones, no Date, no Decimal)
- Async client components son invalidos — si necesitas async, hazlo en Server Component y pasa datos como props

## Async APIs (v16 Breaking)

Todas las APIs de request son async — deben usar `await`:

```typescript
// Correcto en v16
const params = await props.params
const searchParams = await props.searchParams
const cookieStore = await cookies()
const headerList = await headers()
const draft = await draftMode()
```

Codemod: `npx @next/codemod@latest next-async-request-api .`
Type helpers: `npx next typegen` genera `PageProps`, `LayoutProps`, `RouteContext`

## Data Patterns

- **Server Components**: fetch datos directamente (sin API routes intermedias)
- **Server Actions**: mutaciones (`'use server'`). Revalidar con `updateTag()` o `revalidateTag()`
- **Route Handlers**: solo para APIs publicas, webhooks, o integraciones externas
- **Evitar waterfalls**: `Promise.all()` para fetches paralelos, `<Suspense>` para streaming
- **Client data**: TanStack Query v5 (patron del proyecto). No `useEffect` + `fetch`

## Caching (v16)

- `cacheComponents: true` en `next.config.ts` — habilita `'use cache'` directive
- Profiles: `'default'`, `'seconds'`, `'minutes'`, `'hours'`, `'days'`, `'weeks'`, `'max'`
- `cacheTag('tag')` + `updateTag('tag')` (Server Actions, read-your-writes)
- `revalidateTag('tag')` para SWR (background revalidation)
- NO usar `cookies()`/`headers()` dentro de `use cache` — pasar como argumentos
- Detalle completo: skill `next-cache-components`

## Error Handling

- `error.tsx`: boundary de error por segmento. Debe ser `'use client'`
- `global-error.tsx`: boundary root (reemplaza layout root en error)
- `not-found.tsx`: para `notFound()`. Puede ser Server Component
- `redirect(url)`, `permanentRedirect(url)`: redireccion desde server
- `forbidden()`, `unauthorized()`: errores de auth (v15+)
- En catch blocks con Next.js internals: `unstable_rethrow(error)` para no capturar errores de navegacion

## Error Boundaries — `unstable_catchError` (Next.js 16.2+)

**Reemplaza `react-error-boundary`** en App Router. Razones:
1. `react-error-boundary` intercepta `notFound()`, `redirect()`, `unauthorized()` — rompe el framework
2. `resetErrorBoundary()` NO re-fetches server data — el usuario ve datos stale

### Patron correcto

```tsx
// shared/ui/ErrorBoundary.tsx
'use client';

import { unstable_catchError as catchError, type ErrorInfo } from 'next/error';

function ErrorFallback(
  props: { title?: string },
  { unstable_retry: retry }: ErrorInfo,
) {
  return (
    <div role="alert">
      <p>{props.title ?? 'Algo salió mal'}</p>
      <button type="button" onClick={() => retry()}>Reintentar</button>
    </div>
  );
}

export default catchError(ErrorFallback);
```

### Uso en pages

```tsx
// app/(app)/wallet/page.tsx
import ErrorBoundary from '@/shared/ui/ErrorBoundary';
import { Suspense } from 'react';

export default function WalletPage() {
  return (
    <ErrorBoundary title="Error cargando wallet">
      <Suspense fallback={<WalletSkeleton />}>
        <WalletContent />
      </Suspense>
    </ErrorBoundary>
  );
}
```

### retry() vs reset()
- `retry()` — re-fetch servidor + re-render subtree. Usar para errores de datos.
- `reset()` — solo limpia estado error. Usar para errores puramente cliente.

### Para try/catch en Server Components
Usar `unstable_rethrow` de `next/navigation` para no capturar errores internos:

```ts
import { unstable_rethrow } from 'next/navigation';

try {
  const data = await fetchData();
} catch (err) {
  unstable_rethrow(err); // re-throws notFound(), redirect(), etc.
  throw new Error('Failed to load data');
}
```

## Route Handlers

```typescript
// src/app/api/example/route.ts
import { NextRequest, NextResponse } from 'next/server'

export async function GET(request: NextRequest) {
  return NextResponse.json({ data: 'value' })
}

export async function POST(request: NextRequest) {
  const body = await request.json()
  return NextResponse.json({ success: true })
}
```

- No mezclar `route.ts` con `page.tsx` en mismo directorio
- Route handlers NO tienen acceso a React DOM
- Para mutaciones internas preferir Server Actions sobre Route Handlers

## Metadata

```typescript
// Static
export const metadata = {
  title: 'CryptoDuels - Lobby',
  description: 'P2P duels platform on Ronin blockchain',
}

// Dynamic
export async function generateMetadata({ params }) {
  const { id } = await params
  const duel = await getDuel(id)
  return { title: `Duel #${duel.id} - CryptoDuels` }
}
```

- OG images: `opengraph-image.tsx` (recibe `params` como Promise en v16)
- File-based: `favicon.ico`, `apple-icon.png`, `robots.txt`, `sitemap.xml`
- Multiple icon formats soportados (v16.2): `icon`, `appleIcon`, `opengraphImage`, `twitterImage`

## Image & Font

- Siempre `next/image` sobre `<img>`. Requiere `width`+`height` o `fill`
- Remote images: configurar `images.remotePatterns` (no `images.domains` — deprecated)
- `priority` en LCP images (hero, above-the-fold)
- `images.maximumDiskCacheSize` (v16.1.7): LRU disk cache para `next/image` — limita uso de disco en produccion
- `ImageResponse` (v16.2): 2x más rápido para imágenes básicas, hasta 20x para imágenes complejas. Default font cambiado de Noto Sans a Geist Sans.
- `next/font`: self-hosted, zero layout shift. Configurar `subsets: ['latin']`
- `images.maximumResponseBody` (v16.2): limita tamano maximo de respuesta de imagen optimization. Previene DoS.

## Bundling

Ver [bundling.md](./bundling.md) para:
- Packages server-incompatibles (window/document): `dynamic()` con `ssr: false`
- Native bindings: `serverExternalPackages`
- ESM/CJS issues: `transpilePackages`
- Bundle analysis (16.1+): `next experimental-analyze`
- Turbopack es default en v16 (dev + build)

## Anti-patron: `<a>` en vez de `<Link>` para rutas internas

SIEMPRE usar `next/link` para enlaces internos. `<a href>` causa full page reload, pierde client-side navigation, prefetching, y scroll position. React Doctor lo detecta automaticamente.

```tsx
// MAL: full reload, sin prefetch
<a href="/privacidad" target="_blank">Politica de Privacidad</a>

// BIEN: client-side navigation + prefetch
import Link from "next/link"
<Link href="/privacidad" target="_blank">Politica de Privacidad</Link>
```

Excepcion: enlaces externos (`https://...`) SI usan `<a>` nativo.

## Security Headers

Configurar en `next.config.ts` via `headers()`. Vercel aplica algunos por defecto, pero CSP y Permissions-Policy requieren config explicita.

```typescript
// next.config.ts
const nextConfig: NextConfig = {
  async headers() {
    return [{
      source: '/(.*)',
      headers: [
        { key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains; preload' },
        { key: 'X-Content-Type-Options', value: 'nosniff' },
        { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
        { key: 'Permissions-Policy', value: 'geolocation=(), microphone=(), camera=()' },
        // CSP — ajustar segun dependencias (Sentry, analytics, etc.)
        { key: 'Content-Security-Policy', value: "default-src 'self'; script-src 'self' 'unsafe-inline'; img-src 'self' data: https:; frame-ancestors 'self'" },
      ],
    }]
  },
}
```

| Header | Que previene |
|--------|-------------|
| `Strict-Transport-Security` | Downgrade a HTTP |
| `X-Content-Type-Options` | MIME type sniffing |
| `Referrer-Policy` | Leak de URLs a terceros |
| `Permissions-Policy` | Acceso no autorizado a hardware |
| `Content-Security-Policy` | XSS, injection de scripts |

**Input safety**: preferir `element.textContent` sobre `innerHTML`. Si HTML es necesario, sanitizar con DOMPurify. NUNCA `dangerouslySetInnerHTML` con datos de usuario.

### Security Fixes (v16.1.7)

- Server Actions bloqueados desde contextos privacy-sensitive por defecto (CVE-2026-27978)
- WebSocket dev-only: bloqueo de conexiones cross-site desde origenes sensibles (CVE-2026-27977)
- `http-proxy` parcheado contra request smuggling en rewrites (CVE-2026-29057)
- `maxPostponedStateSize` siempre respetado en cache components (CVE-2026-27979)

### Security Fixes (v16.2.6) — 13 advisories coordinados

**High (7):**
- GHSA-8h8q-6873-q5fj: DoS con Server Components (CVE-2026-23870)
- GHSA-267c-6grr-h53f: Middleware/Proxy bypass via segment-prefetch routes
- GHSA-26hh-7cqf-hhc6: Bypass incompleto (follow-up)
- GHSA-mg66-mrh9-m8jx: DoS via connection exhaustion en Cache Components
- GHSA-492v-c6pp-mqqv: Bypass via dynamic route parameter injection
- GHSA-c4j6-fc7j-m34r: SSRF en WebSocket upgrades
- GHSA-36qx-fr4f-26g5: Bypass en Pages Router i18n

**Moderate (4):**
- GHSA-ffhc-5mcf-pf4q: XSS en CSP nonces
- GHSA-gx5p-jg67-6x7h: XSS en beforeInteractive scripts
- GHSA-h64f-5h5j-jqjh: DoS en Image Optimization API
- GHSA-wfc6-r584-vfw7: Cache poisoning en RSC responses

**Low (2):**
- GHSA-vfv6-92ff-j949: Cache poisoning via collisions en cache-busting
- GHSA-3g8h-86w9-wvmq: Cache poisoning en middleware redirects

**Core fixes incluidos:**
- Prerender recovery: preservar HTTP access fallbacks
- Fallback route params casing en app-page handler
- Invalid HTML response en route-level RSC requests (deployment adapters)
- Patch setHeader para direct route handlers
- Deployment ID incluido en cache handler keys
- Double-encoding de URL pathname en client param parsing

### Security Fixes (v16.2.4)

- CVE-2026-23869 parchado en backport. Detalle: `vercel.com/changelog/summary-of-cve-2026-23869`

## Deprecated Browser APIs — Evitar

| Evitar | Usar en su lugar |
|--------|-----------------|
| `document.write()` | `createElement` + `appendChild` |
| Synchronous XHR | `await fetch()` |
| Non-passive scroll listeners | `{ passive: true }` |
| `<a>` sin `rel` en links externos | `rel="noopener noreferrer"` |

## Hydration Errors

Causas comunes:
- Browser APIs en render (`window`, `localStorage`, `navigator`)
- `Date.now()` o `Math.random()` diferente server/client
- HTML invalido (`<p>` dentro de `<p>`, `<div>` dentro de `<a>`)
- Extensions del browser que modifican DOM
- **Atributo `style` con CSS custom properties** (Radix Collapsible, etc.): server serializa minificado, browser normaliza con espacios → attribute mismatch
- **Página servida desde HTTP cache** (v16.2.7 fix): hydration puede fallar si la pagina se sirve del HTTP cache del browser — se parcheo en 16.2.7

Fix: mover browser APIs a `useEffect`, usar `suppressHydrationWarning` solo como ultimo recurso

### Anti-patron: `suppressHydrationWarning` para attribute diffs

En React 19, `suppressHydrationWarning` **solo suprime diffs de texto content**, NO de atributos (`style`, `className`). Si el mismatch es en un atributo (e.g. Radix Collapsible style whitespace), la unica solucion limpia es client-only rendering via `dynamic({ ssr: false })` en un wrapper `'use client'`.

### Anti-patron: `dynamic({ ssr: false })` en Server Components

Next.js 16 NO permite `ssr: false` con `next/dynamic` en Server Components. Requiere un wrapper intermedio `'use client'`:

```tsx
// faq-wrapper.tsx ('use client')
import dynamic from "next/dynamic"
const FAQ = dynamic(() => import("./faq-section"), { ssr: false })
export default function FAQWrapper() { return <FAQ /> }

// page.tsx (Server Component) — importa el wrapper normalmente
import FAQWrapper from "./faq-wrapper"
```

## Parallel & Intercepting Routes

- Parallel: `@slot` directories. Requieren `default.tsx` (v16 breaking)
- Intercepting: `(.)segment` para modals. Cerrar con `router.back()`
- Pattern modal: `@modal/(.)photo/[id]/page.tsx` intercepta `/photo/[id]`

## v16.2 Performance & Security Highlights

- **~400% faster dev server startup** vs 16.1 — Turbopack defers module compilation until browser requests route
- **~50% faster rendering** — 350% faster RSC payload deserialization (React contribution) → **25-60% faster HTML render** segun tamano del payload RSC. Critico para CryptoDuels lobby con muchos `DuelCard` server-rendered
- **Server Fast Refresh** — server components hot-reload without full page reload (default en 16.2)
- **Subresource Integrity (SRI)** for JS files via Turbopack
- **Separate `.next/dev` output** — `next dev` and `next build` use different dirs, enabling concurrent execution
- **`images.qualities` default changed** from all qualities to `[75]` only — restore via `images: { qualities: [25, 50, 75, 100] }`
- **Turbopack File System Caching** ahora stable (era beta en 16.1)
- **Tree shaking of destructured dynamic imports** — unused exports removed from `import()`
- **`postcss.config.ts` support** en Turbopack (16.2)
- **Server Function Logging** — logs en terminal en dev (nombre, args, tiempo, archivo) — activo por defecto
- **Hydration Diff Indicator** — overlay muestra diff `+ Client` / `- Server`
- **Error Causes in Dev Overlay** — muestra `Error.cause` chains hasta 5 niveles
- **New default 500 error page** — rediseñado en 16.2
- **AI Agent DevTools** (experimental) — terminal access to React DevTools and Next.js diagnostics
- **Focus management rework** (App Router) — tras navegacion ya no se enfoca el primer descendiente, ahora se *blurea* el elemento activo (matcheando navegacion del browser). Verificar a11y custom: si dependias del auto-focus, ahora hay que llamar `ref.focus()` explicito en `useEffectEvent`
- **Scroll behavior override removed** — Next.js ya no sobrescribe tu `scroll-behavior` CSS durante navegacion (v16 breaking behavior change)

## v16.2 Bug Fixes (16.2.7)

- Hydration failure cuando pagina se sirve desde HTTP cache del browser
- Catch-all `router.query` corruption con `basePath` + `rewrites`
- Non-ASCII characters en cache tags — ahora se encodean correctamente
- Server action forwarding loop con middleware rewrites
- Turbopack hash encoding: base40 → base38 (mejor performance)
- `"type: module"` en project dir con standalone/adapters
- Propagation de adapter preferred regions
- FormData entries ya no se pierden en 16.2.x
- LocalPathOrProjectPath PostCSS config resolution en Turbopack

## v16.2 Config Reference (nuevo)

```typescript
// next.config.ts — opciones añadidas en 16.2
const nextConfig: NextConfig = {
  // Browser console logs → terminal en dev (16.2)
  logging: {
    browserToTerminal: true,   // true = todos | 'warn' | 'error' (default)
  },

  // Build Adapters (stable en 16.2, antes alpha)
  // adapterPath: './my-adapter/dist/index.js',

  // Server Fast Refresh (16.2.x patch) — hot-reload de Server Components
  // sin recargar pagina completa. Activar en dev acelera iteracion en RSC
  serverFastRefresh: true,

  // Strict route types (16.2) — valida tipos de page/route props en build
  // experimental.strictRouteTypes: true,

  // Maximum response body size for image optimization (16.2)
  // images: { maximumResponseBody: 1_048_576 }, // 1MB

  // Turbopack config (top-level en 16, antes experimental)
  // turbopack: { fileSystemCacheForBuild: true },

  // SRI support (16.2)
  // experimental: { sri: { algorithm: 'sha256' } },
}

export default nextConfig
```

### Production debugger (16.2)

`next start --inspect` engancha el Node.js debugger al servidor de produccion (antes solo `next dev --inspect` en 16.1). Util para profiling CPU/memoria en CryptoDuels Vercel preview o staging — NO en produccion publica.

### Server Function Logging (16.2)

En dev, las Server Functions se loguean automáticamente en terminal: nombre de función, argumentos, tiempo de ejecución, y archivo fuente. No requiere config — activo por defecto.

### Hydration Diff Indicator (16.2)

El overlay de errores ahora muestra un diff `+ Client` / `- Server` en mismatches de hidratación, haciendo inmediatamente obvio qué divergió entre server render y client render.

### Experimental: prefetchInlining (16.2)

Agrupa todos los segmentos de una ruta en una sola respuesta de prefetch en lugar de peticiones individuales por segmento. Reduce el número de requests a uno por `<Link>`, pero duplica datos de layout entre rutas.

```typescript
// next.config.ts
const nextConfig = {
  experimental: {
    prefetchInlining: true,  // default: false — tradeoff: menos requests vs mayor payload
  },
}
```

### Experimental: cachedNavigations (16.2)

Cachea datos de Server Components de navegaciones y cargas iniciales para visitas repetidas instantáneas. Requiere `cacheComponents: true`.

```typescript
const nextConfig = {
  cacheComponents: true,
  experimental: {
    cachedNavigations: true,
  },
}
```

### Experimental: appNewScrollHandler (16.2)

Nuevo handler de scroll para navegacion. Cambia el comportamiento de scroll durante transiciones de ruta.

### NEXT_DEPLOYMENT_ID global (16.2)

Variable global disponible en runtime: `process.env.NEXT_DEPLOYMENT_ID`. Útil para identificar la deployment en logs y monitoring.

### transitionTypes en Link (16.2)

Trigger animaciones View Transition distintas según el tipo de navegación. Solo App Router.

```tsx
import Link from 'next/link'

<Link href="/lobby" transitionTypes={['slide-in']}>
  Ir al Lobby
</Link>

// En la ViewTransition — react responde al tipo
<ViewTransition name="slide">
  <div>...</div>
</ViewTransition>
```

## v16 Config Reference

```typescript
// next.config.ts
import type { NextConfig } from 'next'

const nextConfig: NextConfig = {
  cacheComponents: true,   // Habilita 'use cache' (reemplaza experimental.ppr)
  reactCompiler: true,     // React Compiler estable (auto-memoization)
  // turbopack: { ... }    // Config Turbopack (top-level en v16)
}

export default nextConfig
```

## Suspense Boundaries

- `useSearchParams()` requiere `<Suspense>` boundary — causa CSR bailout sin el
- `usePathname()` seguro sin Suspense
- Wrap componentes con `useSearchParams` en Suspense para evitar full-page CSR

### Anti-patrones

- **NO duplicar JSON-LD nonce pattern sin utilidad compartida** — El patron async headers() → get nonce → reportError → script tag aparece en 3+ archivos (root layout, marketing layout, marketing page). Extraer a `<JsonLd data={obj} module="name" />` compartido cuando se necesite un 4to uso. Descubierto en enterprise-review 2026-02-26. Ver: `src/app/layout.tsx`, `src/app/(marketing)/layout.tsx`, `src/app/(marketing)/page.tsx`
- **NO usar Suspense sin error boundary** — Suspense NO es error boundary. Si el async child lanza, el error escapa al 500 genérico sin captura Sentry. SIEMPRE envolver con un `catchError` boundary: `<ErrorBoundary><Suspense>...</Suspense></ErrorBoundary>`. Preferir `unstable_catchError` de `next/error` sobre `react-error-boundary` — maneja `notFound()`/`redirect()` correctamente y `retry()` re-fetches server data. Descubierto en enterprise-review 2026-03-01. Ver: `src/app/(dashboard)/admin/page.tsx`, `src/app/(dashboard)/dashboard/page.tsx`
- **NO hardcodear sufijo en title metadata** — Usar solo el nombre de la seccion (`title: "Lobby"`) y dejar que el `template: '%s — CryptoDuels'` del root layout lo aplique. Hardcodear `"Lobby | CryptoDuels"` causa drift cuando el template cambia.
- **NO usar `prefers-reduced-motion` media query para saltar animaciones de juego** — `window.matchMedia('(prefers-reduced-motion: reduce)')` devuelve `true` para usuarios de Windows con "Efectos de animación" desactivados en Configuración del sistema. El global CSS kill (`* { animation-duration: 0.01ms !important }`) dentro de `@media (prefers-reduced-motion: reduce)` silencia toda animación CSS incluyendo coin flip, dice roll, etc. Fix: usar atributo `data-game-animation` en el contenedor de animación de juego con override de especificidad CSS. Playwright no reproduce este bug porque usa la configuración por defecto del browser. Ver `framer-motion-game-animations` skill §9 y `tailwind-v4-shadcn` skill § data-game-animation para el patrón completo.

- **`forwardRef` is obsolete in React 19** — pass `ref` directly as a prop. Components receive `ref` in their props object automatically.

- **NO usar `useEffect` directamente** — `useEffect` es la fuente #1 de race conditions, loops infinitos y bugs de dependencias. Usar en su lugar:
  - **Estado derivado** → calcular en render, no sincronizar con effect
  - **Event handlers** → lógica en `onClick`/`onSubmit`, no en effects
  - **Server Components** → data fetching en el servidor, no `useEffect` + `fetch`
  - **TanStack Query** → para client-side data fetching con cache
  - **`useMountEffect`** → único escape hatch para sync con sistema externo al montar:
  ```typescript
  function useMountEffect(effect: () => void | (() => void)) {
    useEffect(effect, []) // eslint-disable-line react-hooks/exhaustive-deps
  }
  ```
  Razón: dependency arrays ocultan acoplamiento, refactors inocentes cambian comportamiento silenciosamente, y los agentes de IA lo agregan "por si acaso" creando bugs. Referencia: Factory (2026).
