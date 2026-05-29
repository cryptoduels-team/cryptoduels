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

> Verificado: 2026-05-29. Proyecto CryptoDuels usa `next@^16.2.6` (PR #395), `react@^19.2.6`. Ultimo estable: **16.2.6** (patch de seguridad mayo 2026). 16.3.0-canary en desarrollo activo. Turbopack default en dev+build.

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
- `proxy.ts` reemplaza `middleware.ts` (v16). Corre en **Node.js runtime** (no Edge). `middleware.ts` sigue soportado para Edge pero deprecated. Codemod: `npx @next/codemod@latest middleware-to-proxy .`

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
- **`refresh()` de `next/cache`**: llama desde un Server Action para refrescar el router cliente sin revalidar datos cacheados. Usar cuando la mutación no tiene tag (e.g. marcar notificación como leída). NO reemplaza `updateTag`/`revalidateTag` — solo refresca la vista
- **Route Handlers**: solo para APIs publicas, webhooks, o integraciones externas
- **Evitar waterfalls**: `Promise.all()` para fetches paralelos, `<Suspense>` para streaming
- **Client data**: TanStack Query v5 (patron del proyecto). No `useEffect` + `fetch`

## Caching (v16)

- `cacheComponents: true` en `next.config.ts` — habilita `'use cache'` directive
- Profiles: `'default'`, `'seconds'`, `'minutes'`, `'hours'`, `'days'`, `'weeks'`, `'max'`
- `cacheTag('tag')` + `updateTag('tag')` (Server Actions, read-your-writes)
- `revalidateTag('tag', 'max')` para SWR (background revalidation) — **el segundo argumento (perfil cacheLife) es OBLIGATORIO en v16; la forma de un solo argumento está deprecada y generará error TypeScript**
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

## Image & Font

- Siempre `next/image` sobre `<img>`. Requiere `width`+`height` o `fill`
- Remote images: configurar `images.remotePatterns` (no `images.domains` — deprecated)
- `priority` en LCP images (hero, above-the-fold)
- `images.maximumDiskCacheSize` (v16.1.7): LRU disk cache para `next/image` — limita uso de disco en produccion
- `ImageResponse` (v16.2): 2x más rápido para imágenes básicas, hasta 20x para imágenes complejas. Default font cambiado de Noto Sans a Geist Sans.
- `next/font`: self-hosted, zero layout shift. Configurar `subsets: ['latin']`

## Bundling

Ver [bundling.md](./bundling.md) para:
- Packages server-incompatibles (window/document): `dynamic()` con `ssr: false`
- Native bindings: `serverExternalPackages`
- ESM/CJS issues: `transpilePackages`
- Bundle analysis (16.1+): `next experimental-analyze`
- Turbopack es default en v16 (dev + build)
- **Turbopack FileSystem Cache** (v16.1): artifacts del compilador en disco entre reinicios. Dev: **estable y activo por defecto**. Build: experimental (`experimental.turbopackFileSystemCacheForBuild: true`)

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

### Security Fixes (RSC — Mayo 2026, críticos)

**Actualizar a la última patch inmediatamente.** Dos CVEs adicionales en RSC:
- **CVE-2025-55184** (High — DoS): agotamiento de recursos en RSC bajo carga específica
- **CVE-2025-55183** (Medium — Source Exposure): exposición de código fuente en RSC con configuración específica

Afectan Next.js 13.x, 14.x, 15.x, y 16.x. Corregidos en la patch más reciente.

### Security Fixes (v16.2.5 / v16.2.6 — Mayo 2026, coordinado)

**Actualizar a `next@>=16.2.6` inmediatamente.** Lanzamiento coordinado de 13 advisories:

- **Auth bypass** vía segment-prefetch en App Router (GHSA-267c-6grr-h53f, GHSA-26hh-7cqf-hhc6 — fix incompleto en 16.2.5, completado en 16.2.6)
- **DoS RSC** por agotamiento de conexiones con Cache Components (CVE-2026-23870)
- **SSRF** en apps con WebSocket upgrades (GHSA-c4j6-fc7j-m34r)
- **XSS** en nonces CSP + scripts `beforeInteractive` con input no confiable
- **Proxy bypass** en Pages Router con i18n (GHSA-36qx-fr4f-26g5) y mediante inyección en parámetros dinámicos
- CVE-2026-23869 (CPU exhaustion en RSC) ya incluido en backport previo

> El proyecto usa `"next": "^16.2.6"` en `package.json` — `pnpm up next` para confirmar que está en la última patch.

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

Fix: mover browser APIs a `useEffect`, usar `suppressHydrationWarning` solo como ultimo recurso

## `unstable_retry()` — Error Recovery (v16.2+)

Combina `router.refresh()` + `reset()` dentro de `startTransition()`. Re-fetches datos del servidor Y limpia el estado de error en una sola operación. Preferido sobre `reset()` para la mayoría de escenarios de recuperación:

```tsx
// error.tsx
'use client'
import { unstable_retry as retry } from 'next/navigation'

export default function ErrorPage({ error, reset }: { error: Error; reset: () => void }) {
  return (
    <div role="alert">
      <p>Algo salió mal</p>
      <button onClick={() => retry()}>Reintentar</button>  {/* re-fetch + reset */}
      <button onClick={reset}>Solo limpiar error</button>  {/* solo reset */}
    </div>
  )
}
```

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

- **87% faster dev server startup** vs 16.1 — Turbopack defers module compilation until browser requests route
- **350% faster RSC payload deserialization** (React contribution) → **25-60% faster HTML render** segun tamano del payload RSC. Critico para CryptoDuels lobby con muchos `DuelCard` server-rendered
- **Server Fast Refresh** — server components hot-reload without full page reload
- **Subresource Integrity (SRI)** for JS files via Turbopack
- **Separate `.next/dev` output** — `next dev` and `next build` use different dirs, enabling concurrent execution
- **`images.qualities` default changed** from all qualities to `[75]` only — restore via `images: { qualities: [25, 50, 75, 100] }`
- **Security patches**: CVE-2026-27979 (PPR DoS via `next-resume` header), CVE-2026-29057 (http-proxy), CVE-2026-23869 + mayo 2026 coordinated (ver sección Security)
- **AI Agent DevTools** (experimental) — terminal access to React DevTools and Next.js diagnostics for AI coding agents
- **Focus management rework** (App Router) — tras navegacion ya no se enfoca el primer descendiente, ahora se *blurea* el elemento activo (matcheando navegacion del browser). Verificar a11y custom: si dependias del auto-focus, ahora hay que llamar `ref.focus()` explicito en `useEffectEvent`
- **`<Activity />`** (React 19.2, estable en v16) — renderiza UI en segundo plano con `display: none` pero **mantiene estado y limpia Effects**. Útil para pre-renderizar pantalla de duelo activo mientras el usuario navega sin perder subscripciones WS. Importar de `react`: `import { unstable_Activity as Activity } from 'react'`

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
}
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

> **16.3 canary (forward-look):** Con `cacheComponents: true`, tres flags pasan a activarse **por defecto** en 16.3: `cachedNavigations`, `varyParams`, y `optimisticRouting`. No requieren config explícita. Monitorizar al hacer upgrade para detectar cambios de comportamiento en rutas con parámetros dinámicos.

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
  // turbopack: { ... }    // Config Turbopack (antes en experimental.turbopack)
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
