---
name: nextjs16-skills
description: Key facts and links for Next.js 16 (v16.2.6). Use for planning, writing, and troubleshooting Next.js 16 changes.
trigger: "cuando trabajes con Next.js 16, proxy.ts, Turbopack, o cambios breaking de v16"
scope: frontend
auto_invoke:
  - "migrar a Next.js 16"
  - "troubleshoot cambios de v16"
  - "configurar proxy.ts (ex middleware)"
  - "usar Turbopack en dev/build"
allowed-tools: Read, Edit, Write, Glob, Grep, Bash
---

> Verificado: 2026-05-29. Proyecto CryptoDuels usa `next@16.2.6`, `react@^19.2.4`. Ultimo estable: **16.2.6** (coordinated security release Mayo 2026 — 13 advisories). 16.3 en canary (latest: canary.31; no hay fecha de stable anunciada).

## Context Economy

> **Lazy-load rule**: Do NOT read sub-files in this skill directory upfront. Only load them when the specific topic is needed:
> - `references/app-router-patterns.md` — load only when implementing advanced App Router patterns specific to Next.js 16
>
> Reading all sub-files eagerly wastes context tokens and degrades response quality.

## Links

- Docs: https://nextjs.org/docs
- Upgrade guide (v16): https://nextjs.org/docs/app/guides/upgrading/version-16
- Release notes/blog: https://nextjs.org/blog/next-16
- Current version reference: v16.2.6 (CryptoDuels: `next@16.2.6`, bumped 2026-05-15)
- Changelog en vivo: https://next-changelog.vercel.app/
- GitHub releases: https://github.com/vercel/next.js/releases
- 16.1 blog: https://nextjs.org/blog/next-16-1
- 16.2 blog: https://nextjs.org/blog/next-16-2
- 16.2 Turbopack deep-dive: https://nextjs.org/blog/next-16-2-turbopack

## Upgrade

```sh
# Automated upgrade
npx @next/codemod@canary upgrade latest

# Manual upgrade
npm install next@latest react@latest react-dom@latest

# New project
npx create-next-app@latest
```

Codemod covers (high-level): moves Turbopack config, migrates `next lint` → ESLint CLI, migrates `middleware` → `proxy`, removes some `unstable_` prefixes, removes route-level `experimental_ppr`.

TypeScript: also upgrade `@types/react` and `@types/react-dom`.

## What's New (v16.2 — 2026-03-18) y patches 16.2.1–16.2.4

> Upgrade: `pnpm add next@16.2.6 react@latest react-dom@latest react-server-dom-turbopack@19.2.6` (CryptoDuels usa pnpm — NO `npm install`)

### Features 16.2 (release minor)

- **`transitionTypes` en `<Link>`**: nueva prop `transitionTypes={['slide-in']}` — pasa tipos a `React.addTransitionType` para triggear animaciones View Transition distintas según contexto de navegación. Solo App Router.
- **Build Adapters estables**: `adapterPath` promovido a opción top-level estable (antes alpha). Permite deployment platforms y custom integrations modificar el build output.
- **`browserToTerminal` logging**: por defecto solo errores. Configurable en `next.config.ts` via `logging.browserToTerminal`.
- **`AGENTS.md` en `create-next-app`**: nuevos proyectos incluyen `AGENTS.md` que instruye a agentes IA (Claude Code, Cursor) a leer docs bundleados en `node_modules/next/dist/docs/` antes de escribir código. 100% pass rate en evals vs 79% sin él.
- **Multiple icon files fix**: múltiples archivos de icono con el mismo nombre base pero distintas extensiones en `app/` ahora se manejan correctamente (ej. `icon.png` + `icon.svg` → ambos renderizan como `<link>` tags separados). Fix de bug de versiones ≤16.1 donde solo se renderizaba el PNG. Relevante para soporte Safari <26 (no soporta SVG icons).
- **`@vercel/next-browser`** (experimental): CLI que expone component tree, props, hooks, PPR shells, screenshots vía shell commands para agentes IA. `npx skills add vercel-labs/next-browser`.
- **~87% faster `next dev` startup** (vs 16.1) — Turbopack defers compilation until browser requests route.
- **~25–60% faster RSC -> HTML render** (React contribution): payload deserialization 350% más rápida.
- **Server Fast Refresh** — fine-grained server-side hot reloading (RSC changes without full page reload). Real-world: 67–100% faster app refresh, 400–900% faster compile time.
- **Subresource Integrity (SRI)** for JavaScript files via Turbopack.
- **Separate `.next/dev` output directory** — dev and build use different dirs, enabling concurrent `next dev` + `next build`.
- **`next start --inspect`**: extiende debugger Node.js a producción (16.1 solo cubría `next dev`).
- **`images.qualities` default**: changed from all qualities to `[75]` only. Restore with `images: { qualities: [25, 50, 75, 100] }`.
- **`ImageResponse`**: 2x más rápido en imágenes simples, hasta 20x en complejas.
- **Redesigned default error page** y nueva 500 error page.
- **Hydration diff indicator** y **error cause chains** completos en consola/DevTools.

### Turbopack 16.2 (200+ fixes y features adicionales)

- **Web Worker Origin**: workers heredan correctamente el origin del app (soporte WASM en Workers).
- **`postcss.config.ts`**: PostCSS configs en TypeScript funcionan sin workaround `.js`.
- **`turbopack.ignoreIssue`**: silencia warnings ruidosos de paquetes 3rd-party.
- **Lightning CSS configuration** (experimental): control granular del procesado CSS.
- **Tree Shaking de dynamic imports**: elimina código no usado en `import()` dinámico.
- **Inline Loader Configuration** y **Log Filtering**.
- **Web worker origin fix** (transitive, ahora estable).

### Patches 16.2.1 → 16.2.6 (Marzo–Mayo 2026)

#### 16.2.1 → 16.2.4 (Marzo–Abril 2026)

`16.2.4` era backport de seguridad y bug fixes:

- **Fix HMR roto por `manifest.ts`** en 16.2 (#91981, propagado hasta #92273).
- **Fix race condition en `styled-jsx`**: estilos perdidos por concurrent rendering (#92459).
- **Fix ISR revalidation errors**: ahora se reportan correctamente vía `onRequestError` (#92282).
- **Asset deduplication on emit**: detecta conflictos de contenido al escribir (#92292).
- **`turbo-tasks-backend`**: estabilidad en task cancellation y error handling (#92254).
- **Security backport**: `http-proxy` patch (CVE-2026-29057) y `maxPostponedStateSize` enforcement (CVE-2026-27979).

#### 16.2.5 (Mayo 2026 — pre-release de seguridad)

- Mismos bug fixes que 16.2.4 (los cherry-picks anteriores).
- **CVE-2026-27978**: disallows Server Action submissions desde privacy-sensitive contexts by default.
- **CVE-2026-29057**: `http-proxy` patch backport confirmado.
- Preparación para el coordinated security release del 6–7 de mayo.

#### 16.2.6 (7 Mayo 2026 — coordinated security release)

**13 advisories** (12 en Next.js + 1 en React). Solo parchea 16.2.6 y 15.5.18 — versiones anteriores de 15.x y 16.x no recibirán parches. Ver sección "Security Fixes → Línea 16.2.5/16.2.6" abajo.

### browserToTerminal Config (16.2)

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
// next.config.ts — para deployment platforms custom
const nextConfig = {
  adapterPath: './my-adapter/dist/index.js',  // top-level, ya no experimental
}
```

## What's New (v16)

- Cache Components: opt-in caching via the `"use cache"` directive; evolves/absorbs PPR. Enable with `cacheComponents: true` in `next.config.*`.
- Next.js DevTools MCP: Model Context Protocol integration for AI-assisted debugging.
- `proxy.ts`: clearer network boundary; `middleware.ts` deprecated for most use.
- Better logs/metrics: more detailed `next dev` and build timing output.
- React 19.2 integration: View Transitions, `useEffectEvent`, `<Activity/>` component.
- `use cache: private` variant: scoped cache entries (requires `cacheComponents: true`).

### Cache Components Configuration

```typescript
// next.config.ts
const nextConfig = {
  cacheComponents: true,  // replaces experimental.ppr AND experimental.dynamicIO — stable in v16
}
export default nextConfig
```

## Performance / DX

- Turbopack: stable; default bundler for dev + build (opt out with `next dev --webpack`, `next build --webpack`).
- If you have a custom `webpack` config, `next build` may fail (to prevent misconfiguration). Fix by migrating config, using `next build --webpack`, or using Turbopack and removing/ignoring the webpack config.
- Turbopack config moved: `experimental.turbopack` → top-level `turbopack` in `next.config.*`.
- Turbopack migration gotchas:
	- Sass imports: remove the Webpack-only `~` prefix (e.g. `@import 'bootstrap/...';`).
	- Browser bundles must not import Node built-ins (e.g. `fs`). If unavoidable, use `turbopack.resolveAlias` as a stopgap.
- Turbopack File System Caching (stable in 16.1): persists dev compilation cache to disk. No config needed for dev. Build cache opt-in: `experimental.turbopackFileSystemCacheForBuild: true`.
- Dev output dir changed: `next dev` outputs to `.next/dev` (not `.next`), enabling concurrent dev+build. Trace: `npx next internal trace .next/dev/trace-turbopack`.
- React Compiler support: stable opt-in via `reactCompiler: true` (expect higher build/compile cost). Supports **annotation mode** for selective opt-in per component:
  ```typescript
  // next.config.ts — selective compilation
  reactCompiler: { compilationMode: 'annotation' }
  // Then annotate specific components/hooks:
  // 'use memo'; at top of function = opt-in for that component only
  ```
  CryptoDuels uses `reactCompiler: true` (full mode) — annotation mode is useful only if you need to exempt specific components that break under the compiler.
- Bundle Analyzer (16.1+, experimental): `next experimental-analyze` — interactive UI for bundle inspection.
- Debugging (16.1+): `next dev --inspect` — attach Node.js debugger to dev server.
- Routing/prefetching rewrite: layout deduplication + incremental prefetching. Cancels prefetch when link leaves viewport.

## Caching APIs (key signatures)

- `cacheLife` and `cacheTag` are stable (no `unstable_` prefix). Import from `next/cache`.
- `revalidateTag(tag, profile)` now requires a cacheLife profile (or `{ expire }`) for SWR behavior.
- `updateTag(tag)` (Server Actions only): read-your-writes semantics.
- `refresh()` (Server Actions only): refresh uncached data; does not mutate cache.

### "use cache" Directive with cacheLife / cacheTag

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

Set different cache lifetimes based on the data returned:

```typescript
async function getPostContent(slug: string) {
  'use cache'
  cacheTag(`post-${slug}`)
  const post = await fetchPost(slug)

  if (!post) {
    cacheLife('minutes')  // brief cache for missing content
    return null
  }

  cacheLife('days')  // longer cache for published content
  return post.data
}
```

## Requirements (v16)

- Node.js: 20.9+ (Node 18 not supported)
- TypeScript: 5.1+
- Browsers: Chrome/Edge/Firefox 111+, Safari 16.4+

## Security Fixes (acumulado 16.1.7 → 16.2.6)

**Upgrade a 16.2.6 URGENTE.** Coordinated release mayo 2026 — 13 advisories. CVEs relevantes:

### Línea 16.1.7 (2026-03-16)

- **CVE-2026-29057**: HTTP request smuggling via `Transfer-Encoding: chunked` en rewrite proxying. `DELETE`/`OPTIONS` crafted podían smuggler una segunda request. NO impacta Vercel (rewrites en CDN).
- **CVE-2026-27979**: Unbounded postponed resume buffering DoS. Requests con `next-resume: 1` buffered sin límite. Fix: `maxPostponedStateSize` enforced siempre.
- **CVE-2026-27980**: Image optimization disk cache unbounded. Fix: `images.maximumDiskCacheSize` + LRU eviction.
- **CVE-2026-27977**: Cross-site dev-only WebSocket connections desde privacy-sensitive origins bloqueadas.
- **CVE-2026-27978**: Server Action submissions desde privacy-sensitive contexts disallowed by default.

### Línea 16.2.x (Marzo–Abril 2026)

- **CVE-2026-23869**: parcheado en backport 16.2.x. Detalles públicos en https://vercel.com/changelog/summary-of-cve-2026-23869.
- **CVE-2025-55184** (high, RSC DoS) y **CVE-2025-55183** (medium, Source Code Exposure): CVEs anteriores en React Server Components afectando 13.x–16.x. Los WAF rules de Cloudflare que los cubren también aplican a los nuevos DoS de mayo 2026.

### Línea 16.2.5 / 16.2.6 — Coordinated Release Mayo 2026 (13 advisories)

Parcheado en **16.2.6** y **15.5.18**. Versiones anteriores de 15.x y 16.x NO recibirán parche. Vercel NO desplegó WAF rules (no mitigables en capa WAF); Cloudflare Managed Ruleset sí activo por defecto.

| CVE | GHSA | Severidad | Descripción |
|-----|------|-----------|-------------|
| CVE-2026-23870 | GHSA-8h8q-6873-q5fj | High | RSC stream DoS (React — actualizar `react-server-dom-*` a 19.2.6) |
| CVE-2026-44575 | GHSA-267c-6grr-h53f | High | App Router segment-prefetch → middleware/proxy bypass |
| CVE-2026-44576 | GHSA-26hh-7cqf-hhc6 | High | Bypass incompleto (follow-up fix) |
| CVE-2026-44579 | GHSA-mg66-mrh9-m8jx | High | `next-resume` connection exhaustion DoS (Cache Components) |
| CVE-2026-44574 | GHSA-492v-c6pp-mqqv | High | Dynamic-route parameter injection → middleware bypass |
| CVE-2026-44578 | GHSA-c4j6-fc7j-m34r | High | WebSocket upgrade SSRF (**solo self-hosted**; Vercel no afectado) |
| CVE-2026-44573 | GHSA-36qx-fr4f-26g5 | High | Pages Router i18n default-locale path → proxy bypass |
| CVE-2026-44580 | GHSA-ffhc-5mcf-pf4q | Moderate | XSS en App Router con CSP nonces |
| CVE-2026-44577 | GHSA-gx5p-jg67-6x7h | Moderate | XSS en `beforeInteractive` scripts con input sin sanitizar |
| CVE-2026-44581 | GHSA-h64f-5h5j-jqjh | Moderate | DoS en Image Optimization API |
| CVE-2026-44582 | GHSA-wfc6-r584-vfw7 | Moderate | Cache poisoning en RSC responses |
| CVE-2026-44572 | GHSA-vfv6-92ff-j949 | Low | Cache poisoning vía middleware/proxy redirects (colisión RSC cache-busting) |
| CVE-2026-44576 | GHSA-3g8h-86w9-wvmq | Low | Cache poisoning en RSC (variante) |

> **CryptoDuels — nota específica**: CVE-2026-44578 (WebSocket SSRF) aplica a self-hosted únicamente. El frontend en Vercel NO está afectado, pero el worker en Railway SÍ es superficie de riesgo (expone WS upgrade). Mitigación operacional, análisis y matriz Vercel-vs-self-hosted: ver skill `blockchain-game-security`.
>
> Aplicar: `pnpm add next@16.2.6` y redeploy. También actualizar `react-server-dom-webpack`/`react-server-dom-turbopack` a `19.2.6`.

### New config: Image LRU Disk Cache (16.1.7+)

```typescript
// next.config.ts
const nextConfig = {
  images: {
    maximumDiskCacheSize: 50 * 1024 * 1024, // 50 MB limit (bytes)
  },
}
```

## Canary 16.3 (en preparación, no usar en producción)

> Para CryptoDuels: NO upgradear a canary. Esperar al stable. Esta seccion solo informa qué viene.
> Latest canary confirmado: **v16.3.0-canary.31** (Mayo 2026). Sin fecha de stable anunciada.

- **Auto-generación de `AGENTS.md` / `CLAUDE.md`** en `next dev` (opt-out con `agentRules: false` en `next.config.ts`).
- **`images.maximumResponseBody`** ahora aplica también a imágenes locales (antes solo remotas).
- **Static metadata simplifications**: pipeline de generación más rápido y menos memoria.
- **Authentication primitives** todavía en canary y sigue como experimental: `forbidden()`, `unauthorized()`, `forbidden.js`, `unauthorized.js`. Requieren `experimental: { authInterrupts: true }` en `next.config.ts`. NO usar en producción. Sin timeline público para 16.3 estable.
- **Flags flipping on by default en canary.26+**: `experimental.varyParams`, `experimental.optimisticRouting`, y `experimental.cachedNavigations` (este último solo con `cacheComponents: true`). Señal de que estos tres se estabilizarán en 16.3.

  > **CryptoDuels — footgun con `cachedNavigations`**: cuando se habilite en estable, las navegaciones entre páginas usarán la respuesta cacheada del RSC, lo que puede mostrar saldo/estado de wallet desactualizado hasta que el cache expire. Si se activa, añadir `cacheTag` explícito en todos los componentes que leen balance USDC o estado de duel, y forzar `revalidateTag` tras cualquier tx on-chain.

```typescript
// next.config.ts — opt-out (16.3+)
import type { NextConfig } from 'next'
const nextConfig: NextConfig = {
  agentRules: false, // desactiva auto-gen de AGENTS.md/CLAUDE.md
}
export default nextConfig
```

## Turbopack Build Cache (opt-in)

```typescript
// next.config.ts — enable filesystem cache for production builds
const nextConfig = {
  experimental: {
    turbopackFileSystemCacheForBuild: true, // opt-in, beta
    // turbopackFileSystemCacheForDev: true, // already default in 16.1+
  },
}
```

## Anti-patrones

- **NO poner NINGUN Content-Security-Policy en next.config.ts headers() cuando proxy.ts ya lo maneja con nonce** — Descubierto en enterprise-review 2026-03-02, reconfirmado 2026-03-02. Incluso `frame-ancestors 'none'` solo (sin script-src) causa que Vercel marque el deploy como ERROR. Browser enforces ALL CSP headers (intersection) y el health check de Vercel falla. Fix: CSP SOLO en proxy.ts. X-Frame-Options: DENY (ya en headers()) cubre clickjacking para rutas fuera del proxy. Ver: `next.config.ts`, `proxy.ts`

- **NO llamar `headers()`/`cookies()` ni funciones de auth en `not-found.tsx`** — Root 404 must be prerenderable (no dynamic APIs). Funciones que llaman `headers()` internamente causan prerender errors. Fix: pure static component, delegate auth redirect to layout.

## Anti-patron: `dynamic({ ssr: false })` en Server Components

Next.js 16 lanza error si usas `next/dynamic` con `ssr: false` en un Server Component (e.g. `page.tsx` que exporta `metadata`). Escape hatch: wrapper `'use client'` intermedio que hace el `dynamic({ ssr: false })`, y el Server Component importa el wrapper normalmente.

## Breaking / Behavior Changes (high-impact)

- Async Request APIs: sync access removed. Use `await params`, `await searchParams`, `await cookies()`, `await headers()`, `await draftMode()`.
- Tip (TypeScript): `npx next typegen` can generate helpers like `PageProps`, `LayoutProps`, `RouteContext` to migrate `params/searchParams` types safely.
- Metadata images: `opengraph-image`, `twitter-image`, `icon`, `apple-icon` now receive `params` (and `id`) as Promises in the image function.
- Sitemaps: `sitemap({ id })` now receives `id` as a Promise when using `generateSitemaps`.
- Parallel routes: slots require explicit `default.js`.
- `next/image` defaults changed (cache TTL, sizes/qualities); local `src` with query strings requires `images.localPatterns`.

Other notable behavior changes:

- `next dev` and `next build` use separate output dirs (`next dev` → `.next/dev`) and a lockfile prevents concurrent instances.
- Scroll behavior: Next.js no longer overrides global `scroll-behavior: smooth` during navigations; add `data-scroll-behavior="smooth"` on `<html>` to restore the previous override behavior.
- ESLint: `@next/eslint-plugin-next` defaults to ESLint Flat Config; legacy `.eslintrc` projects may need migration.

## Removed / Deprecated (high-level)

- Removed: AMP support; `next lint` (use ESLint/Biome directly); `eslint` option in `next.config.*`; `serverRuntimeConfig/publicRuntimeConfig` (use env vars); `experimental.ppr` + route-level `experimental_ppr`; `unstable_rootParams`.
- Deprecated: `middleware.ts` filename (prefer `proxy.ts`); `next/legacy/image`; `images.domains` (prefer `images.remotePatterns`); `revalidateTag(tag)` single-arg form.
- `proxy.ts` note: `proxy` runs on `nodejs` only; Edge runtime is not supported in `proxy`. Keep `middleware.ts` if you must stay on Edge.
- Config rename example: `skipMiddlewareUrlNormalize` → `skipProxyUrlNormalize`.

## proxy.ts Migration (from middleware.ts)

### Automated Migration

```sh
npx @next/codemod@canary middleware-to-proxy .
```

### Manual Migration

1. Rename `middleware.ts` to `proxy.ts` (project root).
2. Rename the exported function from `middleware` to `proxy`.
3. Update config renames: `skipMiddlewareUrlNormalize` to `skipProxyUrlNormalize`.

```typescript
// OLD: middleware.ts
export function middleware(request: Request) {
  // ...
}

// NEW: proxy.ts
export function proxy(request: Request) {
  // ...
}
```

Key constraints:
- `proxy.ts` runs on `nodejs` runtime only (Edge runtime is NOT supported).
- If you need Edge runtime, keep using `middleware.ts` (deprecated but still functional).
- The `proxy` function receives the same `Request` object and returns a `Response`.
- Keep `proxy.ts` light: redirects, header manipulation, high-level auth checks (e.g., cookie presence). NO database queries, complex JWT validation, or caching logic — those belong in Server Components/Actions.

### Known Issue: proxy.ts on Windows 11 with `next start`

There is a confirmed upstream bug (vercel/next.js#85243) where `proxy.ts` does not work on Windows 11 when running `next start` (local production mode). This does **NOT** affect `next dev` or Vercel deployments. Since CryptoDuels deploys to Vercel, this bug has no production impact. Use `proxy.ts` as the standard approach. If testing locally with `next start` on Windows 11, be aware of this issue — `next dev` works fine as a workaround for local testing.

## CSP + SRI Integration

### How proxy.ts Generates Per-Request Nonce

`proxy.ts` generates a cryptographically random nonce on every request using `crypto.randomUUID()` encoded as base64. This nonce is:
1. Injected into the CSP header (`script-src 'nonce-{value}'`)
2. Passed downstream via the `x-nonce` request header so Server Components and `layout.tsx` can read it with `(await headers()).get('x-nonce')` and attach it to `<Script nonce={nonce}>` tags

This ensures every HTML response has a unique nonce — scripts without a matching nonce are blocked by the browser.

### Subresource Integrity (SRI) in Next.js

SRI adds `integrity="sha256-..."` attributes to `<script>` and `<link>` tags, allowing the browser to verify that fetched resources have not been tampered with (CDN compromise, MITM).

Enable SRI in `next.config.ts`:

```typescript
const nextConfig = {
  experimental: {
    sri: {
      algorithm: 'sha256', // also supports 'sha384' or 'sha512'
    },
  },
}
```

**How SRI interacts with nonce-based CSP:**
- SRI and nonce are **complementary, not conflicting**. They solve different problems:
  - **Nonce** answers: "Is this script authorized to run?" (injection prevention)
  - **SRI** answers: "Has this script been modified since build?" (integrity verification)
- When both are active, the browser checks **both**: the script must have a valid nonce AND a matching integrity hash
- `'strict-dynamic'` in `script-src` allows nonce-authorized scripts to load child scripts — SRI hashes on those child scripts provide an additional integrity guarantee

**Two CSP strategies depending on rendering mode:**

| Strategy | When | CSP location | Nonce? | SRI? |
|----------|------|-------------|--------|------|
| Nonce-based (dynamic) | Pages with `proxy.ts` | `proxy.ts` response header | Yes | Optional (additive) |
| SRI-only (static) | Fully static pages, ISR | `next.config.ts` `headers()` | No (static = no per-request nonce) | Required |

For CryptoDuels: all pages go through `proxy.ts` (wallet state, auth redirects), so **nonce-based is the primary strategy**. SRI is an additive layer for defense-in-depth.

### The `unsafe-eval` Problem with Wallet SDKs

Web3 wallet SDKs (Wagmi v2, viem, ethers.js) and their dependencies sometimes use `eval()` or `new Function()` at runtime — typically for ABI encoding/decoding, BigInt polyfills, or WASM instantiation. A strict CSP without `unsafe-eval` will block these calls, breaking wallet functionality silently.

**Which SDKs need it:**
- **viem**: Uses `new Function()` in some ABI codec paths. Breaks without `unsafe-eval` in production
- **Wagmi v2**: Wraps viem — inherits the same requirement
- **@sky-mavis/tanto-widget**: Ronin wallet connector — may inject inline scripts during initialization
- **WalletConnect**: v2 SDK uses dynamic code evaluation for relay protocol

**Workaround hierarchy (most secure first):**

1. **`'wasm-unsafe-eval'`** — Allows only WASM compilation via `WebAssembly.instantiate()`, NOT `eval()` or `new Function()`. If the SDK only needs WASM (not dynamic JS eval), this is the tightest option. Test thoroughly — not all SDK code paths are WASM-only.

2. **`'unsafe-eval'` in development only** — Next.js itself needs `unsafe-eval` in dev for React Fast Refresh / hot module replacement. The official pattern:
   ```typescript
   const isDev = process.env.NODE_ENV === 'development'
   // script-src includes unsafe-eval ONLY in dev
   `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isDev ? " 'unsafe-eval'" : ''}`
   ```

3. **`'unsafe-eval'` in production (last resort)** — If wallet SDKs break without it in production, add it but scope the risk:
   - Combine with `'strict-dynamic'` + nonce (attacker still cannot inject scripts without the nonce)
   - Document exactly which SDK requires it and pin that SDK version
   - Monitor SDK changelogs — remove `unsafe-eval` when the SDK drops `eval()` usage
   - **Never** add `'unsafe-eval'` without also having nonce + `'strict-dynamic'`

**CryptoDuels recommendation:** Start without `unsafe-eval` in production. Run the full connect-deposit-duel-withdraw flow. If the browser console shows CSP violations from viem/Wagmi, add `'unsafe-eval'` with the scoping above. Track removal in a tech debt ticket.

### Why middleware.ts Is Dead

**CVE-2025-29927** (Next.js < 15.2.3): The `x-middleware-subrequest` header could be spoofed by external clients to bypass middleware auth checks entirely. An attacker could send `x-middleware-subrequest: middleware` and skip all middleware logic.

Next.js 16 response:
- `middleware.ts` is **deprecated** (still works but receives no security investment)
- `proxy.ts` replaces it, running on Node.js runtime (not Edge), with the spoofable header removed from the request flow
- `proxy.ts` cannot be bypassed via header injection — the security model is fundamentally different

**Migration is not optional for security-sensitive apps.** CryptoDuels handles wallet auth and CSP — both are security-critical. Use `proxy.ts` exclusively. See "proxy.ts Migration" section above for the migration path.

### Anti-Patterns

| Anti-Pattern | Why Dangerous | Fix |
|-------------|--------------|-----|
| Static nonce (hardcoded or env var) | Same nonce across all requests = attacker learns it once, injects forever | Generate per-request in `proxy.ts` via `crypto.randomUUID()` |
| `'unsafe-inline'` in production `script-src` | Completely nullifies CSP — any injected `<script>` runs | Use nonce-based policy; `'unsafe-inline'` is ignored when nonce is present (per CSP spec) but signals intent confusion |
| CSP in both `next.config.ts` `headers()` AND `proxy.ts` | Browser enforces intersection of ALL CSP headers — the stricter one wins, often breaking the app. Vercel health checks may also fail | CSP **only** in `proxy.ts`. Use `next.config.ts` `headers()` only for non-CSP security headers on static assets |
| SRI without testing after SDK upgrades | New SDK version = new hash = integrity mismatch = scripts blocked | Re-run build after every dependency update; SRI hashes are generated at build time automatically |
| `'unsafe-eval'` without nonce + `'strict-dynamic'` | `unsafe-eval` alone allows attacker to `eval()` any string | Always combine with nonce-based script-src |

### Cross-Reference

For the full CSP header implementation, nonce generation pattern, and security header table, see the `security-hardening-app` skill. That skill owns the canonical CSP policy builder (`buildCsp()`), security header list, and the `proxy.ts` code pattern. This section focuses specifically on how SRI, nonce, and wallet SDK `unsafe-eval` interact in Next.js 16.
