---
name: nextjs16-skills
description: Key facts and links for Next.js 16 (v16.3+). Use for planning, writing, and troubleshooting Next.js 16 changes.
trigger: "cuando trabajes con Next.js 16, proxy.ts, Turbopack, o cambios breaking de v16"
scope: frontend
auto_invoke:
  - "migrar a Next.js 16"
  - "troubleshoot cambios de v16"
  - "configurar proxy.ts (ex middleware)"
  - "usar Turbopack en dev/build"
allowed-tools: Read, Edit, Write, Glob, Grep, Bash
---

> Verificado: 2026-08-31. Proyecto CryptoDuels usa `next@^16.3.2` (resuelve a 16.3.4). Stable: **v16.3.4** (2026-08-31). Canary: v16.4.0-canary.11 (Aug 28 2026).

## Context Economy

> **Lazy-load rule**: Do NOT read sub-files in this skill directory upfront. Only load them when the specific topic is needed:
> - `references/app-router-patterns.md` — load only when implementing advanced App Router patterns specific to Next.js 16
> - `references/next-16-3.md` — load only when adopting Cache Components, Instant Navigations, or 16.3 Turbopack features
>
> Reading all sub-files eagerly wastes context tokens and degrades response quality.

## Links

- Docs: https://nextjs.org/docs
- Upgrade guide (v16): https://nextjs.org/docs/app/guides/upgrading/version-16
- Release notes/blog: https://nextjs.org/blog/next-16
- Current stable: **v16.3.4** (CryptoDuels: `next@^16.3.2` — resuelve a 16.3.4; bugfix-only, Aug 31 2026)
- Changelog en vivo: https://next-changelog.vercel.app/
- GitHub releases: https://github.com/vercel/next.js/releases
- 16.1 blog: https://nextjs.org/blog/next-16-1
- 16.2 blog: https://nextjs.org/blog/next-16-2
- 16.2 Turbopack deep-dive: https://nextjs.org/blog/next-16-2-turbopack
- May 2026 security release: https://vercel.com/changelog/next-js-may-2026-security-release
- 16.3 Preview: https://nextjs.org/blog/next-16-3-instant-navigations
- 16.3 AI: https://nextjs.org/blog/next-16-3-ai-improvements
- 16.3 Turbopack: https://nextjs.org/blog/next-16-3-turbopack
- 16.3.2 release: https://github.com/vercel/next.js/releases/tag/v16.3.2
- 16.3.3 release: https://github.com/vercel/next.js/releases/tag/v16.3.3
- 16.3.4 release: https://github.com/vercel/next.js/releases/tag/v16.3.4
- MCP docs: https://nextjs.org/docs/app/guides/mcp
- llms.txt: https://nextjs.org/docs/llms.txt

## Upgrade

```sh
# Automated upgrade
npx @next/codemod@canary upgrade latest

# Manual upgrade (CryptoDuels usa pnpm)
pnpm add next@^16.3.4 react@latest react-dom@latest react-server-dom-turbopack@19.2.x

# New project
npx create-next-app@latest
```

Codemod covers (high-level): moves Turbopack config, migrates `next lint` → ESLint CLI, migrates `middleware` → `proxy`, removes some `unstable_` prefixes, removes route-level `experimental_ppr`.

TypeScript: also upgrade `@types/react` and `@types/react-dom`.

## Version History (16.2.x)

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

Backports de bugs: hydration (#93492), cache tags (#93918), server action loop (#93919), Turbopack hash encoding (#93932). Sin nuevos CVEs.

### 16.2.8 → 16.2.10 (Julio 2026 — dist-tag fixes)

Releases sin cambios de código — fix de `next@latest` dist-tag (mismo contenido). 16.2.9 resolvió el problema.

### 16.2.12 (Julio 2026 — coordinated security release, CRITICO)

Security patch covering 9+ CVEs (CVSS 4.4–8.3). **BLOCKER upgrade para CryptoDuels.**

- **CVE-2026-64645** (CVSS 8.3, High): SSRF en rewrites/redirects via attacker-controlled destination hostname — afecta si usas hostnames dinámicas en rewrites. Ver GHSA-p9j2-gv94-2wf4.
- **GHSA-m99w-x7hq-7vfj** (High): DoS en App Router via Server Actions (unbounded payload). Ver GHSA-m99w-x7hq-7vfj.
- **GHSA-6gpp-xcg3-4w24** (High): Middleware/proxy bypass en Turbopack con locale único — afecta a `proxy.ts`. Ver GHSA-6gpp-xcg3-4w24.
- **GHSA-89xv-2m56-2m9x** (High): SSRF en Server Actions en custom servers. Ver GHSA-89xv-2m56-2m9x.
- **GHSA-4c39-4ccg-62r3** (Moderate): Unbounded Server Action payload en Edge runtime. Ver GHSA-4c39-4ccg-62r3.
- **GHSA-955p-x3mx-jcvp** (Moderate): Unauthenticated disclosure of internal Server Function endpoints. Ver GHSA-955p-x3mx-jcvp.
- **GHSA-68g3-v927-f742** (Moderate): Cache confusion de response bodies (follow-up: GHSA-4633-3j49-mh5q). Ver GHSA-68g3-v927-f742.
- **GHSA-26hh-7cqf-hhc6** (High): Middleware/proxy bypass via segment-prefetch. Ver GHSA-26hh-7cqf-hhc6.
- **GHSA-q8wf-6r8g-63ch** (Moderate): DoS en Image Optimization API via SVGs (ya parcheado en 16.2.6).
- **TypeScript 7 SIGSEGV fix** (backport, #95831): `next build` crash con SIGSEGV/SIGABRT cuando `typescript@7` — opt-in experimental `experimental.useTypeScriptCli`.

> **CryptoDuels**: Upgrade a **16.3.4** como prioridad planificada (16.3.4 es seguro y estable, cubre todos los CVEs). `proxy.ts` afectado por bypass. Tambien actualizar `react-server-dom-*` a `19.2.x`.

### 16.3.0-canary.87–90 (Julio 2026 — preview, OBSOLETO)

#### 16.3.0-canary.87 (Jul 13 2026 — preview.6)
- Release de preview.6 con Instant Navigations. Ver `references/next-16-3.md` para detalle.

#### 16.3.0-canary.88–89–90 (Julio 2026)
- Fixes de Instant Navigation: Partial Prefetching shell validation (#95151), URL data handling (#95365), unifica flags con `appShells` (#95415).
- Turbopack arena allocation: JSValues en arena, RawVc a 8 bytes (#95614).
- Rust React Compiler en Turbopack: SWC v72 + Rust React compiler, 20-50% builds más rápidos (#95536).
- `serverComponentsHmrCancellation` — nueva flag experimental para controlar HMR cancellation en server components (#95462).
- `revalidateTag` con `{ expire: 0 }` para route handlers — invalidación inmediata (#95760).

### TypeScript 7 Support (16.2.12 backport)

`next build` crash con SIGSEGV/SIGABRT cuando `typescript@7`. Fix backported a 16.2.12 con opt-in experimental `experimental.useTypeScriptCli` (#95831).

### 16.3.0 (2026-08-03 — STABLE, CRITICO) → Actual stable: **16.3.4** (Aug 31 2026)

**Security patches + breaking changes + new defaults.** Upgraded from canary.87-90 preview.

#### Security: CVE-2025-13465 (lodash)

CVE-2025-13465 patched via vendored lodash update to 4.17.23 (#91558). CryptoDuels: backport desde 16.2.12.

#### Breaking / Config Changes

- **`experimental.useCache` deprecated** (`@deprecated` annotation, #92316) → migrar a `cacheComponents: true` top-level.
- **`experimental.dynamicIO` and `experimental.useCache` both removed** → upgrade guide confirma ambos flags removidos. Migrar a `cacheComponents: true`.
- **`prefetchInlining` enabled by default** (#92863) → si ya tenias `prefetchInlining: false`, remover para restore old behavior.
- **`serverFastRefresh` ahora config top-level** (#91968) → no mas `experimental`.
- **`moduleResolution: "node"` deprecated** (#92654) → migrar a `"bundler"` o `"nodesNext"` en tsconfig. `baseUrl` deprecated (#92653).
- **Edge runtime deprecated** (#93369) → `proxy.ts` ya usa `nodejs`. Si usabas `middleware.ts` con `runtime: "edge"`, migrar a `proxy`.
- **`unstable_io` stabilized** (#93621) → ya no requiere flag experimental.

#### Performance / DX

- **Turbopack filesystem cache activado por defecto** → dev + build. `turbopackFileSystemCacheForBuild` ya no es opt-in (#91657, canary.107).
- **`next internal post-build` CLI** → nueva subcomanda para compaction de DB Turbopack, reemplaza `next internal trace` (#91336). `next internal trace` sigue coexistiendo.
- **MCP `get_compilation_issues`** → diagnostico de compilacion sin `next build` (#92062). Util en CI para detectar errors antes de build.
- **`varyParams` tracking for Cached Navigations** → reduce re-render cache misses en navigation (#92113).
- **React upgraded a 19.2** → PR #92536 actualiza React vendored. App Router usa React 19.2 features (View Transitions, useEffectEvent, Activity). CryptoDuels: actualizar `react`/`react-dom` a 19.2.8+ para RSC decoding perf (#37087).
- **`NEXT_HASH_SALT` env var** → content-hash filename salting (#91871). Overrideable via `modifyConfig`.
- **CPU prof files → `.next-profiles/`** en vez de `.next/cpu-profiles` (#92078).
- **HMR debounce status indicator** → previene flicker en bursts de cambios (#93229).
- **Partial Fallbacks enabled by default** (#92627) → adapter support for intermediate shells.
- **`import.meta.glob` support stable** in Turbopack (#92640, Vite-compatible).
- **Turbopack base38 hash encoding** → remove `~` y `.` del charset (#91832).
- **Standalone mode: `cacheComponents` fixes for Server Actions** (#91711).
- **React Compiler support stable** → `reactCompiler: true` moved from `experimental` to stable.
- **Parallel routes:** `default.js` requirement enforced.

#### CryptoDuels Risk Assessment

**Recomendado upgradear a 16.3.4** (security + features + stable). 16.3.4 cubre todos los CVEs de la rama 16.3.x. Los breaking changes principales:

- `cacheComponents: true` → ya en config (skill actual). Sin break.
- `prefetchInlining` → si no configurado explicitamente, 16.3.0 lo activa por defecto.
- `serverFastRefresh` → no configurado actualmente. Sin break.
- `moduleResolution` → revisar tsconfig si usa `"node"` → migrar a `"bundler"`.
- `proxy.ts` edge runtime → CryptoDuels usa `nodejs` (sin break).
- `next internal trace` → `next internal post-build` reemplaza pero coexiste.
- **Prioridad:** upgrade a **16.3.4** como prioridad planificada (16.3.4 es seguro, estable y cubre todos los CVEs de la rama). 16.2.12 es seguro pero ya hay releases intermedios (16.3.0, 16.3.1, 16.3.2, 16.3.3, 16.3.4).

#### Config Updates (16.3.0)

```typescript
const nextConfig = {
  cacheComponents: true,            // stable, no experimental
  reactCompiler: true,              // stable (desde 16.3)
  // serverFastRefresh: true,       // top-level (16.3)
  // prefetchInlining: false,       // desactivado en 16.3 - quitar si se want old
  turbopack: {
    // filesystemCache: true,       // default on (16.3)
  },
}
```

### 16.3.1 (2026-08-13 — STABLE, OBSOLETO por 16.3.4)

Bug-fix release sobre 16.3.0. **Sin breaking changes.**

#### New features

- **Literal exports in `'use cache'`** (#97312) — habilita patterns de exportacion de literales desde archivos con `use cache`. Antes rotos en game metadata/tiers. Fuente: https://github.com/vercel/next.js/pull/97312
- **HMR for dynamic imports from layouts** (#97317, #97213) — hot-module-replacement funciona correctamente cuando dynamic imports vienen de layouts. Fuente: https://github.com/vercel/next.js/pull/97317
- **Turbopack shared runtime fix** (#96653) — mejor gestion de chunk compartido entre routes en dev/build. Fuente: https://github.com/vercel/next.js/pull/96653

#### Bug fixes

- **Optimistic routing bugs leading to repeated prefetch loops** (#97325) — apps affected by Nav Inspector request loops pueden ver behavior change. Fuente: https://github.com/vercel/next.js/pull/97325
- **Restore the live headers() view of incoming requests** (#97311) — `headers()` en development ahora actualiza correctamente en cada request. Fuente: https://github.com/vercel/next.js/pull/97311
- **Wait for back-before-hydration recoveries** (#97321) — hydration recovery al navegar hacia atras ahora espera correctamente. Fuente: https://github.com/vercel/next.js/pull/97321

#### CryptoDuels Risk Assessment

Sin impacto critico. Las fixes de optimistic routing y headers() mejoran DX. `use cache` literal exports habilita patrones antes rotos. **Upgrade sin break.**

---

### 16.3.2 (Aug 21 2026 — bug fix backport)

Release de backport de bugs. **Sin CVEs.** No incluye features de canary.

- **app-entry export validation scoped to app dir** (#97357) — previene export inválidos desde archivos fuera del directorio app.
- **Catch-all index page fix** (#97416) — corrige bug donde catch-all index servía para cualquier slug.
- **Turbopack WASM loader helpers** (#97353, #97463) — no trace embedded WASM loader helpers, reduce bundle size.
- **Turbopack resolve request keys** (#97453) — retain conditions when replacing resolve request keys.
- **Turbopack worker chunk loading with asset prefix** (#97419) — fix chunk loading when using assetPrefix.
- **Turborepo remote caching OIDC** (#97603) — authenticate with OIDC instead of static PAT.

> **CryptoDuels**: Sin impacto critico. Fixes de Turbopack mejoran estabilidad en dev. **Upgrade recomendado pero no obligatorio.**

---

### 16.3.3 (Aug 25 2026 — CRITICAL SECURITY, UPGRADE MANDATORY)

**Security patches for 2 critical RCE advisories.** Same release as 15.5.24 (cross-major security fix).

#### Critical: CVE-2026-75604 / GHSA-p293-qw3h-jr36

- **Unauthenticated Remote Code Execution on windows-hosted servers** (Critical)
  - Attackers can execute arbitrary code on Windows-hosted Next.js servers
  - CryptoDuels: **NOT affected** — hosted on Vercel (Linux). Pero este CVE establece patrón de seguridad mensual.

Fuente: https://github.com/vercel/next.js/security/advisories/GHSA-p293-qw3h-jr36

#### Critical: CVE-2026-66478 / GHSA-2xp9-vwfh-vxw4

- **Unauthenticated Remote Code Execution in Image Optimization API when AVIF files are used** (Critical)
  - Malformed AVIF files trigger RCE through the Image Optimization API
  - CryptoDuels: **Superficie de riesgo** — aunque la mayoría de imágenes en CryptoDuels son PNG/WebP, si se suben AVIFs desde el worker o frontend, esto aplica.
  - Mitigación: AVIF deshabilitado por defecto (#97875, canary.7, Aug 25). **Re-habilitado con el fix en 16.3.4** (#97949).

Fuente: https://github.com/vercel/next.js/security/advisories/GHSA-2xp9-vwfh-vxw4

#### CryptoDuels Risk Assessment

**Upgrade obligatorio** — aunque Windows RCE no afecta (Linux/Vercel), el AVIF RCE sí es superficie de riesgo potencial. 16.3.3+ parchea ambos CVEs; la stable actual es **16.3.4**.

---

### 16.3.4 (Aug 31 2026 — STABLE, actual)

Bugfix-only. **Sin breaking changes, sin nuevos CVEs** (ninguna advisory desde el security release 2026-08-25).

- **AVIF Image Optimization re-habilitado** (#97949) — revierte la deshabilitación por defecto que servía de mitigación del CVE-2026-66478 (AVIF RCE, #97875). CryptoDuels: recupera AVIF en `next/image`. Fuente: https://github.com/vercel/next.js/pull/97949
- **Fix infinite recursion en passthrough-fetch de testmode** (#97691). Fuente: https://github.com/vercel/next.js/pull/97691
- **Fix build-error por alias `@typescript/typescript6`** (#97997) — relevante con TS ~6.0.3 del proyecto. Fuente: https://github.com/vercel/next.js/pull/97997
- **Fix `crossOrigin` unset en manifests de Turbopack** (#97930). Fuente: https://github.com/vercel/next.js/pull/97930

> **CryptoDuels**: `next@^16.3.2` ya resuelve a 16.3.4. Upgrade sin break.
> Informativo: 15.5.25 (misma fecha) re-habilita AVIF en la línea 15.x LTS (#97954): https://github.com/vercel/next.js/releases/tag/v15.5.25 — no aplica, proyecto en 16.x.

---

### Canary Ahead — 16.4.0-canary (AFTER 16.3.4 stable)

### 16.4.0-canary.10–11 (Aug 28 2026) — preview, NO promoted a stable
- **Pages Router: soporte React 18 deprecado** (#97689, canary.10) — preview de 16.4.0, aun NO en stable. CryptoDuels: App Router + React 19.2.8 → sin impacto. Fuente: https://github.com/vercel/next.js/pull/97689
- **Opcion Cache Components en create-next-app** (#97695). Fuente: https://github.com/vercel/next.js/pull/97695
- **Granular use-cache keys** (#95233, canary.11). Fuente: https://github.com/vercel/next.js/pull/95233

### 16.4.0-canary.8 (Aug 25 2026)
- Turbopack resolution through chained symlinks fix (#97825).
- feat(turbopack): resolve `/`-rooted imports from project directory (#97799).
- Turbopack: correctly trace through TypeScript `__importStar` (#97697).

### 16.4.0-canary.7 (Aug 25 2026)
- Fix ISR misses with backslashes in segments on Windows (#97876).
- **[next/image]: disable avif image optimization** (#97875) — mitigación del CVE-2026-66478 AVIF RCE.
- Upgrade React from `eafeac09` to `bd6ea412` (2026-08-24).

### 16.4.0-canary.6 (Aug 24 2026)
- Record fallback cache lifetime for blocking PPR routes (#97821, reverted in canary.7).
- Fix metadata prefetch cache key for search params (#97729).
- Improve file existence error handling in realpath_with_links (#97717).

### 16.4.0-canary.5 (Aug 24 2026)
- Document catchError for the Pages Router (#97748).
- Turbopack: emit/collect (#96631).

### 16.4.0-canary.4 (Aug 24 2026)
- [turbopack] defer NFT module content hashes (#97773).
- Turn off the adapter route collapses by default (#97774).
- Serve a run of fallback shells from one route entry (#97738).

### 16.4.0-canary.3 (Aug 23 2026)
- [devtools] Fix indicator dragging on touch screens (#97723).

### 16.4.0-canary.2 (Aug 22 2026)
- introduce an options struct for constructing backend storage (#97284).

### 16.4.0-canary.1 (Aug 21 2026)
- docs: fix parallelRouteKey parameter name in useSelectedLayoutSegment(s) (#97710).
- Turbopack: Avoid cloning paths in fs watcher (#97655).
- Remove generated error codes (#97687).
- [PPF] Instant validation for unstable_navigation() (#97309).
- Turbopack: trace graceful-fs calls (#97694).
- Add a Turbopack error for missing root layouts (#97639).
- Improve Partial Prefetching adoption checks (#97637).
- [PPF] unstable_prefetch() (#97622).
- fix(turbopack): give eager `import.meta.glob` values the ESM namespace (#96559).

---

### 16.3.1-canary.8 (Aug 7 2026 — Turbopack defaults cambian) ⚠️ OBSOLETO

> **OBSOLETO**: Superado por 16.3.3+ y 16.4.0-canary. Se mantiene como referencia historica.

**Estable 16.3.3 NO incluye estos cambios.** Eran canary-only (16.3.1-canary.8+).

- **CJS tree shaking habilitado por defecto** en Turbopack (#96779).
  Antes era opt-in vía `turbopackTreeShaking: true`. El flag fue renombrado a `turbopackModuleFragments` y default `false` en stable. Canary.8 → `true` por defecto.
- **Shared runtime habilitado por defecto** en Turbopack (#96778).
  Los chunks compartido entre routes ahora se comparten por defecto (antes opt-in). Reduce duplicate code en dev builds.
- **CJS tree shaking + shared runtime = ambos defaults en canary.8+.**
  **CryptoDuels**: ambos NO activados en stable 16.3.0. Upgrade a canary.8 o siguiente stable cuando esten maduros. Sin break en stable 16.3.0.
- `experimental.serverMinification` + expand `turbopackMinify` (#96578).
- Upgrade a SWC v75 (#96702).
- DiskWatcher fixes: polling bugs, mocked DiskFileSystem (#96440, #96353).

### 16.3.1-canary.9 (Aug 8 2026)
- Turbopack deadlock fix en `scope_and_block` (#95695). No afecta stable.
- Follow re-exports para side-effect free async modules (#95993).
- `next build` reemplaza `turbopack-build-events` trace span (#96746).

### 16.3.1-canary.10 (Aug 10 2026)
- Constants con valores que referencian otros → tratados como unsafe (#96190). Turbopack only.

---

## React 19.2.x Updates

### 19.2.8 (July 21 2026 — RSC decoding performance)

- **RSC decoding performance improvement** (#37087 by @eps1lon).
  Mejora del rendimiento al decodificar React Server Components. **CryptoDuels**: beneficia los Server Components en App Router — RSC stream parsing más rápido, mejor TTFB en SSR. Actualizar `react` y `react-dom` a 19.2.8+ cuando se upgrade a next@16.3.0.

---

## Config Reference (16.2+)

### Cache Components (16, stable)

```typescript
const nextConfig = {
  cacheComponents: true,  // reemplaza experimental.ppr Y experimental.dynamicIO
}
```

### Prefetch Inlining (16.2+, experimental)

```typescript
const nextConfig = {
  experimental: {
    prefetchInlining: false,  // false = desactivar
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

### 16.3 Preview — Turbopack (opt-in)

```typescript
const nextConfig = {
  experimental: {
    // Dev mode memory eviction (default: 'full' en 16.3 preview)
    // Hasta 90% menos memory en dev sessions largas
    // turbopackMemoryEviction: false,  // desactivar (default 'full')

    // Persistent file cache for `next build` (16.3 preview)
    // 2.3x más rápido en cold builds
    turbopackFileSystemCacheForBuild: true,

    // Rust React Compiler (experimental, 16.3 preview)
    // 20-50% builds más rápido que Babel compiler
    turbopackRustReactCompiler: true,

    // Local PostCSS config por paquete (16.3 preview)
    turbopackLocalPostcssConfig: true,

    // Server Components HMR cancellation (16.3 canary.88+)
    // Controla si HMR cancela renderings de server components en dev
    // serverComponentsHmrCancellation: true,  // ver: #95462
  },
}
```

### Immutable Static Assets (16.3 canary.89+)

Assets estáticos nuevos en deploy son inmutables — no se modifican post-build (#95348).

### 16.3 Preview — Instant Navigations (opt-in)

```typescript
const nextConfig = {
  cacheComponents: true,     // establece defaults para future mayor
  partialPrefetching: true,  // prefetch shell por ruta (no por link)
  // Agent rules (16.3, auto-por-next dev)
  // agentRules: false,       // opt-out bundled docs in AGENTS.md
}
```

> **CryptoDuels**: Serwist ya gestiona Service Workers (`src/sw.ts`, `ServiceWorkerProvider`). Las SWs de 16.3 para Pages Router son compatible. No afectar a App Router (CryptoDuels no usa Pages Router).

### 16.3 Preview — Request Insights

> Nueva API (`experimental.requestInsights`) que expone datos de rendimiento de requests a MCP server y dev tools. Útil para debuggear render performance sin extensions de browser. No aplica a CryptoDuels aún (Vercel).

## Caching APIs (key signatures)

- `cacheLife` y `cacheTag` son estables (sin `unstable_`). Import desde `next/cache`.
- `revalidateTag(tag, profile)` requiere un cacheLife profile (o `{ expire }`) para SWR.
- `revalidateTag(tag, { expire: 0 })` — invalidación inmediata en route handlers (16.3 canary.86+) (#95760).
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
