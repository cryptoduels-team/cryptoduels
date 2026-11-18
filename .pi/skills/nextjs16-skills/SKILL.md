---
name: nextjs16-skills
description: Key facts and links for Next.js 16 (v16.4+). Use for planning, writing, and troubleshooting Next.js 16 changes.
version: 16.4.6
project_pin: 16.4.5
verified: 2026-11-17
trigger: "cuando trabajes con Next.js 16, proxy.ts, Turbopack, o cambios breaking de v16"
scope: frontend
auto_invoke:
  - "migrar a Next.js 16"
  - "troubleshoot cambios de v16"
  - "configurar proxy.ts (ex middleware)"
  - "usar Turbopack en dev/build"
allowed-tools: Read, Edit, Write, Glob, Grep, Bash
---

> Verificado: 2026-11-17 contra el repo. Proyecto: **`next@16.4.5`** pin exacto en `apps/web/package.json` (+ `@next/bundle-analyzer` y `eslint-config-next` en 16.4.5); resuelto 16.4.5 en `pnpm-lock.yaml`. npm `latest`: **16.4.6** (2026-11-09) [verified] https://registry.npmjs.org/-/package/next/dist-tags. Canary: `16.5.0-canary.54` [verified] misma fuente. Drift abierto: 16.4.5 → 16.4.6 (backports, sin breaking), ver §Patch 16.4.x.

> **Estado del config (no asumir)**: `apps/web/next.config.mjs` tiene `turbopack: {}`, `reactCompiler: true`, `transpilePackages` y `optimizePackageImports`. **NO tiene `cacheComponents` ni `partialPrefetching`**, y no hay ni un `'use cache'`/`cacheLife`/`cacheTag` en `apps/web` — Cache Components es **roadmap, no presente**. Ver §Config real de CryptoDuels.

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
- Current stable: **v16.4.6** (npm latest, 2026-11-09) — ver Patch 16.4.x abajo
- Releases anteriores: [GitHub releases](https://github.com/vercel/next.js/releases)
- CryptoDuels repo pin: `next@16.4.5` (pin exacto, sin caret). Drift +1 patch vs latest. Ver §Drift de Dependencia.
- 16.4.4 release: https://github.com/vercel/next.js/releases/tag/v16.4.4
- 16.4.5 release (security, pin actual): https://github.com/vercel/next.js/releases/tag/v16.4.5
- 16.4.6 release (npm latest): https://github.com/vercel/next.js/releases/tag/v16.4.6
- npm dist-tags: https://registry.npmjs.org/-/package/next/dist-tags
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
- 16.3.5 release: https://github.com/vercel/next.js/releases/tag/v16.3.5
- 16.3.7 release: https://github.com/vercel/next.js/releases/tag/v16.3.7
- 16.3.8 release: https://github.com/vercel/next.js/releases/tag/v16.3.8
- 16.4.0 release: https://github.com/vercel/next.js/releases/tag/v16.4.0
- MCP docs: https://nextjs.org/docs/app/guides/mcp
- llms.txt: https://nextjs.org/docs/llms.txt

## Upgrade

```sh
# Automated upgrade
npx @next/codemod@canary upgrade latest

# Manual upgrade (CryptoDuels usa pnpm; el pin lo escribe pnpm install, no el editor)
pnpm add next@^16.4.6 @next/bundle-analyzer@^16.4.6 eslint-config-next@^16.4.6
# react/react-dom ya están en ^19.3.1 en apps/web — no bajar a 19.2.x

# New project (canary — includes ESLint 10, Tailwind Turbopack loader)
npx create-next-app@canary
```

React Compiler: en Next 16 es **built-in**; basta `reactCompiler: true` + `babel-plugin-react-compiler@^1.0.0` (ya en `apps/web` devDeps). No cargar el plugin a mano en `.babelrc`. [verified] https://nextjs.org/docs/app/guides/upgrading/version-16

Codemod covers (high-level): moves Turbopack config, migrates `next lint` → ESLint CLI, migrates `middleware` → `proxy`, removes some `unstable_` prefixes, removes route-level `experimental_ppr`.

TypeScript: also upgrade `@types/react` and `@types/react-dom`.

### middleware → proxy (estable en 16)

- `middleware.ts/js` queda **deprecated**; el archivo pasa a `proxy.ts` y la función exportada a `proxy`: `export default async function proxy(request: NextRequest)` (así está en `apps/web/proxy.ts`, junto a `export const config` con `matcher`).
- Runtime **fijo en `nodejs`**: Edge no está soportado en `proxy`. Un `runtime: 'edge'` en middleware es motivo de migración, no de config.
- Renames acoplados: `skipMiddlewareUrlNormalize` → `skipProxyUrlNormalize`.
- Codemod: `pnpm dlx @next/codemod@canary middleware-to-proxy .` — `npx` está prohibido en este repo (AGENTS.md: `pnpm dlx`, nunca `npx`).

[verified] https://nextjs.org/docs/app/api-reference/file-conventions/middleware · https://nextjs.org/docs/app/guides/upgrading/version-16

> **Carga**: `proxy.ts` es donde vive CSP/HSTS/cookies. Si un advisory de la familia "bypass de proxy" aplica (p. ej. GHSA-6gpp-xcg3-4w24 en 16.2.12), el re-check es de `proxy.ts` + versión de Next, no del resto de la app. Skill `security-hardening-app`.

### Otros removals que tocan el repo

- `next lint` **eliminado** → en `apps/web` el script es `eslint .` (ESLint CLI + `eslint-config-next`). No reintroducir `next lint`.
- `images.domains` deprecated (usar `remotePatterns`), `next/legacy/image` deprecated, AMP eliminado, `serverRuntimeConfig`/`publicRuntimeConfig` eliminados.
- Node **>= 20.9** requerido; el repo fija `engines.node: 24.x`.
- `next dev` escribe en `.next/dev` (dev y build pueden coexistir).

[verified] https://nextjs.org/docs/pages/guides/upgrading/version-16

## Version History (16.2.x → 16.3.x)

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

> **CryptoDuels**: histórico — ya superado (pin actual 16.4.5). `proxy.ts` estaba afectado por bypass. `react-server-dom-*` queda cubierto por `react@^19.3.1`.

### 16.3.0 (2026-08-03 — STABLE, CRITICO) → superseded por 16.4.x (repo: **16.4.5**)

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

**Histórico**: se recomendó 16.3.6 (security + features + stable). Hoy el pin es 16.4.5. Los breaking changes principales de 16.3.0 fueron:

- `cacheComponents` → **NO está activo en CryptoDuels**: `apps/web/next.config.mjs` no lo declara y no hay `'use cache'` en `apps/web`. Sin break hoy. Activarlo es roadmap — cargar skill `next-cache-components` antes de tocarlo (re-check de CSP-7 en `proxy.ts`).
- `prefetchInlining` → si no configurado explicitamente, 16.3.0 lo activa por defecto.
- `serverFastRefresh` → no configurado actualmente. Sin break.
- `moduleResolution` → revisar tsconfig si usa `"node"` → migrar a `"bundler"`.
- `proxy.ts` edge runtime → CryptoDuels usa `nodejs` (sin break).
- `next internal trace` → `next internal post-build` reemplaza pero coexiste.
- **Prioridad (histórica):** 16.3.6 fue obligatorio por GHSA-vcvr-r3jv-pc5j; el pin 16.4.5 lo incluye.

#### Config Updates (16.3.0) — ejemplo de la release, **no** es el config de CryptoDuels

```typescript
// Ejemplo de la release. El repo NO tiene cacheComponents ni partialPrefetching.
const nextConfig = {
  cacheComponents: true,            // stable, no experimental
  reactCompiler: true,              // stable (desde 16.3) — esto SÍ está en apps/web
  // serverFastRefresh: true,       // top-level (16.3)
  // prefetchInlining: false,       // desactivado en 16.3 - quitar si se want old
  turbopack: {
    // filesystemCache: true,       // default on (16.3)
  },
}
```

### 16.3.1 (2026-08-13 — STABLE, OBSOLETO por 16.3.6)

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

**Upgrade obligatorio** — aunque Windows RCE no afecta (Linux/Vercel), el AVIF RCE sí es superficie de riesgo potencial. 16.3.3+ parchea ambos CVEs; la stable actual es **16.3.6**.

---

### 16.3.4 (Aug 31 2026 — STABLE, OBSOLETO por 16.3.6)

Bugfix-only. **Sin breaking changes, sin nuevos CVEs** (ninguna advisory desde el security release 2026-08-25).

- **AVIF Image Optimization re-habilitado** (#97949) — revierte la deshabilitación por defecto que servía de mitigación del CVE-2026-66478 (AVIF RCE, #97875). CryptoDuels: recupera AVIF en `next/image`. Fuente: https://github.com/vercel/next.js/pull/97949
- **Fix infinite recursion en passthrough-fetch de testmode** (#97691). Fuente: https://github.com/vercel/next.js/pull/97691
- **Fix build-error por alias `@typescript/typescript6`** (#97997) — relevante con TS ~6.0.3 del proyecto. Fuente: https://github.com/vercel/next.js/pull/97997
- **Fix `crossOrigin` unset en manifests de Turbopack** (#97930). Fuente: https://github.com/vercel/next.js/pull/97930

> **CryptoDuels**: histórico — el pin 16.4.5 supersede 16.3.6. Upgrade sin break en su momento.

---

### 16.3.5 (Sep 11 2026 — STABLE, OBSOLETO por 16.3.6)

Bugfix-only backports. **Sin breaking changes, sin CVEs.**

- **next/image: Skip 0-byte entries when initializing disk LRU cache** (#98185)
- **next/image: Reject empty images when reading/writing to the disk cache** (#98186)
- **Emit whole-app server NFTs when `output: 'standalone'` with adapter** (#98167)
- **Add CSP nonce to script tags of loading and template files** (#98403)
  CryptoDuels: mejora la integridad del CSP nonce en archivos de loading/template.
- **Fix `use cache` prerender signal retention** (#98448)
  CryptoDuels: afecta cache components con PPR — las signals de prerender se mantienen correctamente.

> **CryptoDuels**: Bugfix seguro. **Upgrade recomendado** (mejora image cache y CSP nonce handling). Sin break.

---

### 16.3.6 (Sep 22 2026 — STABLE, security fix)

**Security fix** — Remote Code Execution en `next/og` ImageResponse.

- **GHSA-vcvr-r3jv-pc5j**: Remote Code Execution in `next/og` ImageResponse (Critical)
  Malformed content-type headers en ImageResponse permitían RCE.
  CryptoDuels: **superficie de riesgo** — si se usa `next/og` (generateImageMetadata, image generation) en el frontend, esto aplica directamente.
  Fuente: https://github.com/vercel/next.js/security/advisories/GHSA-vcvr-r3jv-pc5j

> **CryptoDuels**: histórico — cubierto por el pin 16.4.5. Era obligatorio si se usaba `next/og` o cualquier ImageResponse.

---

### 16.3.7 (Sep 29 2026 — STABLE, bugfix backports)

Bugfix backports sin breaking changes ni nuevos CVEs. Supercede 16.3.6.
> Fuente: https://github.com/vercel/next.js/releases/tag/v16.3.7

---

### 16.3.8 (Sep 30 2026 — STABLE, superseded por 16.4.x)

Latest published version (npm dist-tag: latest). Supersede 16.3.7.
> Fuente: https://github.com/vercel/next.js/releases/tag/v16.3.8

---

### 16.4.0 (Oct 07 2026 — STABLE, OBSOLETO por 16.4.6)

> **Nota**: 16.4.0 fue npm latest hasta que se publicaron 6 patch releases (16.4.1–16.4.6). Ver sección "Patch 16.4.x" abajo.

**Security patch + new docs + Turbopack defaults.** Latest stable release.
> Fuente: https://github.com/vercel/next.js/releases/tag/v16.4.0

#### New Docs & Guides

- **Authentication with Cache Components guide** — nueva guía oficial de auth integrando Cache Components. https://nextjs.org/docs/app/guides/auth
- **Client-side fetching guide** — nueva guía de fetching desde cliente. https://nextjs.org/docs/app/guides/client-side-fetching
- **`next analyze` export + Next.js Skills** — `next analyze` ahora soporta export, y se añadieron "skills" en la doc para navegación asistida por IA. https://nextjs.org/docs/app/building-your-application/optimizing/analytics

#### TurboPack & Build

- **Shared runtime por defecto** (canary-gated) — mejora la compartición de chunks entre rutas. https://github.com/vercel/next.js/pull/96606
- **`serverMinification` experimental expandido** — mayor cobertura de minificación en server-side. https://github.com/vercel/next.js/pull/99838

#### Bug Fixes (16.4.0)

- **Legacy PPR code paths removed** — Cache Components como señal interna de PPR (#96868, #96827). Sin impacto si migraste a `cacheComponents: true`.
- **Server Actions en rutas dynamic PPR fallback** — arreglado (#96932). Server Actions funcionan correctamente en rutas con fallback dynamic.
- **Stale data tras navigation con revalidation** — arreglado (#95439). Prevención de stale data en revalidaciones tras navegaciones.
- **Instant Navigation quick start** — guía simplificada para activar instant navigations.

#### create-next-app (canary)

- **ESLint 10 en proyectos nuevos** — solo en `create-next-app@canary`, NO en stable. No afirmar como feature estable.
- **Agent feedback block en `AGENTS.md`** (canary #99813) — bloque de feedback de agente generado automáticamente.

#### CryptoDuels Risk Assessment

- **Docs nuevos**: `next analyze` export útil para bundle analysis CI; auth guide no aplica (CryptoDuels usa SIWE + Tanto Widget). Client-side fetching guide útil para futuros hooks de data fetching.
- **Security**: fixture bump por CVE-2026-94483 en canary (#99838) — solo canary, sin impacto en la linea 16.4.x estable que pinea CryptoDuels.
- **Legacy PPR removal**: sin impacto — CryptoDuels no usa Cache Components (`next.config.mjs` no declara `cacheComponents`; `'use cache'` no aparece en `apps/web`).
- **Server Actions PPR**: sin impacto (CryptoDuels no usa Server Actions).
- **Drift de dependencia**: CryptoDuels está en `next@16.4.5` (pin exacto). 16.4.6 es el latest y es backports sin breaking — ver §Drift de Dependencia.

> **Nota**: 16.4.0 NO incluye cambios breaking para proyectos ya en 16.3.x. Upgrade no-breaking.

> Todo lo documentado en 16.4.0 aplica a 16.4.6. Los patch releases posteriores (16.4.1–16.4.6) no introducen breaking changes (fuentes: https://github.com/vercel/next.js/releases/tag/v16.4.4 y https://github.com/vercel/next.js/releases/tag/v16.4.6).

---

### Patch 16.4.x (16.4.1 → 16.4.6 — todos posteriores a 16.4.0)

npm latest actual es **16.4.6** (2026-11-09) [verified] https://registry.npmjs.org/-/package/next/dist-tags. Seis patch releases desde 16.4.0 (Oct 07 2026). Ninguno introduce breaking changes ni features estables nuevas.

#### 16.4.5 (2026-11-03 — security release, **pin actual de CryptoDuels**)

7 advisories **Moderate**, todos de la familia cache/CSP/imagen. [verified] https://github.com/vercel/next.js/releases/tag/v16.4.5

- 4 en `use cache` / `unstable_cache` (cross-tenant disclosure, cross-user binary args, cache poisoning por placeholder route params, cross-client response injection).
- 1 en fallback shells de Cache Components.
- 1 bypass por SVG en Image Optimization.
- 1 exposición de cookie `HttpOnly` en runtime Edge.

> **CryptoDuels**: el pin ya está en 16.4.5, así que hoy no hay exposición. Relevante solo si se activan Cache Components o se usa Image Optimization con SVG — cargar `next-cache-components` y `security-hardening-app` antes de tocar cualquiera de las dos.

#### 16.4.4 (2026-11-02 — bugfixes)

CSP nonce bootstrap con Turbopack + PPR (#100907), fast-jwt. [verified] https://github.com/vercel/next.js/releases/tag/v16.4.4

> **CryptoDuels**: el nonce CSP vive en `apps/web/proxy.ts` — este fix solo importa si se combina PPR (`cacheComponents`) con Turbopack. Sin PPR, sin efecto.

#### 16.4.6 (2026-11-09 — npm latest, LTS active)

Backports sin breaking: auto-compresión de respuestas de Route Handlers cuando no vienen ya comprimidas (#101280), GC/fugas de memoria de Turbopack en dev (#100279, #100370, #101308), bump del pin de Tailwind 4.3.3 en `create-next-app`/fixtures (#101061, #101176, #101307). [verified] https://github.com/vercel/next.js/releases/tag/v16.4.6

> **CryptoDuels**: upgrade recomendado (no urgente). No afecta al `webpack()` de `next.config.mjs` ni cambia defaults de caché.

#### 16.4.1 → 16.4.3

Bugfixes y un security patch (16.4.2). Sin changelog detallado recuperable con fuente primaria: GitHub renderiza la release page client-side y el tag no incluye `CHANGELOG.md`. **No documentar detalles sin verificar.**

Fuente npm latest: https://registry.npmjs.org/next (dist-tag: latest → 16.4.6)

### Canary 16.5.0 (en curso)

canary.x en desarrollo. Ver [canary releases](https://github.com/vercel/next.js/releases).

- **`SubmitEvent` para form handlers** (#99821) — deprecación de `React.FormEvent` upstream. Señal de dirección para React 19+.

> **CryptoDuels**: No afecta aún. Cuando se publique, migrar `FormEvent` → `SubmitEvent` en form handlers.

---

### Canary Ahead — Historial pre-stable

> **OBSOLETO**: 16.4.0 stable ya publicado (actual: **16.4.6**). Todo el historial de canaries pre-stable pasó a `references/next-16-3.md`.

## Drift de Dependencia (CryptoDuels)

> Pin real verificado en `apps/web/package.json` + `pnpm-lock.yaml`: **`next@16.4.5`**, sin caret. npm latest: **16.4.6** (2026-11-09). El gap es de **1 patch**, todo backports sin breaking [verified] https://github.com/vercel/next.js/releases/tag/v16.4.6.

| Aspecto | Valor | Nota |
|---------|-------|------|
| Repo pin | `next@16.4.5` | exacto en `apps/web/package.json` |
| Lockfile resolved | 16.4.5 | `pnpm-lock.yaml` |
| Paquetes @next acoplados | `@next/bundle-analyzer@16.4.5`, `eslint-config-next@16.4.5` | subir juntos |
| npm latest | **16.4.6** | 2026-11-09, LTS active |
| Drift | +1 patch | backports, sin breaking |

**Acción**: bump a 16.4.6 como mantenimiento en un PR propio. El `package.json` y el lockfile los escribe `pnpm install`; ninguna skill los edita. No es urgente.

## React 19.2.x Updates

### 19.2.8 (July 21 2026 — RSC decoding performance)

- **RSC decoding performance improvement** (#37087 by @eps1lon).
  Mejora del rendimiento al decodificar React Server Components. **CryptoDuels**: beneficia los Server Components en App Router — RSC stream parsing más rápido, mejor TTFB en SSR. Sin acción: el repo ya está en `react`/`react-dom` `^19.3.1` (`apps/web/package.json`).

---

## Config real de CryptoDuels (`apps/web/next.config.mjs`)

> Verificado 2026-11-17 leyendo el archivo. Todo lo que sigue en esta sección es **referencia de release**, no estado del repo.

| Clave | Valor real | Efecto |
|---|---|---|
| `turbopack` | `{}` | Turbopack es dev **y** build default en 16 |
| `reactCompiler` | `true` | React Compiler 1.0 built-in — de ahí el veto a `useMemo`/`useCallback` en `apps/web` |
| `transpilePackages` | `['@cryptoduels/shared']` | resuelve el paquete workspace TS |
| `experimental.optimizePackageImports` | phosphor, framer-motion, tanstack-query, tanstack-table, wagmi, viem | barrel imports |
| `outputFileTracingExcludes` | `@opentelemetry/**`, `pino-opentelemetry-transport` | evita el `ENOENT` al empaquetar en Vercel |
| `webpack()` | presente | **inerte bajo Turbopack**: Next 16 aplica `webpack()` solo con `--webpack`, y los scripts de `apps/web` no pasan ese flag [verified] https://nextjs.org/docs/app/guides/upgrading/version-16 |
| `cacheComponents` | **ausente** | sin PPR, sin `'use cache'` |
| `partialPrefetching` | **ausente** | prefetch por link, no por ruta |

> Carga: `webpack()` inerte = si un bundle Web3 falla por `fs`/`net`/`lokijs`, la salida es `next build --webpack`, no editar el callback. `proxy.ts` es el dueño del CSP nonce — no duplicar headers en `next.config.mjs` (skill `security-hardening-app`).

## Config Reference (16.2+)

### Cache Components (16, stable)

> Referencia. **No activo en CryptoDuels** — ver §Config real.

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

> Referencia. **CryptoDuels no tiene ninguno de los dos flags** — es el siguiente paso de roadmap, no estado actual.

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

## Material de referencia

El contenido de profundidad de este documento vive en [`references/requirements-v16.md`](references/requirements-v16.md): Requirements (v16), Performance / DX, Breaking / Behavior Changes (high-impact), Removed / Deprecated, proxy.ts Migration (from middleware.ts), CSP + SRI Integration, Anti-patrones, Security Fixes Summary.
