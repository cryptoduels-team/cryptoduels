---
name: next-upgrade
description: Actualizar Next.js siguiendo guias oficiales de migracion y codemods — adaptado al monorepo CryptoDuels
argument-hint: "[version-destino]"
---

# Actualizar Next.js (CryptoDuels)

Actualiza Next.js en el monorepo CryptoDuels (`apps/web/`) siguiendo las guias oficiales de migracion.

## Contexto del proyecto

- **Next.js actual**: 16.2 (App Router)
- **React**: 19 con React Compiler activo (`babel-plugin-react-compiler`)
- **Tailwind CSS**: v4.2.2 (pinned, NO `^` — validar breaking changes antes de actualizar)
- **Monorepo**: Turborepo + pnpm 9.15 (`apps/web/`, `apps/worker/`, `packages/shared/`)
- **Proxy**: Usamos `apps/web/proxy.ts` (NO `middleware.ts`) — ya migrado por CVE-2025-29927
- **Bundler**: Turbopack (default desde v16, config top-level en `next.config.ts`)
- **PWA**: Serwist 9.5 (verificar compatibilidad con nueva version)
- **Error tracking**: Sentry (`@sentry/nextjs` 10.46 — verificar compatibilidad)
- **Package manager**: pnpm OBLIGATORIO (NUNCA npm ni yarn)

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

Identificar que pasos de migracion aplican segun la version actual. Para saltos de version mayor, actualizar incrementalmente (ej: 15 -> 16 -> 17).

### 4. Ejecutar codemods primero

Next.js proporciona codemods para automatizar breaking changes:

```bash
# Desde la raiz del monorepo, apuntando a apps/web
pnpm dlx @next/codemod@latest upgrade [revision]
```

Revisiones disponibles: `patch`, `minor`, `major`, o version especifica (ej: `17`).

Codemods disponibles para v16+:
- `middleware-to-proxy` — Migra middleware.ts a proxy.ts (YA APLICADO en CryptoDuels)
- `remove-unstable-prefix` — Elimina prefijo `unstable_` de APIs estabilizadas (cacheTag, cacheLife)
- `next-experimental-turbo-to-turbopack` — Mueve config de `experimental.turbo` a `turbopack` top-level

```bash
# Ejecutar codemod especifico
pnpm dlx @next/codemod@latest <transform> apps/web/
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
- Si la guia menciona cambios en middleware, aplicarlos en `apps/web/proxy.ts`
- Verificar que `skipProxyUrlNormalize` (antes `skipMiddlewareUrlNormalize`) este correcto en `next.config.ts`

#### Turbopack
- Desde v16, Turbopack es el bundler por defecto
- Config debe estar en `turbopack` top-level (NO en `experimental.turbopack`)
- Verificar que loaders custom y resolve aliases funcionen

#### React Compiler
- Verificar compatibilidad de `babel-plugin-react-compiler` con la nueva version de React
- El compiler reemplaza `useMemo`/`useCallback` — NO agregar manualmente

#### APIs estabilizadas (v16+)
- `unstable_cacheTag` -> `cacheTag`
- `unstable_cacheLife` -> `cacheLife`
- `unstable_after` -> `after`
- Ejecutar codemod `remove-unstable-prefix` si aplica

### 7. Verificar configuracion next.config.ts

Revisar `apps/web/next.config.ts` para:
- Opciones deprecadas o renombradas
- Turbopack config en ubicacion correcta (top-level, no experimental)
- `skipProxyUrlNormalize` si se usaba `skipMiddlewareUrlNormalize`
- Compatibilidad con React Compiler config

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
- **proxy.ts ya existe** — no crear middleware.ts, no ejecutar codemod middleware-to-proxy
- **Tailwind v4.2.2 pinned** — no actualizar Tailwind sin validar tokens custom y `@theme` inline
- **React Compiler activo** — no agregar `useMemo`/`useCallback` manuales post-upgrade
- **Monorepo** — cambios en `packages/shared/` pueden afectar `apps/worker/` tambien
- **Biome** — CryptoDuels usa Biome 2.4, NO ESLint. Si el codemod migra a ESLint CLI, revertir
