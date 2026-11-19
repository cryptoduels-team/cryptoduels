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

> Actualizado 2026-11-18: proyecto pinna **`next@16.4.5`** (`apps/web/package.json`, resuelto 16.4.5 en `pnpm-lock.yaml`); npm latest **16.4.6** (2026-11-09, LTS active) [verified] https://registry.npmjs.org/-/package/next/dist-tags. **DRIFT abierto: 16.4.6 es el LTS actual y el repo está en 16.4.5.** El gap 16.4.5→16.4.6 son backports sin breaking changes: auto-compresión de respuestas de Route Handlers si no vienen ya comprimidas (#101280), GC/fugas de memoria de Turbopack dev (#100279, #100370, #101308) y pin de Tailwind 4.3.3 en `create-next-app`/tests (#101061, #101176, #101307) [verified] https://github.com/vercel/next.js/releases/tag/v16.4.6. Canary `16.5.0-canary.x` en curso (canary.54 al 2026-11-18) [verified] https://registry.npmjs.org/-/package/next/dist-tags. Historial en `nextjs16-skills` §Version History.

> Verificado: 2026-11-18. Ruta de parches desde el pin actual: **16.4.5** (2026-11-03, security release — 7 advisories Moderate, ver §16.4.5 abajo) [verified] https://github.com/vercel/next.js/releases/tag/v16.4.5, **16.4.4** (2026-11-02, bugfixes — CSP nonce bootstrap Turbopack+PPR #100907) [verified] https://github.com/vercel/next.js/releases/tag/v16.4.4, **16.4.2** (security patch) [verified] https://github.com/vercel/next.js/releases/tag/v16.4.2. Bump de version en `package.json` = decision del humano (la gestiona `pnpm install`); esta skill documenta la version, no la aplica.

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
- `proxy.ts` reemplaza `middleware.ts` (v16): `middleware.js/ts` está deprecated. El archivo exporta una sola función, `export function proxy(request)` o `export default function proxy` — ya no `middleware()` [verified] https://nextjs.org/docs/app/api-reference/file-conventions/middleware
- **Runtime de proxy**: corre en Node.js y el option `runtime` NO existe en el archivo; declararlo (`runtime: 'edge'`) lanza error. Se puede marcar `async` y usar `await` [verified] https://nextjs.org/docs/app/api-reference/file-conventions/middleware
- **Flags renombrados**: `skipMiddlewareUrlNormalize` → `skipProxyUrlNormalize` (sigue vivo `skipTrailingSlashRedirect`) [verified] https://nextjs.org/docs/app/api-reference/file-conventions/middleware
- **Migración**: `pnpm dlx @next/codemod@canary middleware-to-proxy .` renombra archivo y función. El codemod general `upgrade latest` también cubre el rename, pero NO todas las migraciones — `middleware-to-proxy` es el específico [verified] https://nextjs.org/docs/app/api-reference/file-conventions/middleware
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

Codemod: `pnpm dlx @next/codemod@latest next-async-request-api .` (pnpm, nunca `npx` — invariante del repo)
Type helpers: `pnpm --filter web exec next typegen` genera `PageProps`, `LayoutProps`, `RouteContext` (ya corre dentro de `pnpm --filter web type-check`)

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

### Turbopack es el bundler por defecto (v16)

- `next dev` y `next build` corren con Turbopack. Ya no hace falta (ni aplica) `--turbopack` en los scripts [verified] https://nextjs.org/docs/app/guides/upgrading/version-16
- **Config custom de webpack + `next build` = build fallido**, deliberadamente, para no arrancar con config ignorada. Tres salidas: `next build --turbopack` (ignora la config), migrar la config a Turbopack, o `next build --webpack` (opt-out) [verified] https://nextjs.org/docs/app/guides/upgrading/version-16
- CryptoDuels: `apps/web/next.config.mjs` todavía declara `webpack: (config) => ...` (fallbacks `fs`/`net`/`tls` y externals de WalletConnect) y el script `build` es `next build` pelado. Si el build falla por “webpack configuration found”, la causa es esta y la salida documentada es `--webpack` o migrar esos fallbacks a `turbopack.resolveAlias`
- **Config**: `experimental.turbopack.*` → `turbopack.*` top-level (el codemod `upgrade latest` lo migra) [verified] https://nextjs.org/docs/app/guides/upgrading/version-16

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

**16.3.7** (2026-09-29 — bugfix backports): Backports de estabilidad sin breaking changes.  
> Fuente: https://github.com/vercel/next.js/releases/tag/v16.3.7

**16.4.2** (2026-10-19 — **PATCH DE SEGURIDAD OBLIGATORIO**): Patch de seguridad urgente sobre 16.4.1. Fixes de estabilidad en turbo-tasks snapshot, estabilidad de Turbopack dev. **Sin breaking changes** — upgrade directo sin codemods. Contiene los parches de los 3 advisories de 16.4.1 (2 Critical, 1 High).  
> Fuente: https://github.com/vercel/next.js/releases/tag/v16.4.2

**16.4.5** (2026-11-03 — **SECURITY RELEASE, es el pin actual del repo**): 7 advisories **Moderate**. CryptoDuels ya corre esta version, asi que **ya tiene los parches**; queda documentado para saber que no se debe bajar de aqui.

| Advisory | Que es | Exposicion en CryptoDuels |
|----------|--------|---------------------------|
| GHSA-mfr8-8qww-v76h | Disclosure cross-tenant en `use cache` llamada via `unstable_cache` | No: `apps/web` no usa `'use cache'` ni `unstable_cache`, y `cacheComponents` esta off |
| GHSA-vc7v-qv4w-wrv8 | Cache leak entre valores de root params en `use cache` anidado (follow-up) | No, misma razon |
| GHSA-vvgp-ww4w-46vf | Cache poisoning de fallback shells compartidos en Cache Components via route params del request | No si no se habilita `cacheComponents` |
| GHSA-rhh4-g77r-r9qj | Disclosure/poisoning cross-user en `use cache` con argumentos binarios | No |
| GHSA-pc58-hwjq-p385 | Cross-client response injection en self-hosted que forwardean responses fetcheadas | No: deploy en Vercel, no self-hosted |
| GHSA-7qx7-33qx-rqx2 | Bypass del rechazo de SVG en image optimization | **Si**: `next/image` en uso; un SVG de origen no controlado que llegue a `/_next/image` es vector |
| GHSA-f3mh-rxg3-f5g2 | Exposicion de cookies HttpOnly via internal response header en rutas Edge runtime | Bajo: `proxy.ts` corre en Node.js y no declara `runtime` |

> Fuente unica (lista literal de advisories y severidad): https://github.com/vercel/next.js/releases/tag/v16.4.5
> **Regla practica**: el dia que se habilite `cacheComponents` o se introduzca `unstable_cache`, los cuatro advisories de cache de 16.4.5 vuelven a ser relevantes — revisar la version en uso antes de mergear.

**16.4.4** (2026-11-02 — **BUGFIX BACKPORT**): Sin CVEs nuevos. Fix crítico para CryptoDuels: **CSP nonce ahora se aplica al bootstrap de Turbopack con PPR** (#100907) [verified] https://github.com/vercel/next.js/releases/tag/v16.4.4. Next reemplaza `jsonwebtoken` por `fast-jwt` (#100885) [verified] https://github.com/vercel/next.js/releases/tag/v16.4.4. No breaking changes — backport de estabilidad.

**16.4.6** (2026-11-09 — **LTS ACTIVE, UPGRADE RECOMENDADO**): Latest stable LTS. **Auto-compresión de respuestas de Route Handlers** (#101280) — gzip/deflate automatico cuando la respuesta no viene ya comprimida [verified] https://github.com/vercel/next.js/releases/tag/v16.4.6. **GC y fuga de memoria en Turbopack dev** (#100279, #100370, #101308) [verified] https://github.com/vercel/next.js/releases/tag/v16.4.6. **Pin de Tailwind 4.3.3** en `create-next-app` y tests (#101061, #101176, #101307) — solo scaffolds nuevos, no afecta al repo [verified] https://github.com/vercel/next.js/releases/tag/v16.4.6. Sin breaking changes — backport de bugfixes.

**16.4.1** (2026-10-14 — **CRITICAL SECURITY RELEASE**): Tres advisories introducidos en 16.4.1, parcheados en 16.4.2. El release page solo publica IDs GHSA — no asignar numeros CVE a mano.

| Advisory | Severity | Impacto CryptoDuels |
|----------|----------|---------------------|
| GHSA-673q-mjm6-r5xr — **RCE en `use cache` con typed arrays** | Critical | **Nulo hoy**: `apps/web` no usa `'use cache'` ni `unstable_cache` y `cacheComponents` esta off. Pasa a alto el dia que se habilite Cache Components. |
| GHSA-2464-fhr4-w9xw — **RCE en Image Optimization API con SVGs** | Critical | **Medio**: aplica si un SVG no controlado llega a `next/image` o `ImageResponse`; branding estatico no es vector. |
| GHSA-p3m5-59mp-jv5r — **DoS en Server Actions** | High | **Solo si hay Server Actions**: verificar antes de asumirlo; las mutaciones del repo van por route handlers y por el WS del worker. |

> Fuentes: https://github.com/vercel/next.js/releases/tag/v16.4.1  
> Pre-patch: **16.3.8 es vulnerable a los 3 advisories de 16.4.1** — upgrade obligatorio.

**16.3.6** (2026-09-22 — CRITICAL RCE FIX): Parchea **GHSA-vcvr-r3jv-pc5j** — RCE en `next/og ImageResponse`. **Upgrade OBLIGATORIO para CryptoDuels si usas `next/og` para generar imagenes OG dinamicas via `ImageResponse`.** Este es el security release mas critico desde 16.3.3. No hay breaking changes.  
> Fuente: https://github.com/vercel/next.js/security/advisories/GHSA-vcvr-r3jv-pc5j  
> Fuente: https://github.com/vercel/next.js/releases/tag/v16.3.6

> **Canary 16.5.0 (previews, NO estable)**: Pages Router React 18 deprecated en 16.5.0-canary.x. `use cache` NO soportado dentro de proxy.ts (antes middleware.ts) [verified] https://github.com/vercel/next.js/releases/tag/v16.5.0-canary.42. `unstable_cache` NO persiste entre deployments [verified] https://github.com/vercel/next.js/releases/tag/v16.5.0-canary.35. 16.5.0-canary.46 (2026-11-09) [verified] https://github.com/vercel/next.js/releases/tag/v16.5.0-canary.46.
> Fuente: https://github.com/vercel/next.js/releases

> **Actual stable**: **16.4.6** (2026-11-09, npm latest, LTS active). DRIFT: el repo pinna 16.4.5. Sin breaking changes entre 16.4.5 y 16.4.6 — upgrade directo [verified] https://github.com/vercel/next.js/releases/tag/v16.4.6

> **Full CVE catalog**: ver skill `nextjs16-skills` §Version History.

### Next.js 16.4.0 — Novedades

- **Auth con Cache Components** (new guide): guia oficial de autenticacion usando `cache` + Cache Components [verified] https://nextjs.org/docs/app/guides/auth-with-cache
- **`next analyze`** export + Skills: tool CLI para metrics de build y bundle [verified] https://github.com/vercel/next.js/releases/tag/v16.4.0 (doc #99738)
- **Instant Navigation quick start**: docs de arranque para Instant Navigation [verified] https://nextjs.org/docs/app/getting-started/instant-navigation
- **Client-side fetching guide** (new): guia oficial de patrones de fetching en cliente [verified] https://nextjs.org/docs/app/building-your-application/data-fetching/client-side-fetching
- **Legacy PPR code paths removidos**: senal interna de PPR via Cache Components (#96868, #96827). No afecta Apps con PPR habilitado.
- **Fixes**: Server Actions en rutas dynamic PPR (#96932), stale data tras navigation con revalidation (#95439).
- **Pages Router React 18 deprecated** en 16.4.0-canary.10 (#97689) — Pages Router en si NO esta deprecado, pero React 18 queda como version legacy.

> **Nota bump**: 16.4.2 es la version stable mas reciente (patch de seguridad sobre 16.4.1). Bump de `next` en package.json es decision del humano (gestionado via `pnpm install`). La skill documenta la version, no la aplica.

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

## Material de referencia

El contenido de profundidad de este documento vive en [`references/v16-2-config-reference.md`](references/v16-2-config-reference.md): v16.2 Config Reference, Deprecated / Breaking (v16.2+), v16 Config Reference (16.3+), v16.3 Instant Navigation + Partial Prefetch, Suspense Boundaries.
