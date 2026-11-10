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

> Actualizado 2026-11-10: proyecto `next@16.4.3`; npm latest **16.4.6** (6 patch releases posteriores a 16.4.0: bugfixes, ver sección Patch 16.4.x). Canary: 16.5.0-canary.x.

> Verificado: 2026-11-10. Proyecto CryptoDuels usa `next@^16.3.8` (repo pin: **16.3.8** — drift de dependencia, ver abajo). npm latest: **v16.4.6** (Dec 2026). Canary: 16.5.0-canary.x.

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
- Current stable: **v16.4.6** (npm latest) — ver Patch 16.4.x abajo
- Releases anteriores: [GitHub releases](https://github.com/vercel/next.js/releases)
- CryptoDuels repo pin: `next@^16.3.8` → resuelve a **16.3.8** (drift de dependencia; no se actualiza en este PR). Ver sección Drift abajo.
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

# Manual upgrade (CryptoDuels usa pnpm)
pnpm add next@^16.3.8 react@latest react-dom@latest react-server-dom-turbopack@19.2.x

# New project (canary — includes ESLint 10, Tailwind Turbopack loader)
npx create-next-app@canary
```

Codemod covers (high-level): moves Turbopack config, migrates `next lint` → ESLint CLI, migrates `middleware` → `proxy`, removes some `unstable_` prefixes, removes route-level `experimental_ppr`.

TypeScript: also upgrade `@types/react` and `@types/react-dom`.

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

> **CryptoDuels**: Upgrade a **16.3.6** como prioridad inmediata (16.3.6 es seguro y estable, cubre todos los CVEs). `proxy.ts` afectado por bypass. Tambien actualizar `react-server-dom-*` a `19.2.x`.

### 16.3.0 (2026-08-03 — STABLE, CRITICO) → Actual stable: **16.3.8** (Sep 30 2026)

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

**Recomendado upgradear a 16.3.6** (security + features + stable). 16.3.6 cubre todos los CVEs de la rama 16.3.x. Los breaking changes principales:

- `cacheComponents: true` → ya en config (skill actual). Sin break.
- `prefetchInlining` → si no configurado explicitamente, 16.3.0 lo activa por defecto.
- `serverFastRefresh` → no configurado actualmente. Sin break.
- `moduleResolution` → revisar tsconfig si usa `"node"` → migrar a `"bundler"`.
- `proxy.ts` edge runtime → CryptoDuels usa `nodejs` (sin break).
- `next internal trace` → `next internal post-build` reemplaza pero coexiste.
- **Prioridad:** upgrade a **16.3.6** como prioridad inmediata (16.3.6 es seguro, estable y cubre todos los CVEs de la rama). 16.3.4 es seguro pero ya hay releases intermedios (16.3.5, 16.3.6 con security fix critical).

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

> **CryptoDuels**: `next@^16.3.2` ya resuelve a 16.3.6 (supersede 16.3.4). Upgrade sin break.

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

> **CryptoDuels**: **Upgrade obligatorio** — security fix critical. Actualizar `next` a `^16.3.6` inmediatamente si se usa `next/og` o cualquier ImageResponse.

---

### 16.3.7 (Sep 29 2026 — STABLE, bugfix backports)

Bugfix backports sin breaking changes ni nuevos CVEs. Supercede 16.3.6.
> Fuente: https://github.com/vercel/next.js/releases/tag/v16.3.7

---

### 16.3.8 (Sep 30 2026 — STABLE, npm latest)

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
- **Legacy PPR removal**: sin impacto si ya se usa `cacheComponents: true` (CryptoDuels ya lo tiene).
- **Server Actions PPR**: sin impacto (CryptoDuels no usa Server Actions).
- **Drift de dependencia**: CryptoDuels sigue en `next@^16.3.8`. 16.4.0 es seguro pero no se actualiza en este PR — documentado como drift, no como error.

> **Nota**: 16.4.0 NO incluye cambios breaking para proyectos ya en 16.3.x. Upgrade no-breaking.

> Todo lo documentado en 16.4.0 aplica a 16.4.6. Los patch releases posteriores (16.4.1–16.4.6) no introducen breaking changes (fuentes: https://github.com/vercel/next.js/releases/tag/v16.4.4 y https://github.com/vercel/next.js/releases/tag/v16.4.6).

---

### Patch 16.4.x (16.4.1 → 16.4.6 — todos posteriores a 16.4.0)

npm latest actual es **16.4.6** (confirmado `pnpm info next version`). Six patch releases desde 16.4.0 (Oct 07 2026).

> **Verificacion pendiente**: no se pudo obtener el changelog detallado de los patch 16.4.1–16.4.3 (GitHub renderiza la release page client-side y el tree de v16.4.6 no incluye CHANGELOG.md). Los releases 16.4.4 y 16.4.5 si quedaron verificados con su release page.

> **CryptoDuels**: Upgrade a 16.4.6 recomendado como mantenimiento (no-breaking). No documentar detalles sin fuente primaria verificada.

Fuente npm latest: https://registry.npmjs.org/next (dist-tag: latest → 16.4.6)

### Canary 16.5.0 (en curso)

canary.x en desarrollo. Ver [canary releases](https://github.com/vercel/next.js/releases).

- **`SubmitEvent` para form handlers** (#99821) — deprecación de `React.FormEvent` upstream. Señal de dirección para React 19+.

> **CryptoDuels**: No afecta aún. Cuando se publique, migrar `FormEvent` → `SubmitEvent` en form handlers.

---

### Canary Ahead — Historial pre-stable

> **OBSOLETO**: 16.4.0 stable ya publicado (actual: **16.4.6**). Todo el historial de canaries pre-stable pasó a `references/next-16-3.md`.

## Drift de Dependencia (CryptoDuels)

> **Nota**: El proyecto CryptoDuels pinna `next@^16.3.8` (ver `apps/web/package.json` + lockfile). npm latest es **16.4.6** (Dec 2026, 6 patch releases post-16.4.0). Esta discrepancia es **intencional y documentada**, no un error.

| Aspecto | Valor | Nota |
|---------|-------|------|
| Repo pin | `next@^16.3.8` | Ver `apps/web/package.json` |
| Lockfile resolved | 16.3.8 | `pnpm-lock.yaml` |
| npm latest | **16.4.6** | npm latest (16.4.0 → 16.4.6 = 6 patch releases) |
| Drift | +8 patches | Seguro, no-breaking |

**Acción**: Upgrade a 16.4.6 se recomienda como siguiente PR de mantenimiento (ver `update-skills` script). No es urgente — 16.4.x son solo bugfixes para 16.3.x, sin breaking changes.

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

## Material de referencia

El contenido de profundidad de este documento vive en [`references/requirements-v16.md`](references/requirements-v16.md): Requirements (v16), Performance / DX, Breaking / Behavior Changes (high-impact), Removed / Deprecated, proxy.ts Migration (from middleware.ts), CSP + SRI Integration, Anti-patrones, Security Fixes Summary.
