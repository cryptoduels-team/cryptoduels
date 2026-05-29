---
name: next-upgrade
description: Actualizar Next.js siguiendo guias oficiales de migracion y codemods — adaptado al monorepo CryptoDuels
argument-hint: "[version-destino]"
scope: root
auto_invoke:
  - "Use when relevant: Actualizar Next.js siguiendo guias oficiales de migracion y codemods — adaptado al monorepo CryptoDuels"
---

# Actualizar Next.js (CryptoDuels)

> Verificado: 2026-05-29 — Next.js 16.2.6 (latest stable). 16.3.0-canary.31 en progreso.

Actualiza Next.js en el monorepo CryptoDuels (`apps/web/`) siguiendo las guias oficiales de migracion.

## Contexto del proyecto

- **Next.js actual**: 16.2.6 (App Router) — **version minima obligatoria**: 16.2.6 parchea 13 CVEs (mayo 2026)
- **React**: 19.2 con React Compiler **1.0 estable** (`babel-plugin-react-compiler`)
- **Tailwind CSS**: v4.2.4 (pinned, NO `^` — validar breaking changes antes de actualizar)
- **Monorepo**: Turborepo + pnpm 9.15 (`apps/web/`, `apps/worker/`, `packages/shared/`)
- **Proxy**: Usamos `apps/web/proxy.ts` (NO `middleware.ts`) — ya migrado por CVE-2025-29927
- **Bundler**: Turbopack (default desde v16, config top-level en `next.config.ts`)
- **PWA**: Serwist 9.5 (verificar compatibilidad con nueva version)
- **Error tracking**: Sentry (`@sentry/nextjs` 10.48+ — verificar compatibilidad)
- **Package manager**: pnpm OBLIGATORIO (NUNCA npm ni yarn)
- **Node.js minimo**: 20.9+ (requisito Next.js 16+), TypeScript minimo: 5.1+
- **Linter**: Biome 2.4 — NO usar codemod `next-lint-to-eslint-cli` (ver Notas CryptoDuels)

## Instrucciones

### 1. Detectar version actual

Leer `apps/web/package.json` para identificar la version actual de Next.js y dependencias relacionadas (React, React DOM, @types/react, @sentry/nextjs, serwist, etc.).

### 2. Consultar guia de migracion

Usar WebFetch para obtener la documentacion oficial de upgrade:
- Codemods: https://nextjs.org/docs/app/guides/upgrading/codemods
- Guias por version (ajustar segun corresponda):
  - https://nextjs.org/docs/app/guides/upgrading/version-16
  - https://nextjs.org/docs/app/guides/upgrading/version-15

### 3. Determinar ruta de actualizacion

Identificar que pasos de migracion aplican segun la version actual. Para saltos de version mayor, actualizar incrementalmente (ej: 15 -> 16 -> futuras).

### 4. Ejecutar codemods primero

Next.js proporciona codemods para automatizar breaking changes. Desde Next.js **16.1.0+** existe el comando integrado:

```bash
# Comando integrado (Next.js 16.1.0+) — preferido
cd apps/web && pnpm next upgrade [revision]
```

```bash
# Alternativa con @next/codemod (tambien valida — version @canary preferida segun docs)
pnpm dlx @next/codemod@canary upgrade latest
```

Revisiones disponibles: `patch`, `minor`, `major`, dist tag (`latest`, `canary`, `rc`), o version especifica (ej: `17`). Default: `minor` para versiones stable.

Flags utiles:
- `--dry` — dry-run, no edita codigo
- `--print` — muestra diff
- `--verbose` — output detallado durante upgrade

> **Smart upgrade**: si la version target es igual o menor a la actual, el comando termina sin cambios. Durante el upgrade puede pedir elegir que codemods aplicar y si correr codemods de React 19.

Codemods disponibles para v16 (seccion 16.0):
- `remove-experimental-ppr` — Elimina Route Segment Config `experimental_ppr` (PPR ahora bajo `cacheComponents`)
- `remove-unstable-prefix` — Elimina prefijo `unstable_` de `cacheTag`, `cacheLife`, `after`
- `middleware-to-proxy` — Migra `middleware.ts` a `proxy.ts` (YA APLICADO en CryptoDuels)
- `next-lint-to-eslint-cli` — **NO USAR en CryptoDuels** (usamos Biome 2.4, no ESLint)

Codemods de v15 que pueden quedar pendientes:
- `next-async-request-api` — Migra `cookies()`, `headers()`, `draftMode()` y `params`/`searchParams` a async
- `app-dir-runtime-config-experimental-edge` — Convierte `runtime: 'experimental-edge'` a `runtime: 'edge'`

```bash
# Ejecutar codemod especifico
pnpm dlx @next/codemod@latest <transform> apps/web/
```

### 4b. Generar tipos para async params (opcional)

Tras migrar a async APIs, ejecutar:

```bash
cd apps/web && pnpm exec next typegen
```

Genera type helpers globales (`PageProps`, `LayoutProps`, `RouteContext`) con `params` y `searchParams` ya tipados como `Promise<...>`.

```tsx
// Ejemplo con PageProps generado por typegen
export default async function Page(props: PageProps<'/blog/[slug]'>) {
  const { slug } = await props.params
  const query = await props.searchParams
  return <h1>Blog Post: {slug}</h1>
}
```

### 5. Actualizar dependencias (monorepo-aware)

Usar `--filter` de pnpm para actualizar solo `apps/web`:

```bash
# Next.js + React + React DOM
pnpm --filter web add next@latest react@latest react-dom@latest

# TypeScript types
pnpm --filter web add -D @types/react@latest @types/react-dom@latest

# Verificar compatibilidad de dependencias criticas
pnpm --filter web add @sentry/nextjs@latest
pnpm --filter web add serwist@latest @serwist/next@latest
```

**IMPORTANTE**: Despues de actualizar, ejecutar desde la raiz:
```bash
pnpm install
```

### 6. Revisar breaking changes

Verificar cambios manuales necesarios segun la guia de upgrade:

#### proxy.ts (NO middleware.ts)
- CryptoDuels YA usa `proxy.ts` con funcion `proxy()` exportada
- `proxy.ts` corre en **Node.js runtime** (NO Edge). Si se necesita Edge, mantener `middleware.ts`
- Si la guia menciona cambios en middleware, aplicarlos en `apps/web/proxy.ts`
- Verificar que `skipProxyUrlNormalize` (antes `skipMiddlewareUrlNormalize`) este correcto en `next.config.ts`
- Codemod `middleware-to-proxy` tambien renombra: `experimental.middlewarePrefetch` → `experimental.proxyPrefetch`, `experimental.middlewareClientMaxBodySize` → `experimental.proxyClientMaxBodySize`

#### Turbopack
- Desde v16, Turbopack es el bundler por defecto (2-5x build mas rapido, hasta 10x Fast Refresh)
- Config DEBE estar en `turbopack` top-level. **`experimental.turbopack` sin efecto desde v16** — mover si todavia existe
- Si el proyecto tiene config custom de Webpack, `next build` falla por defecto; optar por `--webpack` flag o migrar a Turbopack
- Sass: Turbopack NO soporta el prefijo `~` legacy. Cambiar `@import '~bootstrap/...'` a `@import 'bootstrap/...'`
- Node.js native modules en client bundles: usar `turbopack.resolveAlias` en lugar de `resolve.fallback` de Webpack:

```ts
// next.config.ts
turbopack: {
  resolveAlias: { fs: { browser: './empty.ts' } }
}
```

- **Turbopack FS cache (beta)**: habilitar para builds mas rapidos entre reinicios:

```ts
// next.config.ts
experimental: { turbopackFileSystemCacheForDev: true }
```

- `next dev` ahora escribe a `.next/dev` (separado de `.next/`). Tracing: `pnpm next internal trace .next/dev/trace-turbopack`
- Opt-out de Turbopack: `next dev --webpack` / `next build --webpack`

#### React Compiler (estable en v16)
- `reactCompiler: true` promovido de `experimental` a top-level en `next.config.ts` — NO habilitado por defecto
- El compiler reemplaza `useMemo`/`useCallback` — NO agregar manualmente
- Expect higher compile times cuando esta activo (usa Babel internamente)

#### Async Request APIs (v16 — sync FULL REMOVED)
- `cookies()`, `headers()`, `draftMode()` de `next/headers` SOLO async (await o `React.use()`)
- `params` y `searchParams` en `page.js`, `layout.js`, `route.js`, `default.js`, `opengraph-image`, `twitter-image`, `icon`, `apple-icon` son `Promise<...>`
- **NUEVO v16**: `id` en image-generating functions (`opengraph-image`, `twitter-image`, `icon`, `apple-icon`) es ahora `Promise<string>` — debe awaitearse
- **NUEVO v16**: `id` en sitemap generating function (retornado por `generateSitemaps`) es ahora `Promise<string|number>` — debe awaitearse:

```js
// ANTES (v15)
export default async function sitemap({ id }) {
  const start = id * 50000 // id era number
}

// AHORA (v16)
export default async function sitemap({ id }) {
  const resolvedId = await id // id es Promise<string>
  const start = Number(resolvedId) * 50000
}
```

- Cuando uses Cache Components: **leer `cookies()`, `headers()`, `searchParams` FUERA del scope cacheado** y pasar los valores como props
- Codemod: `next-async-request-api`. Generar tipos con `pnpm exec next typegen`
- Saltarse esto causa **runtime crashes after deploy**

#### APIs estabilizadas (v16+)
- `unstable_cacheTag` -> `cacheTag` (import desde `next/cache`)
- `unstable_cacheLife` -> `cacheLife` (import desde `next/cache`)
- `unstable_after` -> `after`
- Ejecutar codemod `remove-unstable-prefix` si aplica

#### Nuevas APIs de cache (v16)

**`updateTag`** (Server Actions only) — read-your-writes: expira e inmediatamente refresca datos en el mismo request. Usar cuando el usuario debe ver sus cambios al instante (formularios, settings):

```ts
'use server'
import { updateTag } from 'next/cache'
export async function updateUserProfile(userId: string, profile: Profile) {
  await db.users.update(userId, profile)
  updateTag(`user-${userId}`) // expire + immediate refresh
}
```

**`refresh`** (Server Actions) — refresca el client router:

```ts
'use server'
import { refresh } from 'next/cache'
export async function markRead(id: string) {
  await db.notifications.markAsRead(id)
  refresh()
}
```

#### `revalidateTag` requiere segundo argumento (BREAKING en v16)
- Antes: `revalidateTag('posts')`
- Ahora: `revalidateTag('posts', 'max')` — segundo arg es perfil de `cacheLife` (`max`, `hours`, `days`, etc.)
- La forma de un solo argumento produce TypeScript error
- Buscar TODOS los usos de `revalidateTag` en `apps/web/` y `packages/shared/`
- `revalidateTag` = stale-while-revalidate (lectura eventual); usar `updateTag` cuando se necesita inmediatez

#### Cache Components (`cacheComponents` config)
- `experimental.dynamicIO` y `experimental.useCache` **DEPRECADOS en v16** -> usar top-level `cacheComponents: true`
- `experimental.ppr` ELIMINADO — PPR vive bajo `cacheComponents`
- Si activas `cacheComponents`, migra `export const revalidate = 60` a `"use cache"` + `cacheLife()` (route segment revalidate deprecado bajo nuevo modelo)
- Sin `cacheComponents`, `revalidate` sigue funcionando

#### Parallel Routes — `default.js` requerido (BREAKING)
- Todos los parallel route slots requieren ahora **`default.js` explicito**. Los builds fallan sin el
- Para mantener comportamiento anterior, crear `default.tsx` que llame `notFound()` o retorne `null`:

```tsx
// app/@modal/default.tsx
import { notFound } from 'next/navigation'
export default function Default() { notFound() }
```

#### Scroll Behavior (cambio de comportamiento)
- Antes: Next.js sobrescribia `scroll-behavior: smooth` durante navegacion SPA (scroll siempre instant)
- Ahora v16: ya NO lo sobrescribe. Para mantener comportamiento anterior, agregar atributo al `<html>`:

```tsx
// app/layout.tsx
export default function RootLayout({ children }) {
  return <html lang="es" data-scroll-behavior="smooth"><body>{children}</body></html>
}
```

#### Runtime Config removido (v16)
- `serverRuntimeConfig` y `publicRuntimeConfig` en `next.config.js` han sido **eliminados**
- Migrar a variables de entorno (`process.env.MY_VAR` en Server Components, `NEXT_PUBLIC_` para cliente)
- Verificar si CryptoDuels usa `getConfig()` de `next/config` — si existe, migrar antes de upgrade

#### Image config — cambios en v16
- `images.domains` **DEPRECADO** → usar `images.remotePatterns`
- `images.minimumCacheTTL`: 60s -> **14400s (4h)** por defecto
- `images.qualities`: antes "todas" -> ahora **`[75]`** unicamente. Si CryptoDuels sirve avatars/badges/NFTs con otras calidades, declarar lista explicita
- `images.imageSizes`: `16` ha sido **eliminado** del array por defecto. Si se necesitan imagenes de 16px width, declarar explicitamente
- `images.localPatterns.search`: **requerido** si usas imagenes locales con query strings (seguridad anti-enumeracion)
- `images.dangerouslyAllowLocalIP`: nueva flag — local IPs bloqueadas por defecto
- `images.maximumRedirects`: default cambiado de ilimitado a **3 redirects**. Ajustar si el CDN de assets usa mas redirects
- `next/legacy/image` **DEPRECADO** — migrar a `next/image`

#### React 19.2 (nuevo en Next.js 16)
- **View Transitions**: animar elementos en transiciones de navigation
- **`useEffectEvent`**: extraer logica no-reactiva de Effects en funciones reutilizables
- **Activity**: renderizar "background activity" ocultando UI con `display: none` mientras se mantiene state
- Verificar que `babel-plugin-react-compiler` este en su ultima version

#### Removidos en v16
- `next lint` (interno) — usar Biome directo. **CryptoDuels usa Biome, NO aplica**
- AMP completo
- `serverRuntimeConfig` / `publicRuntimeConfig` (ver seccion arriba)
- `experimental.ppr` flag (ver Cache Components)
- `experimental.dynamicIO` / `experimental.useCache` (ver Cache Components)
- `devIndicators.appIsrStatus`, `devIndicators.buildActivity`, `devIndicators.buildActivityPosition`
- Node.js < 20.9 / TypeScript < 5.1
- `eslint` option en `next.config.js`
- `unstable_rootParams` — eliminado completamente (era experimental; no hay reemplazo directo)

#### Nuevas capacidades en 16.2

**Adapter API (estable)** — API publica para que plataformas construyan adaptadores de despliegue propios. Vercel, Netlify, etc. usan el mismo API publica. Si CryptoDuels se despliega en Railway u otro PaaS, revisar si hay adaptador disponible:

```bash
# Referencia: https://nextjs.org/docs/app/api-reference/adapters
```

**Subresource Integrity (SRI) — experimental** — alternativa a nonces para CSP. Genera hashes de scripts en build time, permite paginas estaticas con CSP estricto. Util para CryptoDuels por el manejo de fondos:

```ts
// next.config.ts
experimental: {
  sri: { algorithm: 'sha256' } // o 'sha384' o 'sha512'
}
```

> Si SRI esta activo, agregar la directiva `integrity` al CSP en `proxy.ts`: `script-src 'self'` (sin `'unsafe-inline'`). Incompatible con React DevTools extension en dev — desactivar en `NODE_ENV=development` si es necesario.

**Turbopack 16.2 — mejoras adicionales:**
- `postcss.config.ts` soportado (antes solo `.js`/`.cjs`)
- Tree shaking de dynamic imports — exports no usados de `dynamic import()` se eliminan
- Inline loader config via import attributes
- LightningCSS experimental (`experimental.lightningcss: true`)
- Log filtering: suprimir warnings ruidosos con `turbopack.ignoreIssue`
- Startup ~87% mas rapido vs 16.1 en el mismo proyecto; RSC payload deserialization ~350% mas rapido

**AI DevTools (experimental 16.2):**
- `create-next-app` genera `AGENTS.md` de base — relevante si se usan agentes de coding en el monorepo
- Browser Log Forwarding: errores del browser se reenvian al terminal automaticamente (util para debugging de agent-driven sessions)
- Dev Server Lock File: error accionable cuando un segundo `next dev` intenta arrancar

#### Radar 16.3 canary (no usar en produccion aun)

Flags en v16.3.0-canary.26+ que se activaran por defecto en 16.3 stable:
- `experimental.varyParams` — por defecto activado
- `experimental.optimisticRouting` — por defecto activado
- `experimental.cachedNavigations` — por defecto activado junto con `cacheComponents`

No configurar estos flags manualmente hoy — se activaran solos al upgradar a 16.3 cuando sea stable.

### 7. Verificar configuracion next.config.ts

Revisar `apps/web/next.config.ts` para:
- Opciones deprecadas o renombradas
- Turbopack config en ubicacion correcta (top-level, NO `experimental.turbopack`)
- `skipProxyUrlNormalize` si se usaba `skipMiddlewareUrlNormalize`
- Compatibilidad con React Compiler config (`reactCompiler: true` en top-level)
- `images.domains` migrado a `images.remotePatterns`
- `images.qualities`, `images.imageSizes`, `images.maximumRedirects` declarados si se usan valores no-default
- `serverRuntimeConfig`/`publicRuntimeConfig` eliminados si existian
- `experimental.dynamicIO`/`experimental.useCache` migrados a `cacheComponents`
- `cacheComponents: true` solo si se esta activando PPR/Cache Components explicitamente
- `experimental.sri` — si se activa SRI, coordinar con CSP en `proxy.ts`
- `turbopack.ignoreIssue` — si hay warnings de build ruidosos, filtrar aqui (no silenciar globalmente)
- `unstable_rootParams` — si se usaba, eliminar (no tiene reemplazo en 16)

### 8. Verificar Turborepo pipeline

Desde la raiz del monorepo:

```bash
# Build completo para detectar errores
pnpm turbo run build --filter=web

# Si hay shared packages afectados
pnpm turbo run build

# Limpiar cache de Turbo si hay problemas
pnpm turbo run build --force --filter=web
```

### 9. Testing post-upgrade

```bash
# Build de produccion
cd apps/web && pnpm run build

# Dev server
cd apps/web && pnpm run dev

# Lint (Biome, no ESLint)
cd apps/web && pnpm run lint
```

Verificar manualmente:
- Flujo completo: connect wallet -> deposit -> duel -> withdraw
- PWA: service worker registra correctamente
- Sentry: errores se capturan
- proxy.ts: headers CSP, redirects funcionan
- Tailwind v4: estilos no rotos (tokens custom en `globals.css`)
- Server Fast Refresh (16.2+): HMR de Server Components funciona sin loops
- Parallel routes: slots con `default.js` presentes si aplica
- Sitemaps: `id` awaiteado si CryptoDuels usa `generateSitemaps`
- Server Actions: `revalidateTag` tiene segundo argumento
- SRI: si `experimental.sri` activo, verificar que `proxy.ts` CSP usa `integrity` y no `nonces`
- AI DevTools: revisar si `AGENTS.md` generado por `create-next-app` aplica al monorepo

### 10. Verificar dependencias del ecosystem

Despues de actualizar Next.js, verificar compatibilidad de:
- `@sentry/nextjs` — Puede necesitar version especifica para Next.js nuevo
- `serwist` / `@serwist/next` — PWA service worker
- `@sky-mavis/tanto-widget` — Wallet connection (Ronin)
- `wagmi` / `viem` — Web3 (verificar peer deps)
- `babel-plugin-react-compiler` — React Compiler (mantener actualizado)
- `@vercel/analytics` / `@vercel/speed-insights` — Analytics

## Notas CryptoDuels

- **NUNCA usar npm o yarn** — siempre `pnpm add`, `pnpm dlx`, `pnpm --filter`
- **proxy.ts ya existe** — no crear middleware.ts, no ejecutar codemod `middleware-to-proxy`
- **Tailwind v4.2.4 pinned** — no actualizar Tailwind sin validar tokens custom y `@theme` inline
- **React Compiler activo (1.0 estable)** — no agregar `useMemo`/`useCallback` manuales post-upgrade. Mover `reactCompiler` de `experimental` a top-level si todavia esta anidado
- **Monorepo** — cambios en `packages/shared/` pueden afectar `apps/worker/` tambien
- **Biome 2.4** — CryptoDuels usa Biome, NO ESLint. **NO ejecutar codemod `next-lint-to-eslint-cli`**. Si el codemod intenta crear `eslint.config.mjs` o agregar `"lint": "eslint ."`, revertir
- **`revalidateTag` segundo arg** — buscar TODOS los usos en `apps/web/` y `packages/shared/`. `revalidateTag('foo')` sin segundo arg genera TypeScript error en v16. Usar perfil valido (`'max'`, `'hours'`, `'days'`). Usar `updateTag` para cambios inmediatos
- **Image config** — tras upgrade: `minimumCacheTTL` sube a 4h, `qualities` queda en `[75]`, `imageSizes` pierde el 16. Declarar listas explicitas si se sirven avatars/badges/NFT thumbnails con otras calidades o dimensiones
- **Async params/searchParams** — todas las `page.tsx` y `route.ts` con dynamic segments deben usar `await params`. Generar tipos con `pnpm exec next typegen` antes de tocar a mano
- **Async `id` en opengraph/sitemap** — verificar `opengraph-image.tsx`, `twitter-image.tsx`, `icon.tsx`, `apple-icon.tsx`, y cualquier `sitemap.ts` que use `generateSitemaps`. El `id` ahora es `Promise`
- **Parallel routes** — si CryptoDuels usa `@slot` dirs, verificar que cada slot tenga `default.tsx`
- **`experimental.turbopack` sin efecto en 16** — si existe en `next.config.ts`, moverlo a top-level `turbopack`
- **Server Fast Refresh (16.2)** — si tienes HMR custom en Server Components, probar primero. Deshabilitar con `turbopack.hotUpdate.serverComponents: false` si hay conflictos
- **`serverRuntimeConfig`/`publicRuntimeConfig`** — si existian, migrar a env vars ANTES del upgrade
- **`unstable_rootParams` eliminado** — si existia en el codebase, quitar. No tiene reemplazo directo en v16
- **SRI (experimental.sri)** — habilitar con `algorithm: 'sha256'` en `next.config.ts`. Al activarlo, el CSP en `proxy.ts` debe dejar de usar nonces y usar hashes. Probar en dev primero (puede interferir con React DevTools browser extension)
- **Version minima de seguridad: 16.2.6** — 13 CVEs parcheados (mayo 2026). Ver `references/security-16.2.6.md` para detalle

## Seguridad — patch obligatorio 16.2.6

Mayo 2026: **13 advisories** en release coordinado. Versiones anteriores de 16.x no reciben backport.
Ver detalle completo en [`references/security-16.2.6.md`](./references/security-16.2.6.md).

**Accion**: `pnpm --filter web add next@16.2.6` y verificar que `react-server-dom-*` sea 19.2.6.

## Comando de upgrade rapido (CryptoDuels)

```bash
# 1. Branch dedicada
git checkout -b chore/upgrade-next-X.Y

# 2. Upgrade integrado (16.1+) — o usar @next/codemod@canary upgrade latest
cd apps/web && pnpm next upgrade minor

# 3. Generar tipos async params
pnpm exec next typegen

# 4. Lock + install desde raiz
cd ../.. && pnpm install

# 5. Build con cache limpia para detectar issues reales
pnpm turbo run build --filter=web --force
```
