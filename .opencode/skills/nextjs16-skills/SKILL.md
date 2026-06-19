---
name: nextjs16-skills
description: Key facts and links for Next.js 16 (v16.2.9). Use for planning, writing, and troubleshooting Next.js 16 changes.
trigger: "cuando trabajes con Next.js 16, proxy.ts, Turbopack, o cambios breaking de v16"
scope: frontend
auto_invoke:
  - "migrar a Next.js 16"
  - "troubleshoot cambios de v16"
  - "configurar proxy.ts (ex middleware)"
  - "usar Turbopack en dev/build"
allowed-tools: Read, Edit, Write, Glob, Grep, Bash
---

> Verificado: 2026-06-17. Proyecto CryptoDuels usa `next@^16.2.9`, `react@^19.2.7`. Ultimo estable: **16.2.9** (dist-tag fix, Jun 2026). 16.3 en canary (v16.3.0-canary.53).

## Context Economy

> **Lazy-load rule**: Do NOT read sub-files in this skill directory upfront. Only load them when the specific topic is needed:
> - `references/app-router-patterns.md` — load only when implementing advanced App Router patterns specific to Next.js 16
>
> Reading all sub-files eagerly wastes context tokens and degrades response quality.

## Links

- Docs: https://nextjs.org/docs
- Upgrade guide (v16): https://nextjs.org/docs/app/guides/upgrading/version-16
- Release notes/blog: https://nextjs.org/blog/next-16
- Current stable: **v16.2.9** (CryptoDuels: `next@^16.2.9`, bumped 2026-06-10 dist-tag fix)
- Changelog en vivo: https://next-changelog.vercel.app/
- GitHub releases: https://github.com/vercel/next.js/releases
- 16.1 blog: https://nextjs.org/blog/next-16-1
- 16.2 blog: https://nextjs.org/blog/next-16-2
- 16.2 Turbopack deep-dive: https://nextjs.org/blog/next-16-2-turbopack
- May 2026 security release: https://vercel.com/changelog/next-js-may-2026-security-release

## Upgrade

```sh
# Automated upgrade
npx @next/codemod@canary upgrade latest

# Manual upgrade (CryptoDuels usa pnpm)
pnpm add next@16.2.9 react@latest react-dom@latest react-server-dom-turbopack@19.2.7

# New project
npx create-next-app@latest
```

Codemod covers (high-level): moves Turbopack config, migrates `next lint` → ESLint CLI, migrates `middleware` → `proxy`, removes some `unstable_` prefixes, removes route-level `experimental_ppr`.

TypeScript: also upgrade `@types/react` and `@types/react-dom`.

## Version History (16.2.x)

### 16.2.0 (2026-03-18 — release minor)

- React upgrade de `f93b9fd4-20251217` a `65eec428-20251218`.
- ~87% faster `next dev` startup (vs 16.1) — Turbopack defers compilation.
- ~25–60% faster RSC → HTML render (payload deserialization 350% más rápida).
- Server Fast Refresh — server-side hot reloading fine-grained.
- `transitionTypes` en `<Link>` — View Transition animaciones por contexto.
- Build Adapters estables (`adapterPath` top-level, ya no experimental).
- `browserToTerminal` logging configurable.
- `AGENTS.md` en `create-next-app` — instruye agentes IA a leer docs bundleados.
- `@vercel/next-browser` experimental — CLI para agentes IA.
- SRI (Subresource Integrity) para JS files vía Turbopack.
- Separate `.next/dev` output directory — concurrent dev + build.
- `next start --inspect` — debugger Node.js en producción.
- `images.qualities` default: `[75]` (antes todos).
- `ImageResponse`: 2x–20x más rápido.
- Redesigned error page + hydration diff indicator + error cause chains.
- Server Function Logging en terminal dev.
- Windows: Turbopack usa junction points en lugar de symlinks (#87606).
- `experimental.strictRouteTypes` config.
- `experimental.prefetchInlining` config.
- `experimental.cachedNavigations` config.
- `experimental.appNewScrollHandler` config.

### 16.2.1 → 16.2.4 (Marzo–Abril 2026)

#### 16.2.1 (2026-03-20)
- Backport bug fixes y docs.

#### 16.2.2 (2026-04-01)
- CSS HMR fix en Safari (#92174).
- Server HMR para app route handlers en Turbopack (#91466).
- `serverFastRefresh` en next.config.js (#91968).
- TypeScript v6 deprecations para baseUrl y moduleResolution (#92130).
- `create-next-app` CLI flags no interactivos (#91840).

#### 16.2.3 (2026-04-08)
- **CVE-2026-23869** backport (https://vercel.com/changelog/summary-of-cve-2026-23869).
- **Fix HMR roto por `manifest.ts`** (#91981 → #92273).
- **Fix race condition en `styled-jsx`**: estilos perdidos por concurrent rendering (#92459).
- **Fix ISR revalidation**: errores reportados vía `onRequestError` (#92282).
- Asset deduplication on emit (#92292).
- `turbo-tasks-backend` estabilidad (#92254).

#### 16.2.4 (2026-04-15)
- Backport seguridad y bug fixes.
- Security backport: `http-proxy` patch (CVE-2026-29057) + `maxPostponedStateSize` (CVE-2026-27979).

### 16.2.5 → 16.2.6 (Mayo 2026 — coordinated security release)

#### 16.2.5 (2026-05-06 — pre-release)
- Cherry-picks de 16.2.4.
- **CVE-2026-27978**: Server Action submissions desde privacy-sensitive contexts disallowed.
- **CVE-2026-29057**: `http-proxy` patch backport confirmado.

#### 16.2.6 (2026-05-07 — 13 advisories)
- **CVE-2026-23870**: RSC stream DoS (React — actualizar `react-server-dom-*` a 19.2.6).
- **CVE-2026-44575**: segment-prefetch → middleware/proxy bypass.
- **CVE-2026-44576**: bypass incompleto (follow-up fix).
- **CVE-2026-44579**: `next-resume` connection exhaustion DoS.
- **CVE-2026-44574**: dynamic-route parameter injection → middleware bypass.
- **CVE-2026-44578**: WebSocket upgrade SSRF (solo self-hosted).
- **CVE-2026-44573**: Pages Router i18n default-locale → proxy bypass.
- **CVE-2026-44580**: XSS en App Router con CSP nonces.
- **CVE-2026-44577**: XSS en `beforeInteractive` scripts.
- **CVE-2026-44581**: DoS en Image Optimization API.
- **CVE-2026-44582**: Cache poisoning en RSC responses.
- **CVE-2026-44572**: Cache poisoning vía middleware/proxy redirects.
- **CVE-2026-44576** (variante): Cache poisoning en RSC.

> **CryptoDuels**: CVE-2026-44578 (WebSocket SSRF) aplica a self-hosted. Frontend en Vercel NO afectado, worker en Railway SÍ superficie de riesgo. Ver skill `blockchain-game-security`.

### 16.2.7 (2026-06-01 — bug fix backport)

- **Fix dev mode hydration failure** cuando página sirve desde HTTP cache (#93492).
- **Fix catch-all `router.query` corruption** con `basePath` + `rewrites` (#93917).
- **Encode non-ASCII characters in cache tags** at construction (#93918).
- **Fix server action forwarding loop** con middleware rewrites (#93919).
- **Turbopack**: switch de base40 a base38 hash encoding (#93932).
- **FormData entries no se droppean** (#94240).
- **Turbopack**: `LocalPathOrProjectPath` PostCSS config resolution (#94284).
- **Fix "type: module"** en project dir con standalone/adapters (#94050).
- **Propagate adapter preferred regions** (#94200).
- Patch `playwright-core` para `_finishedPromise` en `requestFailed` (#93920).
- Backport docs fixes for v16.2 (#93804).

### 16.2.8 → 16.2.9 (2026-06-10 — dist-tag fixes)

**16.2.8**: Release sin cambios — intento de fix para `next@latest` apuntando a prerelease.
**16.2.9**: Release sin cambios — fix efectivo de `next@latest` dist-tag.

> Next.js solo permite publicar con Trusted Publishing. Para ajustar dist-tags se necesita crear una nueva versión. 16.2.9 resolvió el problema.

## Config Reference (16.2+)

### browserToTerminal (16.2)

```typescript
// next.config.ts
const nextConfig = {
  logging: {
    browserToTerminal: true,   // true = todos, 'warn', 'error' (default)
  },
}
```

### transitionTypes en Link (16.2)

```tsx
import Link from 'next/link'

// Trigger animaciones View Transition específicas por ruta
<Link href="/lobby" transitionTypes={['slide-in']}>
  Ir al Lobby
</Link>
```

### Build Adapters (16.2, stable)

```typescript
// next.config.ts
const nextConfig = {
  adapterPath: './my-adapter/dist/index.js',
}
```

### Cache Components (16, stable)

```typescript
// next.config.ts
const nextConfig = {
  cacheComponents: true,  // reemplaza experimental.ppr Y experimental.dynamicIO
}
export default nextConfig
```

### Prefetch Inlining (16.2+, experimental)

```typescript
// next.config.ts — desactivar o personalizar thresholds
const nextConfig = {
  experimental: {
    prefetchInlining: false,  // false = desactivar
    // o:
    // prefetchInlining: {
    //   maxSize: 2048,          // bytes gzip por segmento
    //   maxBundleSize: 10240,   // bytes gzip total
    // },
  },
}
```

### Image LRU Disk Cache (16.1.7+)

```typescript
const nextConfig = {
  images: {
    maximumDiskCacheSize: 50 * 1024 * 1024, // 50 MB (bytes)
  },
}
```

### SRI (Subresource Integrity)

```typescript
const nextConfig = {
  experimental: {
    sri: {
      algorithm: 'sha256', // también 'sha384' o 'sha512'
    },
  },
}
```

### Turbopack Build Cache (opt-in)

```typescript
const nextConfig = {
  experimental: {
    turbopackFileSystemCacheForBuild: true,
    // turbopackFileSystemCacheForDev: true, // default en 16.1+
  },
}
```

## Caching APIs (key signatures)

- `cacheLife` y `cacheTag` son estables (sin `unstable_`). Import desde `next/cache`.
- `revalidateTag(tag, profile)` requiere un cacheLife profile (o `{ expire }`) para SWR.
- `updateTag(tag)` (Server Actions only): read-your-writes.
- `refresh()` (Server Actions only): refresh uncached data.

### "use cache" Directive

```typescript
import { cacheLife, cacheTag } from 'next/cache'

async function getProducts() {
  'use cache'
  cacheTag('products')
  cacheLife('days')
  const products = await db.query('SELECT * FROM products')
  return products
}
```

### Conditional Caching

```typescript
async function getPostContent(slug: string) {
  'use cache'
  cacheTag(`post-${slug}`)
  const post = await fetchPost(slug)

  if (!post) {
    cacheLife('minutes')
    return null
  }

  cacheLife('days')
  return post.data
}
```

## Requirements (v16)

- Node.js: 20.9+ (Node 18 no soportado)
- TypeScript: 5.1+ (v16.2.2+ deprecaciones TS6)
- Browsers: Chrome/Edge/Firefox 111+, Safari 16.4+

## Canary 16.3 (no usar en producción)

> Para CryptoDuels: NO upgradear a canary. Esperar al stable.

- **Auto-generación de `AGENTS.md` / `CLAUDE.md`** en `next dev` (opt-out con `agentRules: false`).
- **`images.maximumResponseBody`** ahora aplica a imágenes locales.
- **Static metadata simplifications**: pipeline más rápido, menos memoria.
- **Authentication primitives** (experimental, requiere `authInterrupts: true`):
  - `forbidden()` — lanza error 403, renderiza `forbidden.tsx`.
  - `unauthorized()` — lanza error 401, renderiza `unauthorized.tsx`.
  - Funcionan en Server Components, Server Functions, y Route Handlers.
- **`experimental.useExperimentalReact`** — opt into React experimental channel.
- **`experimental.cachedNavigations`** — navegación cacheada.
- **`experimental.appNewScrollHandler`** — nuevo scroll handler.

```typescript
// next.config.ts — authInterrupts (canary 16.3)
const nextConfig = {
  experimental: {
    authInterrupts: true,
    agentRules: false, // opt-out auto-gen AGENTS.md/CLAUDE.md
  },
}
```

```tsx
// Uso de unauthorized() en Server Component o Route Handler
import { unauthorized } from 'next/navigation'

if (!session) {
  unauthorized() // renderiza unauthorized.tsx
}
```

```tsx
// Uso de forbidden() en Server Component
import { forbidden } from 'next/navigation'

if (session?.role !== 'admin') {
  forbidden() // renderiza forbidden.tsx
}
```

## Performance / DX

- Turbopack: stable; default bundler (opt out: `next dev --webpack`, `next build --webpack`).
- Custom webpack config → `next build` puede fallar. Migrar config o usar `--webpack`.
- Turbopack config: `experimental.turbopack` → top-level `turbopack`.
- Migration gotchas:
  - Sass: quitar prefix `~` de Webpack (`@import 'bootstrap/...';`).
  - Browser bundles no pueden importar Node built-ins (`fs`). Usar `turbopack.resolveAlias` como workaround.
- Turbopack File System Caching (stable 16.1): persiste cache a disk.
- Dev output dir: `.next/dev` (no `.next`), concurrent dev+build.
- React Compiler: stable opt-in via `reactCompiler: true`.
- Bundle Analyzer (16.1+, experimental): `next experimental-analyze`.
- Debugging (16.1+): `next dev --inspect`; (16.2+): `next start --inspect`.
- Routing/prefetching rewrite: layout dedup + incremental prefetch. Cancela prefetch cuando link sale de viewport.
- `npx next typegen` genera helpers (`PageProps`, `LayoutProps`, `RouteContext`) para migrar `params/searchParams` types.

## Breaking / Behavior Changes (high-impact)

- **Async Request APIs**: sync access removed. `await params`, `await searchParams`, `await cookies()`, `await headers()`.
- **Metadata images**: `params` y `id` como Promises en image functions.
- **Sitemaps**: `id` como Promise en `generateSitemaps`.
- **Parallel routes**: slots requieren `default.js` explícito.
- **`next/image`**: defaults cambiados (cache TTL, sizes/qualities); local `src` con query strings requiere `images.localPatterns`.
- **Scroll behavior**: Next.js ya no override `scroll-behavior: smooth`. Añadir `data-scroll-behavior="smooth"` en `<html>` para restore.
- **ESLint**: `@next/eslint-plugin-next` usa Flat Config por defecto.

## Removed / Deprecated

- **Removed**: AMP; `next lint`; `eslint` en `next.config.*`; `serverRuntimeConfig/publicRuntimeConfig`; `experimental.ppr` + `experimental_ppr`; `unstable_rootParams`.
- **Deprecated**: `middleware.ts` (prefer `proxy.ts`); `next/legacy/image`; `images.domains`; `revalidateTag(tag)` single-arg.
- **proxy.ts note**: `proxy` runs on `nodejs` only. Edge runtime no soportado.
- **Config rename**: `skipMiddlewareUrlNormalize` → `skipProxyUrlNormalize`.

## proxy.ts Migration (from middleware.ts)

### Automated

```sh
npx @next/codemod@canary middleware-to-proxy .
```

### Manual

1. Rename `middleware.ts` → `proxy.ts` (project root).
2. `export function middleware` → `export function proxy`.
3. `skipMiddlewareUrlNormalize` → `skipProxyUrlNormalize`.

```typescript
// OLD: middleware.ts
export function middleware(request: Request) { /* ... */ }

// NEW: proxy.ts
export function proxy(request: Request) { /* ... */ }
```

Key constraints:
- `proxy.ts` → `nodejs` runtime only (Edge NOT supported).
- Keep `proxy.ts` light: redirects, headers, high-level auth. NO DB queries, complex JWT, caching.
- **Known issue**: proxy.ts on Windows 11 + `next start` (upstream #85243). NO afecta `next dev` ni Vercel. CryptoDuels en Vercel → sin impacto.

## CSP + SRI Integration

### Nonce Generation (proxy.ts)

`proxy.ts` genera nonce criptográfico por request con `crypto.randomUUID()` → base64:
1. Inyectado en CSP header (`script-src 'nonce-{value}'`)
2. Passed via `x-nonce` header → Server Components leen con `(await headers()).get('x-nonce')`
3. Attach al `<Script nonce={nonce}>`

### SRI + Nonce

- **Nonce** = "¿autorizado?" (injection prevention)
- **SRI** = "¿intacto?" (integrity verification)
- Browser checks **ambos**: nonce válido + integrity hash matching
- `'strict-dynamic'` permite nonce-authorized scripts cargar children con SRI

### `unsafe-eval` con Wallet SDKs

Web3 SDKs (viem, Wagmi v2, ethers.js) usan `eval()` / `new Function()` para ABI encoding/decoding, BigInt polyfills, WASM.

**Hierarchy (más seguro primero):**

1. **`'wasm-unsafe-eval'`** — Solo WASM. Tightest option si SDK solo necesita WASM.
2. **`'unsafe-eval'` en dev only** — Next.js mismo lo necesita en dev. Pattern:
   ```typescript
   const isDev = process.env.NODE_ENV === 'development'
   `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isDev ? " 'unsafe-eval'" : ''}`
   ```
3. **`'unsafe-eval'` en production** — Last resort. Siempre con nonce + `'strict-dynamic'`.

**CryptoDuels**: Empezar sin `unsafe-eval` en prod. Si viem/Wagmi falla, añadir con scoping. Trackear removal.

### Anti-Patterns CSP

| Anti-Pattern | Por qué peligroso | Fix |
|-------------|------------------|-----|
| Nonce estático (hardcoded/env) | Mismo nonce = attacker inyecta forever | `crypto.randomUUID()` por request |
| `'unsafe-inline'` en prod | Nullifica CSP | nonce-based policy |
| CSP en `next.config.ts` headers() + proxy.ts | Browser intersection = más estricto = app rota | CSP SOLO en proxy.ts |
| `'unsafe-eval'` sin nonce | `eval()` libre | Siempre con nonce + `'strict-dynamic'` |

> Para implementación completa de CSP headers, ver skill `security-hardening-app`.

## Anti-patrones

- **NO CSP en `next.config.ts` headers() cuando proxy.ts ya lo maneja** — Vercel marca deploy como ERROR. CSP SOLO en proxy.ts. X-Frame-Options: DENY (en headers()) cubre clickjacking fuera del proxy.
- **NO `headers()`/`cookies()` en `not-found.tsx`** — Root 404 debe ser prerenderable. Delegate auth redirect al layout.
- **NO `dynamic({ ssr: false })` en Server Components** — Next.js 16 lanza error. Escape hatch: wrapper `'use client'` intermedio.

## Security Fixes Summary

### CVEs Parcheados (16.1.7 → 16.2.9)

**16.1.7** (2026-03-16): CVE-2026-29057, CVE-2026-27979, CVE-2026-27980, CVE-2026-27977, CVE-2026-27978.

**16.2.x** (Marzo–Mayo): CVE-2026-23869, CVE-2025-55184, CVE-2025-55183.

**16.2.6** (Mayo 2026 — 13 advisories): CVE-2026-23870, CVE-2026-44575, CVE-2026-44576, CVE-2026-44579, CVE-2026-44574, CVE-2026-44578, CVE-2026-44573, CVE-2026-44580, CVE-2026-44577, CVE-2026-44581, CVE-2026-44582, CVE-2026-44572.

**16.2.7** (Junio 2026): Bug fixes, sin nuevos CVEs.

> **CryptoDuels**: Upgrade a **16.2.9** mínimo. También actualizar `react-server-dom-*` a `19.2.7`.
