# nextjs16-skills — material de referencia

## Requirements (v16)

- Node.js: 20.9+ (Node 18 no soportado)
- TypeScript: 5.1+ (v16.2.2+ deprecaciones TS6, **TS7 experimental en 16.3**)
- Browsers: Chrome/Edge/Firefox 111+, Safari 16.4+

## Performance / DX

- Turbopack: stable; default bundler (opt out: `next dev --webpack`, `next build --webpack`).
- Custom webpack config → `next build` puede fallar. Migrar config o usar `--webpack`.
- Turbopack config: `experimental.turbopack` → top-level `turbopack`.
- Migration gotchas:
  - Sass: quitar prefix `~` de Webpack (`@import 'bootstrap/...';`).
  - Browser bundles no pueden importar Node built-ins (`fs`). Usar `turbopack.resolveAlias` como workaround.
- Turbopack File System Caching (stable 16.1): persiste cache a disk.
- Dev output dir: `.next/dev` (no `.next`), concurrent dev+build.
- React Compiler: stable opt-in via `reactCompiler: true`. 16.3 preview: Rust port (20-50% más rápido).
- Bundle Analyzer (16.1+, experimental): `next experimental-analyze`.
- Debugging (16.1+): `next dev --inspect`; (16.2+): `next start --inspect`.
- Routing/prefetching rewrite: layout dedup + incremental prefetch. Cancela prefetch cuando link sale de viewport.
- `npx next typegen` genera helpers (`PageProps`, `LayoutProps`, `RouteContext`) para migrar `params/searchParams` types.
- 16.3 Preview: `import.meta.glob` (Vite-compatible) — Turbopack only.
- 16.3 Preview: `import with {type: 'text'}` enabled by default en Turbopack (texto raw).
- 16.3 Preview: Immutable static assets — nuevos assets en deploy son inmutables post-build (#95348).
- 16.3 Preview: Request Insights API — debugging de render performance via DevTools + MCP (#93978).
- 16.3 Preview: Turbopack arena allocation — JSValues en arena, RawVc a 8 bytes (#95614).
- 16.3 Preview: TypeScript 7 experimental CLI backend (#95639).
- 16.3 Preview: `transitionTypes` prop en `<Link>` — tipos de View Transitions por navegación (#95365).
- 16.3 Preview: Build Adapters stable — `adapterPath` stable desde 16.2 (#95352).
- 16.3 Preview: Cache handler type validation stable — drops runtime asserts (#95428).

## Breaking / Behavior Changes (high-impact)

- **Async Request APIs**: sync access removed. `await params`, `await searchParams`, `await cookies()`, `await headers()`.
- **Metadata images**: `params` y `id` como Promises en image functions.
- **Sitemaps**: `id` como Promise en `generateSitemaps`.
- **Parallel routes**: slots requieren `default.js` explícito.
- **`next/image`**: defaults cambiados (cache TTL, sizes/qualities); local `src` con query strings requiere `images.localPatterns`.
- **Scroll behavior**: Next.js ya no override `scroll-behavior: smooth`. Añadir `data-scroll-behavior="smooth"` en `<html>` para restore.
- **ESLint**: `@next/eslint-plugin-next` usa Flat Config por defecto.
- 16.3 Preview: `FormEvent` → `SubmitEvent` deprecation (React 19.2.10+). `handleSubmit(e: FormEvent)` → `handleSubmit(e: SubmitEvent)`.
- 16.3 Preview: `use cache` function code hash por Turbopack (cambios en function body invalida hash).
- 16.3 Preview: `serverComponentsHmrCancellation` — nueva flag experimental (#95462).
- TypeScript 7 (16.2.12+): SIGSEGV fix con opt-in `experimental.useTypeScriptCli` (#95831). CryptoDuels usa TS ~6.0.3 → sin impacto.

## Removed / Deprecated

- **Removed**: AMP; `next lint`; `eslint` en `next.config.*`; `serverRuntimeConfig/publicRuntimeConfig`; `experimental.ppr` + `experimental_ppr`; `unstable_rootParams`.
- **Deprecated**: `middleware.ts` (prefer `proxy.ts`); `next/legacy/image`; `images.domains`; `revalidateTag(tag)` single-arg; `FormEvent` en handlers React (→ `SubmitEvent` 19.2.10+); `experimental.dynamicIO` + `experimental.useCache` (→ `cacheComponents: true`); `moduleResolution: "node"` (→ `"bundler"` o `"nodesNext"`); edge runtime (`runtime: "edge"` → `runtime: "nodejs"`).
- 16.3 Preview: `knowledge Skills` de skills.sh retirados (docs bundled en AGENTS.md).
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

### CryptoDuels CSP (resumen)

- **SRI** = integridad del asset, **Nonce** = autorizacion de injection. Browser checks ambos.
- `'strict-dynamic'` + nonce permite scripts children con SRI.
- **`unsafe-eval`**: dev solo (viem/Wagmi need eval para ABI encoding/WASM). Pattern:
  ```typescript
  const isDev = process.env.NODE_ENV === 'development'
  `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isDev ? " 'unsafe-eval'" : ''}`
  ```
- **`wasm-unsafe-eval`** es tightest si SDK solo precisa WASM.
- Anti-patrones: ver skill `blockchain-game-security` para detalle completo (CSP por-header, frame-ancestors, Permissions-Policy, etc.).

## Anti-patrones

- **NO CSP en `next.config.ts` headers() cuando proxy.ts ya lo maneja** — Vercel marca deploy como ERROR. CSP SOLO en proxy.ts. X-Frame-Options: DENY (en headers()) cubre clickjacking fuera del proxy.
- **NO `headers()`/`cookies()` en `not-found.tsx`** — Root 404 debe ser prerenderable. Delegate auth redirect al layout.
- **NO `dynamic({ ssr: false })` en Server Components** — Next.js 16 lanza error. Escape hatch: wrapper `'use client'` intermedio.

## Security Fixes Summary

### CVEs Parcheados (16.1.7 → 16.2.12)

**16.1.7** (2026-03-16): CVE-2026-29057, CVE-2026-27979, CVE-2026-27980, CVE-2026-27977, CVE-2026-27978.

**16.2.x** (Marzo–Mayo): CVE-2026-23869, CVE-2025-55184, CVE-2025-55183.

**16.2.6** (Mayo 2026 — 13 advisories): CVE-2026-23870, CVE-2026-44575, CVE-2026-44576, CVE-2026-44579, CVE-2026-44574, CVE-2026-44578, CVE-2026-44573, CVE-2026-44580, CVE-2026-44577, CVE-2026-44581, CVE-2026-44582, CVE-2026-44572.

**16.2.7** (Junio 2026): Bug fixes, sin nuevos CVEs.

**16.2.8–16.2.10** (Julio 2026): Dist-tag fixes (misma release que 16.2.9).

**16.2.12** (Julio 2026 — CRITICO): CVE-2026-64645 (SSRF), GHSA-m99w-x7hq-7vfj, GHSA-6gpp-xcg3-4w24, GHSA-89xv-2m56-2m9x, GHSA-4c39-4ccg-62r3, GHSA-955p-x3mx-jcvp, GHSA-68g3-v927-f742, GHSA-26hh-7cqf-hhc6, TS7 SIGSEGV (#95831).

**16.3.3** (2026-08-25 — CRITICO, UPGRADE OBLIGATORIO): CVE-2026-75604 (Windows RCE, GHSA-p293-qw3h-jr36), CVE-2026-66478 (AVIF RCE, GHSA-2xp9-vwfh-vxw4). CryptoDuels: Windows RCE no afecta (Linux/Vercel), pero AVIF RCE SI es superficie de riesgo. AVIF deshabilitado por defecto como mitigación (#97875), re-habilitado con fix en 16.3.4 (#97949).

**16.3.4** (2026-08-31 — BUGFIX, stable actual): re-habilita AVIF (#97949), backports #97691/#97997/#97930. Sin nuevos CVEs. Fuente: https://github.com/vercel/next.js/releases/tag/v16.3.4

**16.3.2** (2026-08-21 — BUG FIX): Backport de bugs (Turbopack chunk loading, catch-all index, WASM loader helpers). Sin CVEs nuevos.

**16.3.1** (2026-08-13 — BUG FIX): Sin CVEs nuevos. Fixes: optimistic routing (#97325), headers() live (#97311), back-before-hydration (#97321), literal exports 'use cache' (#97312), HMR dynamic imports (#97317), Turbopack shared runtime (#96653). No es necesario upgrade si 16.3.0 esta funcionando, pero recomendado por las mejoras DX.

> **CryptoDuels**: Upgrade a **16.3.4** como prioridad planificada (16.3.4/16.3.3/16.3.2/16.3.1 son seguros y estables). `proxy.ts` afectado por bypass. Tambien actualizar `react-server-dom-*` a `19.2.x`.
> 16.3.x cubre todos los CVEs conocidos (25+ total).
