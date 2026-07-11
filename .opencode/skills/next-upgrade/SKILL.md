---
name: next-upgrade
description: Actualizar Next.js siguiendo guias oficiales de migracion y codemods — adaptado al monorepo CryptoDuels
argument-hint: "[version-destino]"
scope: root
auto_invoke:
  - "Use when relevant: Actualizar Next.js siguiendo guias oficiales de migracion y codemods — adaptado al monorepo CryptoDuels"
---

# Actualizar Next.js (CryptoDuels)

> Verificado: 2026-07-11 — Next.js 16.2.9 (proyecto), 16.2.10 estable (sin breaking changes), 16.3.0-canary.53 activo

Actualiza Next.js en el monorepo CryptoDuels (`apps/web/`) siguiendo las guias oficiales de migracion.

## Contexto del proyecto

- **Next.js actual**: 16.2.9 (App Router) — **version minima obligatoria**: 16.2.6 parchea 12 CVEs (mayo 2026). 16.2.10 stable sin breaking changes.
- **React**: 19.2 con React Compiler **1.0 estable** (`babel-plugin-react-compiler`)
- **Tailwind CSS**: v4.2.4 (pinned, NO `^` — validar breaking changes antes de actualizar)
- **Monorepo**: Turborepo + pnpm 9.15 (`apps/web/`, `apps/worker/`, `packages/shared/`)
- **Proxy**: Usamos `apps/web/proxy.ts` (NO `middleware.ts`) — ya migrado por CVE-2025-29927
- **Bundler**: Turbopack (default desde v16, config top-level en `next.config.ts`)
- **PWA**: Serwist 9.5 (verificar compatibilidad con nueva version)
- **Error tracking**: Sentry (`@sentry/nextjs` 10.48+ — verificar compatibilidad)
- **Package manager**: pnpm OBLIGATORIO (NUNCA npm ni yarn)
- **Node.js minimo**: 20.9+ (requisito Next.js 16+)
- **Linter**: Biome 2.4 — NO usar codemod `next-lint-to-eslint-cli` (ver Notas CryptoDuels)

## Versiones actuales

| Componente | Version actual | Ultima estable | Canary |
|---|---|---|---|
| Next.js | 16.2.9 | 16.2.10 | 16.3.0-canary.53 |
| React | 19.2.7 | 19.2.7 | — |
| @sentry/nextjs | ^10.57.0 | ^10.57.0 | — |
| serwist | ^9.5.11 | ^9.5.11 | — |
| tailwindcss | 4.2.4 | 4.2.4 | — |

## Instrucciones

### 1. Detectar version actual

Leer `apps/web/package.json` para identificar la version actual de Next.js y dependencias relacionadas (React, React DOM, @types/react, @sentry/nextjs, serwist, etc.).

### 2. Consultar guia de migracion

Usar Context7 o WebFetch para obtener la documentacion oficial de upgrade:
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
# Fallback / version pre-16.1 — usar @next/codemod CLI
pnpm dlx @next/codemod@latest upgrade [revision]
```

Revisiones disponibles: `patch`, `minor`, `major`, dist tag (`latest`, `canary`, `rc`), o version especifica (ej: `17`). Default: `minor` para versiones stable.

Flags utiles:
- `--dry` — dry-run, no edita codigo
- `--print` — muestra diff
- `--verbose` — output detallado durante upgrade

> **Smart upgrade**: si la version target es igual o menor a la actual, el comando termina sin cambios. Durante el upgrade puede pedir elegir que codemods aplicar y si correr codemods de React 19.

Codemods relevantes para v16+:
- `middleware-to-proxy` — Migra middleware.ts a proxy.ts (YA APLICADO en CryptoDuels)
- `next-async-request-api` — Migra `cookies()`, `headers()`, `draftMode()` y `params`/`searchParams` a async (await o `React.use()`)
- `remove-unstable-prefix` — Elimina prefijo `unstable_` de APIs estabilizadas (cacheTag, cacheLife, after)
- `remove-experimental_ppr` — Elimina Route Segment Config `experimental_ppr`
- `next-experimental-turbo-to-turbopack` — Mueve config de `experimental.turbo` a `turbopack` top-level
- `experimental-edge-to-edge` — Convierte `runtime: 'experimental-edge'` a `runtime: 'edge'`
- `built-in-next-font` — Migra `@next/font` a `next/font` (probablemente N/A en CryptoDuels)
- `next-lint-to-eslint-cli` — **NO USAR en CryptoDuels** (usamos Biome 2.4, no ESLint)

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
- `proxy.ts` corre en **Node.js runtime** (NO Edge). `middleware.ts` deprecado pero sigue funcionando en Edge
- Si la guia menciona cambios en middleware, aplicarlos en `apps/web/proxy.ts`
- Verificar que `skipProxyUrlNormalize` (antes `skipMiddlewareUrlNormalize`) este correcto en `next.config.ts`

#### Turbopack
- Desde v16, Turbopack es el bundler por defecto
- Config DEBE estar en `turbopack` top-level. **`experimental.turbopack` no tiene efecto desde v16.2**
- **16.2**: Server Fast Refresh por defecto (67-100% mas rapido). 400% mas rapido dev startup
- **16.3 canary**: experimental React compiler support in Turbopack
- Si necesitas seguir con Webpack: `next dev --webpack` y `next build --webpack` (opt-out)

#### React Compiler (estable en v16)
- React Compiler **1.0 estable** — `reactCompiler: true` es top-level en `next.config.ts`
- **16.3 canary**: `experimental.useExperimentalReact` para optar al canal experimental de React
- El compiler reemplaza `useMemo`/`useCallback` — NO agregar manualmente

#### Async Request APIs (v16 — sync FULL REMOVED)
- `cookies()`, `headers()`, `draftMode()` de `next/headers` SOLO async
- `params` y `searchParams` son `Promise<...>` en page, layout, route, default, opengraph, twitter-image, icon, apple-icon
- Con Cache Components: **leer `cookies()`, `headers()`, `searchParams` FUERA del scope cacheado**
- Codemod: `next-async-request-api`. Generar tipos con `pnpm exec next typegen`

#### APIs estabilizadas (v16+)
- `unstable_cacheTag` -> `cacheTag`
- `unstable_cacheLife` -> `cacheLife`
- `unstable_after` -> `after`
- Ejecutar codemod `remove-unstable-prefix` si aplica

#### Cache Components
- `experimental.dynamicIO` y `experimental.useCache` **DEPRECADOS en v16** -> `cacheComponents: true`
- `experimental.ppr` ELIMINADO — PPR vive bajo Cache Components
- Migra `export const revalidate = 60` a `"use cache"` + `cacheLife()`
- Sin `cacheComponents`, `revalidate` sigue funcionando

#### `revalidateTag` requiere segundo argumento (BREAKING en v16)
- Antes: `revalidateTag('user-123')`
- Ahora: `revalidateTag('user-123', 'default')` — segundo arg es perfil de `cacheLife`
- Buscar TODOS los usos de `revalidateTag` y agregar el perfil

#### Image config — cambios en v16
- `images.domains` **DEPRECADO** -> usar `images.remotePatterns`
- `images.minimumCacheTTL`: 60s -> **14400s (4h)**
- `images.qualities`: antes "todos" -> ahora **`[75]`** unicamente
- `images.localPatterns.search`: nueva config v16 — requerida si usas imagenes locales con query strings
- `images.dangerouslyAllowLocalIP`: nueva flag — local IPs bloqueadas por seguridad
- `images.maximumRedirects`: maximo 3 redirects (antes ilimitado)

#### Removed en v16
- `next lint` (interno) — usar Biome CLI directo. **CryptoDuels usa Biome, NO aplica**
- AMP completo
- Legacy runtime configs (`serverRuntimeConfig`, `publicRuntimeConfig`)
- `experimental.ppr` flag
- `experimental.dynamicIO` / `experimental.useCache`
- `unstable_rootParams()`
- `next/legacy/image` component (deprecated)
- Node.js < 20.9

### 7. Verificar configuracion next.config.ts

Revisar `apps/web/next.config.ts` para:
- Opciones deprecadas o renombradas
- Turbopack config en ubicacion correcta (top-level, NO `experimental.turbopack`)
- `skipProxyUrlNormalize` si se usaba `skipMiddlewareUrlNormalize`
- Compatibilidad con React Compiler config
- `images.domains` migrado a `images.remotePatterns`

> **NOTA CRITICA**: Si `next.config.ts` tiene un bloque `webpack:` (como el actual de CryptoDuels para WalletConnect transitive deps), esto es **deprecated** en v16. Funciona via escape hatch `next dev --webpack`, pero la migracion larga plazo es eliminarlo. No romperia el build, pero genera warnings.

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

### 10. Verificar dependencias del ecosystem

Despues de actualizar Next.js, verificar compatibilidad de:
- `@sentry/nextjs` — Puede necesitar version especifica para Next.js nuevo
- `serwist` / `@serwist/next` — PWA service worker
- `@sky-mavis/tanto-widget` — Wallet connection (Ronin)
- `wagmi` / `viem` — Web3 (verificar peer deps)
- `babel-plugin-react-compiler` — React Compiler
- `@vercel/analytics` / `@vercel/speed-insights` — Analytics

## Notas CryptoDuels

- **NUNCA usar npm o yarn** — siempre `pnpm add`, `pnpm dlx`, `pnpm --filter`
- **proxy.ts ya existe** — no crear middleware.ts, no ejecutar codemod `middleware-to-proxy`
- **Tailwind v4.2.4 pinned** — no actualizar Tailwind sin validar tokens custom y `@theme` inline
- **React Compiler activo (1.0 estable)** — no agregar `useMemo`/`useCallback` manuales post-upgrade
- **Monorepo** — cambios en `packages/shared/` pueden afectar `apps/worker/` tambien
- **Biome 2.4** — CryptoDuels usa Biome, NO ESLint. **NO ejecutar codemod `next-lint-to-eslint-cli`**. Si el codemod intenta crear `eslint.config.mjs` o agregar `"lint": "eslint ."`, revertir
- **`revalidateTag` segundo arg** — buscar TODOS los usos en `apps/web/` y `packages/shared/`
- **Image config** — verificar `next.config.ts` tras upgrade: defaults nuevos (`minimumCacheTTL` 4h, `qualities: [75]`)
- **Async params/searchParams** — todas las `page.tsx` y `route.ts` con dynamic segments deben usar `await params`. Generar tipos con `pnpm exec next typegen`
- **`experimental.turbopack` no tiene efecto en 16.2** — si existe en `next.config.ts`, moverlo a top-level `turbopack`
- **Server Fast Refresh (16.2)** — si tienes HMR custom en Server Components, probar primero
- **Version minima de seguridad: 16.2.6** — 12 CVEs parcheados (mayo 2026), incluyendo SSRF critico (CVE-2026-44578) y middleware bypass. NO usar versiones anteriores de 16.x
- **webpack key en next.config.ts** — el bloque actual de CryptoDuels para WalletConnect es deprecated en v16. Funciona via `next dev --webpack` pero la migracion larga plazo es eliminarlo

## Seguridad — patch obligatorio 16.2.6

Mayo 2026: 12 vulnerabilidades parcheadas. Versiones anteriores de 16.x NO reciben backport.

| CVE | Severidad | Descripcion |
|-----|-----------|-------------|
| CVE-2026-44578 | Critical | SSRF via WebSocket upgrade (solo self-hosted) |
| CVE-2026-44574 | High | Dynamic route param injection / middleware bypass |
| CVE-2026-44575 | High | App Router segment-prefetch middleware bypass |
| CVE-2026-44573 | High | Pages Router i18n default-locale path bypass |
| CVE-2026-44581 | Moderate | XSS en apps con CSP nonces |
| CVE-2026-23870 | High | DoS en React Server Components |

**Accion**: `pnpm --filter web add next@16.2.6` y verificar que `react-server-dom-*` sea 19.2.6.

## Novedades 16.3 canary (junio 2026)

16.3 canary introduce mejoras significativas (pre-stable, NO usar en produccion):

- **Experimental React compiler en Turbopack** — el compiler corre dentro de Turbopack (antes solo con SWC/Babel)
- **Partial Prefetching** — `prefetch="allow-runtime"` reemplaza `prefetch="force-runtime"` (renamed)
- **`useExperimentalReact`** — flag para optar al canal experimental de React
- **AGENTS.md scaffolding** — `create-next-app` genera AGENTS.md para AI agents
- **Browser errors to terminal** — configurable via `logging.browserToTerminal`
- **Turbopack arena allocation** — JSValues en arena, RawVc a 8 bytes, CellId a 4 bytes (menos memory)
- **Subresource Integrity** — SRI para archivos JS
- **`prefetchInlining` config** — control granular del prefetch

## Comando de upgrade rapido (CryptoDuels)

```bash
# 1. Branch dedicada
git checkout -b chore/upgrade-next-X.Y

# 2. Upgrade integrado (16.1+)
cd apps/web && pnpm next upgrade minor

# 3. Generar tipos async params
pnpm exec next typegen

# 4. Lock + install desde raiz
cd ../.. && pnpm install

# 5. Build con cache limpia para detectar issues reales
pnpm turbo run build --filter=web --force
```
