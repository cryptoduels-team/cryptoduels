---
name: next-upgrade
description: Actualizar Next.js siguiendo guias oficiales de migracion y codemods — adaptado al monorepo CryptoDuels
argument-hint: "[version-destino]"
scope: root
auto_invoke:
  - "Use when relevant: Actualizar Next.js siguiendo guias oficiales de migracion y codemods — adaptado al monorepo CryptoDuels"
---

verified: 2026-11-17  # Fija la fecha de verificacion del estado actual del skill.

# Actualizar Next.js (CryptoDuels)

> Actualizado 2026-11-17: proyecto en `next@16.4.5` (ya cumple la minima de seguridad); latest stable **16.4.6** (2026-11-09, LTS active). Ruta pendiente: 16.4.5 → 16.4.6, patch puro sin breaking changes (backport de Tailwind pin en create-next-app, compresion automatica de route handlers y fixes de GC de Turbopack en dev). [v16.4.6](https://github.com/vercel/next.js/releases/tag/v16.4.6)

> Verificado: 2026-11-17 — proyecto pinna a 16.4.5; latest stable 16.4.6 (LTS active). Canary activo: `16.5.0-canary.54` (17 Nov 2026, NO estable). [v16.5.0-canary.54](https://github.com/vercel/next.js/releases/tag/v16.5.0-canary.54)

Actualiza Next.js en el monorepo CryptoDuels (`apps/web/`) siguiendo las guias oficiales de migracion.

## Contexto del proyecto

- **Next.js actual**: 16.4.5 (App Router) — 16.4.6 es la ultima stable (LTS active, 2026-11-09). La minima de seguridad (16.4.5, 7 CVEs moderate) ya esta satisfecha; el unico salto pendiente es 16.4.5 → 16.4.6.
- **React**: 19.3.1 con React Compiler **1.0 estable** (`babel-plugin-react-compiler` ^1.0.0)
- **Tailwind CSS**: v4.2.4 (pinned, NO `^` — validar breaking changes antes de actualizar). 16.4.6 pinnea Tailwind 4.3.3 **solo** en `create-next-app` y tests: no afecta a CryptoDuels.
- **Monorepo**: Turborepo + pnpm 12.5.1, Node 24 (`apps/web/`, `apps/worker/`, `packages/shared/`)
- **Proxy**: Usamos `apps/web/proxy.ts` (NO `middleware.ts`) — ya migrado por CVE-2025-29927
- **Bundler**: Turbopack (default desde v16, config top-level en `next.config.mjs`)
- **PWA**: Serwist 9.5 (verificar compatibilidad con nueva version)
- **Error tracking** (opcional): se documenta cómo integrar un SDK de error tracking si se adopta; verificar compatibilidad con la version de Next.js
- **Package manager**: pnpm OBLIGATORIO (NUNCA npm ni yarn)
- **Node.js minimo**: 20.9+ (requisito Next.js 16+)
- **Linter**: Biome 2.6.6 en la raiz (`lint: biome check`); `apps/web` mantiene `lint: eslint .` — NO usar codemod `next-lint-to-eslint-cli` (ver Notas CryptoDuels)

## Versiones actuales

| Componente | Version actual | Ultima estable | Canary |
|---|---|---|---|
| Next.js | 16.4.5 | 16.4.6 (LTS active) | 16.5.0-canary.54 |
| React | 19.3.1 | 19.3.1 | — |
| tailwindcss | 4.2.4 (pinned) | 4.2.4 | — |
| @biomejs/biome | 2.6.6 | 2.6.6 | — |

## Instrucciones

### 1. Detectar version actual

Leer `apps/web/package.json` para identificar la version actual de Next.js y dependencias relacionadas (React, React DOM, @types/react, serwist, etc.).

### 2. Consultar guia de migracion

Obtener la documentacion oficial de upgrade con `fetch_content` sobre las URLs del vendor (nunca de memoria):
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

Flags documentados del **CLI integrado** (`next upgrade`):
- `--revision <rev>` — version o tag destino
- `--verbose` — output detallado durante upgrade
- `--agent [security|latest|experimental-future]` — delega el upgrade a un coding agent (requiere `next@canary`, no combinable con `--revision`)

> `--dry` y `--print` NO son flags de `next upgrade`: son flags **por transform** del fallback `@next/codemod <transform> <path>`. En el fallback, `upgrade` acepta `--verbose`, `--skip-react-upgrade` y `--skip-eslint-upgrade`.
> Fuentes: [CLI next](https://nextjs.org/docs/app/api-reference/cli/next) [codemods](https://nextjs.org/docs/app/guides/upgrading/codemods)

> **Smart upgrade**: si la version target es igual o menor a la actual, el comando termina sin cambios. Durante el upgrade puede pedir elegir que codemods aplicar y si correr codemods de React 19. En CryptoDuels usar `--skip-eslint-upgrade` en el fallback (el lint vive en Biome en la raiz).

Codemods relevantes para v16+:
- `middleware-to-proxy` — Migra middleware.ts a proxy.ts (YA APLICADO en CryptoDuels)
- `next-async-request-api` — Migra `cookies()`, `headers()`, `draftMode()` y `params`/`searchParams` a async (await o `React.use()`)
- `remove-unstable-prefix` — Elimina prefijo `unstable_` de APIs estabilizadas (cacheTag, cacheLife, after)
- `remove-experimental_ppr` — Elimina Route Segment Config `experimental_ppr`
- `next-experimental-turbo-to-turbopack` — Mueve config de `experimental.turbo` a `turbopack` top-level
- `experimental-edge-to-edge` — Convierte `runtime: 'experimental-edge'` a `runtime: 'edge'`
- `built-in-next-font` — Migra `@next/font` a `next/font` (probablemente N/A en CryptoDuels)
- `next-lint-to-eslint-cli` — **NO USAR en CryptoDuels** (lint en Biome 2.6.6, no ESLint a nivel de repo)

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
# Salto pendiente concreto en CryptoDuels: 16.4.5 -> 16.4.6 (patch, sin breaking changes)
pnpm --filter web add next@16.4.6
```

`16.4.6` es la ultima stable: no hace falta mover React (19.3.1 se queda), ni `@types/react`, ni Tailwind. Solo cambia el pin de `next`. [v16.4.6](https://github.com/vercel/next.js/releases/tag/v16.4.6)

```bash
# Next.js + React + React DOM
pnpm --filter web add next@latest react@latest react-dom@latest

# TypeScript types
pnpm --filter web add -D @types/react@latest @types/react-dom@latest

# Verificar compatibilidad de dependencias criticas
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
- Verificar que `skipProxyUrlNormalize` (antes `skipMiddlewareUrlNormalize`) este correcto en `next.config.mjs`

#### Turbopack
- Desde v16, Turbopack es el bundler por defecto. **`--turbopack` flag deprecated** en scripts package.json
- Scripts package.json deben ser `next dev` / `next build` sin flags `--turbopack`/`--turbo`
- Config DEBE estar en `turbopack` top-level. **`experimental.turbopack` no tiene efecto desde v16.2**
- **16.2**: Server Fast Refresh por defecto (67-100% mas rapido). 400% mas rapido dev startup
  .next/dev para dev output, .next/build para build output (separados, concurrentes)
- **16.3**: experimental React compiler support in Turbopack (estable)
- Si necesitas seguir con Webpack: `next build --webpack` (opt-out)
- `next dev` ya no carga `next.config.ts` dos veces (antes lo hacia dev command + server)

#### React Compiler (estable en v16)
- React Compiler **1.0 estable** — `reactCompiler: true` es top-level en `next.config.mjs`
- **16.3 stable**: `experimental.useExperimentalReact` removido (stable React es default ahora)
- El compiler reemplaza `useMemo`/`useCallback` — NO agregar manualmente

#### FormEvent → SubmitEvent (React 19.2.10+)
- `FormEvent` y `FormEventHandler` **deprecated** desde React 19.2.10+
- Reemplazar `React.FormEvent<HTMLInputElement>` por `React.FormEvent<HTMLFormElement>` o `React.SubmitEvent` en handlers `onSubmit`
- Buscar TODOS los usos de `FormEvent` en `apps/web/src/` y migrar:

```tsx
// Before (deprecated)
const handleSubmit = (e: React.FormEvent<HTMLInputElement>) => { ... }

// After
const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => { ... }
// O directamente:
const handleSubmit = (e: React.SyntheticEvent) => { ... }
```

- Codemod: NO hay codemod automatico — migracion manual por archivo
- Referencia: [vercel/next.js#95453](https://github.com/vercel/next.js/pull/95453) (docs: `FormEvent` → `SubmitEvent`, merged 2026-07-03)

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

**Adopcion incremental** (guia oficial migracion a Cache Components):

> **CryptoDuels: `cacheComponents` sigue OFF.** El nonce CSP en `proxy.ts` es incompatible con las shells PPR; no activar el flag como parte de un upgrade de version (ver `next-best-practices/config/cache-components-off`).
1. **Habilitar flag**: `cacheComponents: true` en `next.config.mjs`
2. **Opt-out por ruta**: `instant = false` en `use cache` para rutas que no estan listas, O usar codemod `cache-components-instant-false` para opt-out automatico
3. **Corregir sync IO**: `throwIfSyncIOUsed` corre antes de `instant = false` — el sync IO es un ERROR de build unconditional (NO puede ser deferred). Fijar: mover la llamada a request time via `<Suspense>` + `connection()` o Client Component
4. **Convertir ruta por ruta**: dejar que los errores de desarrollo guien que cambiar — uncached data → `use cache` con `cacheLife`, runtime data → `<Suspense>`
- `generateStaticParams` debe retornar al menos un param (empty array → error de build)
- `unstable_noStore`/`noStore()` — no necesario, nada se cachea sin `use cache`, remover llamadas
- `runtime = 'edge'` — no soportado con Cache Components (requiere Node.js)
- Referencia: PR vercel/next.js#95325 (aurorascharff → icyJoseph, merged to canary 2026-07-10)

#### `revalidateTag` requiere segundo argumento (BREAKING en v16)
- Antes: `revalidateTag('user-123')`
- Ahora: `revalidateTag('user-123', 'default')` — segundo arg es perfil de `cacheLife`
- Buscar TODOS los usos de `revalidateTag` y agregar el perfil

#### `revalidateTag`, `updateTag`, `refresh` (v16 APIs establecidas)
- `updateTag()` — nuevo API solo Server Actions para read-your-writes (expira + refresca en el mismo request)
- `refresh()` — nuevo API para refresh del router client desde Server Action
- `revalidateTag()` sin segundo arg → TypeScript error (deprecated)

#### Image config — cambios en v16
- `images.domains` **DEPRECADO** -> usar `images.remotePatterns`
- `images.minimumCacheTTL`: 60s -> **14400s (4h)**
- `images.qualities`: antes "todos" -> ahora **`[75]`** unicamente
- `images.localPatterns.search`: nueva config v16 — requerida si usas imagenes locales con query strings
- `images.dangerouslyAllowLocalIP`: nueva flag — local IPs bloqueadas por seguridad
- `images.maximumRedirects`: maximo 3 redirects (antes ilimitado)

#### Immutable static assets (config: `supportsImmutableAssets`)
- **Nuevos assets en deploy** (next build, generados) son inmutables por defecto — nunca expiran con cache-Control, se sirven con fingerprinting via hash de contenido
- **Ejecutable**: activar `supportsImmutableAssets: true` en `next.config.mjs` si el platform/adapter lo soporta (Vercel por defecto lo tiene)
- **Impacto**: los assets generados por build (`_next/static/...`) se pueden servir con `Cache-Control: public, max-age=31536000, immutable` sin riesgo de stale content
- **Adaptadores**: verificar si el adapter/platform de hosting soporta el header `immutable`. Vercel = automatic. Hosting propio = configurar headers en CDN/proxy
- **Assets de desarrollador**: NO afectados — dev sigue con invalidacion inmediata
- **Referencia**: PR vercel/next.js#95348 (mischnic → icyJoseph/lukesandberg/sokra, merged to canary 2026-07-10)

#### Removed en v16
- `next lint` (interno) — usar Biome/ESLint CLI directamente. Build ya NO ejecuta lint. **CryptoDuels usa Biome, verificar package.json**
- AMP completo
- Legacy runtime configs (`serverRuntimeConfig`, `publicRuntimeConfig`)
- `experimental.ppr` flag
- `experimental.dynamicIO` / `experimental.useCache`
- `unstable_rootParams()`
- `next/legacy/image` component (deprecated, usar `next/image`)
- Node.js < 20.9
- `experimental.adapterPath` → `adapterPath` (stable en 16.2)
- `devIndicators.appIsrStatus`, `devIndicators.buildActivity`, `devIndicators.buildActivityPosition`
- `size` y `First Load JS` metrics de `next build` output

#### Removed en v16.3.5
- `viewTransition` flag (experimental) — eliminado del build config. Si tenias `viewTransition` en `next.config.mjs`, removerlo. [Fuente: vercel/next.js commit 82844866](https://github.com/vercel/next.js/commit/82844866)

> **CryptoDuels**: `next.config.mjs` NO tiene `viewTransition` — no aplica.

### 7. Verificar configuracion `next.config.mjs`

Revisar `apps/web/next.config.mjs` para:
- Opciones deprecadas o renombradas
- Turbopack config en ubicacion correcta (top-level, NO `experimental.turbopack`)
- `skipProxyUrlNormalize` si se usaba `skipMiddlewareUrlNormalize`
- Compatibilidad con React Compiler config
- `images.domains` migrado a `images.remotePatterns`

> **NOTA CRITICA**: si `next.config.mjs` tiene un bloque `webpack:` (como el actual de CryptoDuels para WalletConnect transitive deps), **`next build` FALLA** — no avisa, falla: con Turbopack por defecto, un `webpack` custom detectado aborta el build para no compilar con config ignorada. Salidas documentadas: `next build --turbopack` (ignora la config), migrar la config a opciones Turbopack, o `next build --webpack` (opt-out). Ademas: si el build falla por "webpack configuration found" y tu no defines uno, es un **plugin** que lo añade (`@serwist/next` y `@next/bundle-analyzer` son sospechosos en este repo). [Fuente](https://nextjs.org/docs/app/guides/upgrading/version-16)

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
- El error tracking se configura por separado si se adopta
- proxy.ts: headers CSP, redirects funcionan
- Tailwind v4: estilos no rotos (tokens custom en `globals.css`)
- Server Fast Refresh (16.2+): HMR de Server Components funciona sin loops

### 10. Verificar dependencias del ecosystem

Despues de actualizar Next.js, verificar compatibilidad de:
- El vendor de error tracking que elijas puede necesitar version especifica para la version de Next.js nueva — verificar compatibilidad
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
- **Biome 2.6.6** — CryptoDuels usa Biome en la raiz (`lint: biome check --error-on-warnings .`), NO ESLint como gate. **NO ejecutar codemod `next-lint-to-eslint-cli`**. `next lint` esta removed en v16: ningun script debe invocarlo
- **Script dev: quitar `--turbopack`** — `next dev --turbopack` deprecated, usar `next dev` (Turbopack por defecto desde v16). Mismo para `next build`.
- **Build outputs separados**: `.next/dev` (dev) y `.next/build` (build) concurrentes desde v16
- **`revalidateTag` segundo arg** — buscar TODOS los usos en `apps/web/` y `packages/shared/`
- **Image config** — verificar `next.config.mjs` tras upgrade: defaults nuevos (`minimumCacheTTL` 4h, `qualities: [75]`)
- **Async params/searchParams** — todas las `page.tsx` y `route.ts` con dynamic segments deben usar `await params`. Generar tipos con `pnpm exec next typegen`
- **`experimental.turbopack` no tiene efecto en 16.2+** — si existe en `next.config.mjs`, moverlo a top-level `turbopack`
- **Server Fast Refresh (16.2)** — si tienes HMR custom en Server Components, probar primero
- **Version actual obligatoria: 16.4.5+** — security patch (noviembre 2026). 7 CVEs moderate. GGA rule: `>=16.4.5` en todos los deploys. El proyecto ya pinna `16.4.5`: **cumple**. Salto pendiente: 16.4.6 (patch). **Siguiente upgrade candidato de minor: 16.5.x** — solo cuando salga stable, hoy canary `.54`.

- **webpack key en next.config.mjs** — el bloque actual de CryptoDuels para WalletConnect (`resolve.fallback` fs/net/tls + externals de `pino-pretty`/`lokijs`/`encoding`) hace **fallar** `next build` con Turbopack por defecto, y ningun script del repo pasa `--webpack` ni `--turbopack`. Antes de tocar la version: confirmar cual de las tres salidas se toma (`--turbopack`, migrar a `turbopack.resolveAlias`, o `--webpack`). [Fuente](https://nextjs.org/docs/app/guides/upgrading/version-16)
- **Scroll behavior** — Next.js 16 ya no override scroll-behavior. Si necesitas scroll instant en navigation, agregar `data-scroll-behavior="smooth"` a `<html>`
- **Parallel routes** — todos los slots requieren `default.js`. Builds fallan si no existe
- **Image `imageSizes: [16]` removed** — si se necesitan, agregar `[50, 75, 100]` en config
- **FormEvent → SubmitEvent** — buscar TODOS los `FormEvent` en `apps/web/src/` y migrar a `FormEvent<HTMLFormElement>` o `SubmitEvent`. No hay codemod automatico. React 19.2.10+ marca como deprecated.
- **Immutable static assets** — verificar si el hosting soporta `supportsImmutableAssets`. Vercel = automatic. Hosting propio = configurar headers CDN.

## Seguridad — version minima 16.4.5

Noviembre 2026: 16.4.5 es release de SEGURIDAD con 7 CVEs moderate. Todas las instalaciones DEBEN pinnar `>=16.4.5`.

| CVE | Severidad | Descripcion | Fuente |
|-----|-----------|-------------|--------|
| GHSA-mfr8-8qww-v76h | Moderate | Disclosure cross-tenant en `use cache`/`unstable_cache` (datos de un tenant visibles por otro) | [release](https://github.com/vercel/next.js/releases/tag/v16.4.5) |
| GHSA-rhh4-g77r-r9qj | Moderate | Disclosure cross-user con args binary en cache keys | [release](https://github.com/vercel/next.js/releases/tag/v16.4.5) |
| — | Moderate | Cache poisoning por placeholder params | [release](https://github.com/vercel/next.js/releases/tag/v16.4.5) |
| — | Moderate | Bypass de validacion SVG en Image Optimization | [release](https://github.com/vercel/next.js/releases/tag/v16.4.5) |
| — | Moderate | Exposicion de cookie HttpOnly en Edge runtime | [release](https://github.com/vercel/next.js/releases/tag/v16.4.5) |
| — | Moderate | Inyeccion de respuesta cross-client | [release](https://github.com/vercel/next.js/releases/tag/v16.4.5) |
| — | Moderate | Disclosure adicional (7 CVEs total) | [release](https://github.com/vercel/next.js/releases/tag/v16.4.5) |

**Accion**: pinnar `next@16.4.6` (incluye todos los CVEs de 16.4.5). Nunca usar 16.4.3 o anterior.

> **CryptoDuels actual**: pinna `16.4.5` — **cumple** la minima `>=16.4.5`. Lo que queda es el patch 16.4.6.

> **GGA rule**: All deployments MUST use `>=16.4.5`.

## Caracteristicas estabilizadas en 16.3 stable (16.3.8)

16.3 stable estabiliza las caracteristicas que antes eran experimental/canary:

- **Cache Components incremental** — path oficial para migrar de forma gradual (enable → opt-out → sync IO fix → route-by-route). Estable. [PR#95325](https://github.com/vercel/next.js/pull/95325)
- **Immutable static assets** — assets generados en deploy son inmutables. Estable. [PR#95348](https://github.com/vercel/next.js/pull/95348)
- **Experimental React compiler en Turbopack** — el compiler corre dentro de Turbopack (antes solo con SWC/Babel)
- **Partial Prefetching** — `prefetch="allow-runtime"` reemplaza `prefetch="force-runtime"` (renamed)
- **AGENTS.md scaffolding** — `create-next-app` genera AGENTS.md para AI agents
- **Browser errors to terminal** — configurable via `logging.browserToTerminal`
- **Turbopack arena allocation** — JSValues en arena, RawVc a 8 bytes, CellId a 4 bytes (menos memory)
- **Subresource Integrity** — SRI para archivos JS
- **`prefetchInlining` config** — control granular del prefetch
- **Service Workers for Pages Router** (#94923) — SWs en Pages Router via Turbopack
- **Request Insights API** (#93978) — debugging de requests en dev
- **`import with {type: 'text'}`** enabled por defecto en Turbopack (#95606)
- **Experimental `chunkingHeuristics`** config (#95019)
- **SWC v72 + Rust React compiler** (#95536) — compiler mas rapido
- **Cache handler type validation** (#95428) — no necesita runtime asserts
- **Build Adapters stable** — `adapterPath` stable desde 16.2

> **Nota**: `useExperimentalReact` fue removido en 16.3 stable (el stable de React ahora es el default). No es necesario activar ningun flag experimental.

## 16.4.0 — Cambios relevantes (07 Oct 2026) [verified] https://github.com/vercel/next.js/releases/tag/v16.4.0
**SUPERSEDED por 16.4.4+**. 16.4.0 era la version stable mas reciente; ya existen 16.4.4 (bugfixes), 16.4.5 (security REQUIRED — el proyecto ya lo pinna) y 16.4.6 (LTS active, salto pendiente).


16.4.0 era la version stable mas reciente antes de 16.4.1/16.4.2. Cambios que sobreviven a la version final:

**Cambios relevantes para CryptoDuels:**

- **Legacy PPR code paths removed** — Cache Components como senal interna de PPR (#96868, #96827). Si tenias config `experimental_ppr` residual, limpiarla.
- **Server Actions in dynamic PPR routes fixed** — Server Actions ahora funcionan correctamente en rutas PPR dynamic con fallback a client-side (#96932). No requiere accion manual si ya usas PPR.
- **`use cache` invalidation dev fix** — correccion de invalidacion de cache en desarrollo (#96235). Afecta solo dev mode; prod unaffected.
- **`revalidateTag` stale data fix** — stale data tras navigation con revalidation corregido (#95439). No requiere accion manual.
- **create-next-app: Tailwind Turbopack loader** (#96606). N/A para CryptoDuels (monorepo existente).

**Nuevas documentaciones oficiales (16.4):**
- **Auth with Cache Components** — guia oficial de autenticacion usando `use cache` para sesiones. [Next.js docs](https://nextjs.org/docs/app/guides/auth-with-cache-components)
- **Client-side fetching** — guia de patrones de fetching del lado del cliente con `use cache`. [Next.js docs](https://nextjs.org/docs/app/guides/client-side-fetching)
- **`next analyze` export** — nueva herramienta de analisis de bundle para Next.js (#99738). [Doc](https://nextjs.org/docs/app/building-your-application/optimizing/analyzing)
- **Instant Navigation quick start** — guia de activacion de instant navigation.

**No aplica a CryptoDuels (sin impacto):**
- Turbopack shared runtime por defecto (canary-gated)
- ESLint 10 en proyectos nuevos (canary)
- `create-next-app` scaffolding

**Nota CVE:** canary incluyo fixture bump por CVE-2026-94483 (#99838) — no se reporta en 16.4.0 stable; verificar alcance si se upgradea.

### 16.4.1 — Security Release https://github.com/vercel/next.js/releases/tag/v16.4.1

> **SUPERSEDED por 16.4.5+**. 16.4.1 contenia 3 CVEs (Critical/High). Todos los CVEs de 16.4.1 están en 16.4.5+, pero 16.4.5 tiene 7 CVEs adicionales.

| CVE | Severidad | Descripcion |
|-----|-----------|-------------|
| GHSA-673q-mjm6-r5xr | Critical | RCE via `use cache` + typed arrays |
| GHSA-2464-fhr4-w9xw | Critical | RCE via Image Optimization SVGs |
| GHSA-p3m5-59mp-jv5r | High | DoS en Server Actions |

### 16.4.2 — Security Patch https://github.com/vercel/next.js/releases/tag/v16.4.2

**SUPERSEDED por 16.4.5+**. Patch sobre 16.4.1. Incluye CVEs de 16.4.1 + correcciones adicionales.

### 16.4.4 — Bugfix Backport (2026-11-02) [verified] https://github.com/vercel/next.js/releases/tag/v16.4.4

Backport de bugfixes sobre 16.4.3. **Sin breaking changes**. Debe pasarse para llegar a 16.4.5 (ya satisfecho en el proyecto).

- **CSP nonce bootstrap fix** — el nonce ahora se aplica correctamente al bootstrap de Turbopack con PPR (#100907). CryptoDuels usa CSP nonce en `proxy.ts`, este fix es critico.
- **fast-jwt** — Next.js reemplaza `jsonwebtoken` por `fast-jwt` (#100885), reduciendo dependencias transitive.

### 16.4.5 — Security Release OBLIGATORIO (2026-11-03) [verified] https://github.com/vercel/next.js/releases/tag/v16.4.5

Release de SEGURIDAD con 7 CVEs moderate. **Paso obligatorio**: 16.4.5 o superior (el proyecto pinna `16.4.5`, minima cumplida; 16.4.6 es el patch pendiente).

**CVEs principales documentados:**
- **GHSA-mfr8-8qww-v76h** — Disclosure cross-tenant en `use cache`/`unstable_cache`: datos de un tenant visibles por otro.
- **GHSA-rhh4-g77r-r9qj** — Disclosure cross-user con args binary en cache keys.
- Cache poisoning por placeholder params.
- Bypass de validacion SVG en Image Optimization.
- Exposicion de cookie HttpOnly en Edge runtime.
- Inyeccion de respuesta cross-client.
- Un CVE adicional (7 total).

### 16.4.6 — LTS Active (2026-11-09) [verified] https://github.com/vercel/next.js/releases/tag/v16.4.6

Version LTS active actual. **Sin breaking changes**: es un backport de bugfixes sobre 16.4.5 (el release lo declara explicito: "This release is backporting bug fixes. It does not include all pending features/changes on canary").

- **Auto-compresion de respuestas de Route Handlers** (#101280) — si la respuesta no viene ya comprimida, Next la comprime. *Linea de carga*: los 5 route handlers de `apps/web/app/api/**` (`activity`, `auth/nonce`, `debug-env`, `healthcheck`, `log`) pueden cambiar `Content-Length`/`Content-Encoding`; no comprimir a mano (doble gzip) y no asumir tamaños fijos en tests ni en el check de bundle.
- **Fix de GC/fuga de memoria en Turbopack dev** (#100279, #100370, #101308) — estabilidad de dev mode.
- **Pin de Tailwind a 4.3.3 en `create-next-app` y tests** (#101061, #101176, #101307) — **N/A en CryptoDuels**: monorepo existente, Tailwind 4.2.4 pinned.

> **16.5.0**: sigue en canary (`.54` a 2026-11-17). **NO es estable, no se pinea.** [v16.5.0-canary.54](https://github.com/vercel/next.js/releases/tag/v16.5.0-canary.54)

## 16.3.8 — Security and Stability Patch (setiembre 2026)

16.3.8 es un patch de seguridad y estabilidad sobre 16.3.x. Historico: el proyecto estuvo pinneado a `16.3.8` antes de saltar a 16.4.5.

- Incluye todas las mejoras de 16.3.0+ estable
- Incluye los 7 advisories parcheados el 2026-09-30
- **viewTransition flag eliminado** — limpieza de config experimental removida
- Todas las dependencias `@next/*` sincronizadas a 16.3.8

**Fuente**: [github.com/vercel/next.js/releases/tag/v16.3.5](https://github.com/vercel/next.js/releases/tag/v16.3.5)

> **Nota**: 16.3.6–16.3.8 son backports de seguridad sin release notes publicas; los advisories correspondientes se consultan en el [GitHub Advisory Database de vercel/next.js](https://github.com/vercel/next.js/security/advisories) (incl. GHSA-cjq9-62q9-8jv4, high, SSRF en image optimizer).

## Comando de upgrade rapido (CryptoDuels)

```bash
# 1. Branch dedicada
git checkout -b chore/upgrade-next-X.Y

# 2. Upgrade integrado (16.1+) — patch documentado: 16.4.5 -> 16.4.6
cd apps/web && pnpm next upgrade 16.4.6

# 3. Generar tipos async params
pnpm exec next typegen

# 4. Lock + install desde raiz
cd ../.. && pnpm install

# 5. Build con cache limpia para detectar issues reales (aqui salta el webpack key si aplica)
pnpm turbo run build --filter=web --force
```

> Si el paso 5 falla con "webpack configuration found", no es la version nueva: es el bloque `webpack:` de `next.config.mjs`. Resolverlo antes de reintentar.
