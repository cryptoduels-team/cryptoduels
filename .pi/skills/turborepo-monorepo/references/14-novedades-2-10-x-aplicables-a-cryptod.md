# turborepo-monorepo — material de referencia

## 14. Novedades 2.10.x aplicables a CryptoDuels

> Actualizado: 2026-09-22. Turborepo `^2.10.13` recomendado (actualiza `package.json`). Latest stable: **2.11.2** (Sep 2026, via 2.10.13 patch series). Breaking changes: ninguno en la API. Internos: remove incremental task caching (#13773). Security fixes: js-yaml RCE (GHSA-5p4m-2wfm-xmqj), Windows PID reuse, output path traversal, tar CVE-2026-73566.

### 14.0 Deprecations y Breaking (preparar 3.0)

| # | Cambio | Impacto en CryptoDuels | Fuente |
|---|--------|------------------------|--------|
| 14.0.1 | `turbo scan` **deprecated** | No usar en CI ni scripts. Reemplazar por `turbo query affected` (§8, §13.4). | [PR #13376](https://github.com/vercel/turborepo/pull/13376) |
| 14.0.2 | `turbo-ignore` **deprecated** → `turbo query affected` | Si se usa `turbo-ignore` en scripts, migrar a `turbo query affected --json`. | [PR #13376](https://github.com/vercel/turborepo/pull/13376) |
| 14.0.3 | `daemon` option **removed** en 3.0 (deprecated en 2.x) | El daemon corre por defecto siempre en 2.x. Remover cualquier config `daemon: false` en `turbo.json` antes del upgrade a 3.0. | [PR #13538](https://github.com/vercel/turborepo/pull/13538) |
| 14.0.4 | `globalDependencies` → `global.inputs` (future flag `globalConfiguration`) | En 3.0, `globalDependencies` sera reemplazado. Mientras tanto, usar `inputs` por-task con `$TURBO_ROOT$` (§13.2) es la via preferida. | [PR #13446](https://github.com/vercel/turborepo/pull/13446) |
| 14.0.5 | `--parallel` deprecated → `--persistent` o concurrente por defecto | CryptoDuels ya migro de `--parallel` a `--persistent` en scripts. | [Docs](https://turbo.build/docs/command-line-reference/turbo-run#--no-parallel) |
| 14.0.6 | `--no-cache` deprecated → `--cache=false` | Si scripts CI usan `--no-cache`, migrar a `--cache=false` o `--cache local:,remote:rw`. | [Docs](https://turbo.build/docs/reference/command-line-reference#--cache) |
| 14.0.7 | `--remote-only` deprecated → `--cache local:,remote:rw` | Migrar si se usa `--remote-only` explcitamente. | [Docs](https://turbo.build/docs/reference/command-line-reference#--cache) |
| 14.0.8 | `--graph .png/.jpg/.pdf/.json` deprecated → .svg/.html/.mermaid/.dot | No aplica actualmente — no se usa `--graph` en CryptoDuels. | [PR #13595](https://github.com/vercel/turborepo/pull/13595) |

### 14.1 v2.10.8 — Jul 31, 2026

| # | Feature | Fuente | Impacto CryptoDuels |
|---|---------|--------|---------------------|
| 14.1.1 | **`gitdir` resolution for linked worktrees** | [Release v2.10.8](https://github.com/vercel/turborepo/releases/tag/v2.10.8) | **CRITICO** — CryptoDuels usa Git worktrees via Orca CLI (`/worktree`). Turbo ya resuelve correctamente la ruta git en linked worktrees, evitando errores de cache en worktrees secundarios. Beneficio automatico con `^2.10.8`. |
| 14.1.2 | Massive package knowledge refactor (internal) | [Release v2.10.8](https://github.com/vercel/turborepo/releases/tag/v2.10.8) | Performance interna — mejora time-to-first-task en todos los worktrees. Beneficio automatico. |

### 14.2 Performance y Caching

| # | Feature | Fuente | Cuando aplicarlo en CryptoDuels |
|---|---------|--------|--------------------------------|
| 14.2.1 | `perf: Evaluate simple include globs without wax compilation` | [PR #13285](https://github.com/vercel/turborepo/pull/13285) | Mejora performance en builds incrementales con globs simples como `.next/**`, `dist/**`. CryptoDuels ya los usa — no requiere config nueva, beneficio automatico. |
| 14.2.2 | Report incremental cache reuse in run summary | [PR #13327](https://github.com/vercel/turborepo/pull/13327) | Mejora observabilidad — ver en terminal cuando tasks usan cache incremental vs build fresh. Util para debugging de CI y Railway builds. |
| 14.2.3 | **Command Overrides** — `command` field en tasks | [PR #13315](https://github.com/vercel/turborepo/pull/13315), [PR #13313](https://github.com/vercel/turborepo/pull/13313) | Permite override de comando por workspace sin copiar pipeline completo. Ej: `apps/web/turbo.json` puede tener `"build": { "command": "next build", "outputs": [...] }` sin repetir `dependsOn`. **Aplicable SI** — reduce duplicacion de config en CryptoDuels. |
| 14.2.4 | `fix: Keep pnpm patches with version range keys during prune` | [PR #13307](https://github.com/vercel/turborepo/pull/13307) | Si CryptoDuels usa `pnpm.overrides` con ranges y hace `turbo prune` para Docker, los patches se preservan correctamente. |
| 14.2.5 | `fix: Preserve watch rerun semantics for task inputs` | [PR #13351](https://github.com/vercel/turborepo/pull/13351) | Fix de watch mode — si CryptoDuels usa `turbo run dev --watch`, las reruns ahora respetan inputs correctamente. |
| 14.2.6 | `fix: Allow outputs outside package roots` | [PR #13342](https://github.com/vercel/turborepo/pull/13342) | Permite outputs en rutas fuera del package root (ej. outputs en `dist/` desde workspace root). **Aplicable SI** si se centralizan outputs de contratos. |
| 14.2.7 | `fix: Resolve output path traversal` (security) | [PR #13290](https://github.com/vercel/turborepo/pull/13290) | Security fix — protege contra path traversal en `outputs`. Ya protegido en `^2.10.8`. |
| 14.2.8 | **Deferred input hashing** (`mode: "jit"`, `dependencyOutputs`) | [PR #13835](https://github.com/vercel/turborepo/pull/13835) | Evalua `inputs` con lazy resolution, reduciendo hash churn cuando outputs de tareas cambian frecuentemente. CryptoDuels se beneficia automaticamente sin config explicita. |
| 14.2.9 | **Cache auto-eviction** (`cacheMaxAge`, `cacheMaxSize`) | [Docs](https://turbo.build/repo/docs/reference/command-line-reference#--cache-max-age) | `cacheMaxAge` (default 30 dias) y `cacheMaxSize` (default 5GB) gestionan auto-eviccion. No requiere config en CryptoDuels — valores default son apropiados. |
| 14.2.10 | **`--affected` + `--filter` combinables** (interseccion) | [Docs](https://turbo.build/repo/docs/reference/command-line-reference#--filter) | `--affected` y `--filter` combinados en un solo command producen la interseccion de paquetes. Ej: `turbo run build --affected --filter=web --filter=worker`. Ver §8. |
| 14.2.11 | **Experimental OTEL observability** | [Docs](https://turbo.build/docs/reference/observability) | OpenTelemetry experimental via `futureFlags.experimentalObservability` — envia metrics a Datadog/Prometheus. **NO activar en produccion** — feature experimental. CryptoDuels no usa observabilidad externa. |
| 14.2.12 | **`global.inputs`** reemplaza `globalDependencies` | [PR #13446](https://github.com/vercel/turborepo/pull/13446) | Future flag `globalConfiguration` activa el nuevo formato. `global.inputs` es mas granular que `globalDependencies`. CryptoDuels deberia migrar a `inputs` por-task con `$TURBO_ROOT$` (§13.2). |

### 14.3 v2.10.9 — Aug 7, 2026

| # | Feature | Fuente | Impacto CryptoDuels |
|---|---------|--------|---------------------|
| 14.3.1 | **Performance: massive pnpm lockfile rewrite** | [PRs #13648, #13649, #13647, #13641, #13633, #13634, #13646, #13635, #13640, #13642, #13643, #13645](https://github.com/vercel/turborepo/pulls?utf8=✓&q=is%3Apr+label%3Alockfile+sort%3Acomments-desc) | **CRITICO** — Reescritura completa del parser de lockfiles pnpm: field-name scalars, resolution fingerprinting paralelo, shared closures DP, indexacion por nombre. CryptoDuels con `pnpm@12.1.0` se beneficia directamente — lockfile parsing significativamente mas rapido en CI y local. Beneficio automatico con `^2.10.9`. |
| 14.3.2 | `perf: Walk literal-prefix tree globs without wax compilation` | [PR #13522](https://github.com/vercel/turborepo/pull/13522) | Mejora performance en tree globs con prefijo literal (ej. `.next/**`). CryptoDuels usa patrones como `.next/**`, `dist/**`, `artifacts/**`. **Ya documentado en §14.2.1** — este PR se incluyo oficialmente en v2.10.9 pero se menciono antes como v2.10.8. Clarificacion, no cambio de impacto. |
| 14.3.3 | **`devEngines.packageManager.version` acepta semver ranges** | [PR #13623](https://github.com/vercel/turborepo/pull/13623) | `turbo.json` ahora acepta semver ranges como `"^12.1.0"` en `devEngines.packageManager.version`. CryptoDuels tiene `"packageManager": "pnpm@12.1.0"` exacto en root package.json — este fix permite usar ranges en futuras migraciones de pnpm. |
| 14.3.4 | **`--affected` + `--filter` composable (interseccion real)** | [PR #13656](https://github.com/vercel/turborepo/pull/13656) | Fix que asegura que `turbo run build --affected --filter=web` produce la interseccion correcta de paquetes afectados EN git Y coincidentes con el filter. **Ya documentado en §14.2.10** — este commit fix fue el que habilito la feature. Impacto directo en CI de CryptoDuels. |
| 14.3.5 | **Worktree cache path isolation** | [PR #13657](https://github.com/vercel/turborepo/pull/13657) | Documentacion explicita del aislamiento de cache por worktree. CryptoDuels usa Git worktrees via Orca CLI — los caches de cada worktree se aíslan correctamente, no comparten datos erroneamente. Beneficio automatico. |
| 14.3.6 | **Affected package invalidation reasons** | [PR #13594](https://github.com/vercel/turborepo/pull/13594) | Documentacion oficial de por que paquetes son invalidados en `--affected`. Util para debugging cuando `--affected` no detecta cambios esperados en CI. Complementa §8 y §13.4 (`turbo query affected`). |
| 14.3.7 | `fix: Invalidate only when Git ignore sources change` | [PR #13632](https://github.com/vercel/turborepo/pull/13632) | Fix: .gitignore ya no invalida cache innecesariamente en cambios de source. Beneficio automatico — menor cache churn en CryptoDuels. |
| 14.3.8 | `fix: Prevent Windows process cleanup PID reuse` | [PR #13695](https://github.com/vercel/turborepo/pull/13695) | Security fix para Windows — previene reutilizacion de PIDs tras cleanup de procesos Turbo. CryptoDuels se ejecuta en Windows (workstation) — ya protegido con `^2.10.9`. |

### 14.4 v2.10.10 — Aug 14, 2026

| # | Feature | Fuente | Impacto CryptoDuels |
|---|---------|--------|---------------------|
| 14.4.1 | **Security: upgrade js-yaml 4.3.1** (RCE fix GHSA-5p4m-2wfm-xmqj) | [PR #13704](https://github.com/vercel/turborepo/pull/13704) | **CRITICO** — js-yaml era vulnerable a RCE via malicious YAML. Turborepo pasa el upgrade internamente a todas las dependencias. CryptoDuels ya protegido con `^2.10.10`. |
| 14.4.2 | (duplicate) Windows PID reuse fix | [PR #13695](https://github.com/vercel/turborepo/pull/13695) | DUPLICADO de §14.3.8 — ya documentado en v2.10.9. Conservado para historico. |
| 14.4.3 | Upgrade brace-expansion a 5.0.9 | [Release v2.10.10](https://github.com/vercel/turborepo/releases/tag/v2.10.10) | Internal dependency update — mejora cobertura de patrones de glob. CryptoDuels no toca estos paths — beneficio automatico. |

> Features de v2.10.10 que **NO aplican a CryptoDuels**: nub.lock file support ([PR #13699](https://github.com/vercel/turborepo/pull/13699) — formato de lockfile experimental, no usamos), Cache native uv tool tasks ([PR #13743](https://github.com/vercel/turborepo/pull/13743) — Python-only), Pytest task discovery ([PR #13720](https://github.com/vercel/turborepo/pull/13720) — Python-only). Estas features no afectan el stack pnpm/TypeScript de CryptoDuels.

### 14.5 v2.10.11 — Sep 2, 2026 (stable)

| # | Feature | Fuente | Impacto CryptoDuels |
|---|---------|--------|---------------------|
| 14.5.1 | **Respect gitignore without git metadata** | [PR #13756](https://github.com/vercel/turborepo/pull/13756) | **CRITICO** — Turbo ahora respeta .gitignore para hash computation sin necesitar metadata git. CryptoDuels usa Git worktrees via Orca CLI — los worktrees tienen .git files que apuntan al main repo, lo que podia causar hash mismatch. Este fix elimina esa fuente de cache misses. Beneficio directo y automatico. |
| 14.5.2 | **Tolerate transient input files** | [PR #13734](https://github.com/vercel/turborepo/pull/13734) | Fix que reduce falsos cache misses por archivos temporales/transitorios (lockfiles escribindose, .next creandose durante build). CryptoDuels con builds de Next.js se beneficia directamente — menor cache churn en CI y Railway builds. Beneficio automatico con `^2.10.11`. |

**Highlight 2.10.11**: Ambos fixes benefician directamente a CryptoDuels con worktrees (Orca CLI). El gitignore fix (#14.5.1) es particularmente importante — los worktrees de Git tienen .git como archivo que apunta al repo padre, lo cual podia hacer que Turbo calculase hashes erroneos y invalidase cache innecesariamente. `^2.10.11` es ahora la version minima recomendada.

### 14.6 v2.10.12 — Aug 25, 2026 (latest)

| # | Feature | Fuente | Impacto CryptoDuels |
|---|---------|--------|---------------------|
| 14.6.1 | **Run pnpm directly on Windows** | [PR #13843](https://github.com/vercel/turborepo/pull/13843) | **CRITICO** — Turbo ejecuta pnpm directamente en Windows sin `npx`. CryptoDuels en Windows (workstation) — elimina overhead de npx resolution. Beneficio automatico con `^2.10.12`. |
| 14.6.2 | **Include virtual tasks in affected query** | [PR #13805](https://github.com/vercel/turborepo/pull/13805) | Mejora `--affected` para tasks virtuales. Beneficio futuro si se usan tasks basadas en file glob. |
| 14.6.3 | **Remove incremental task caching** (internal) | [PR #13773](https://github.com/vercel/turborepo/pull/13773) | Breaking interno sin impacto observable en API. CryptoDuels no requiere cambios. |

**Highlight v2.10.12**: Windows pnpm execution (#14.6.1) elimina el overhead de `npx turbo` en la workstation Windows. **Actualizar a `^2.10.12` en root `package.json` era la version minima, ahora superado por `^2.10.13`.**

## 14.7 v2.10.13 — Sep 14, 2026

| # | Feature | Fuente | Impacto CryptoDuels |
|---|---------|--------|---------------------|
| 14.7.1 | **Massive performance improvements** (binary search, compiled matchers, dense membership, batch queries) | [Release v2.10.13](https://github.com/vercel/turborepo/releases/tag/v2.10.13) | **CRITICO** — 30+ PRs de performance: binary search, compiled matchers, dense membership, batch queries, lockfile parsing. CryptoDuels se beneficia automaticamente en cada `turbo run` command — time-to-first-task menor. Beneficio sin configuracion. |
| 14.7.2 | **Preserve task metadata for command overrides** | [PR #13915](https://github.com/vercel/turborepo/pull/13915) | Fix: task metadata se preserva correctamente cuando se usa `command` field en workspace-level turbo.json. **Aplicable SI** — CryptoDuels usa Command Overrides (§13.3). |
| 14.7.3 | **Bound memory usage for streamed task output** | [PR #13908](https://github.com/vercel/turborepo/pull/13908) | Prevencion de memory leaks cuando tasks generan output extenso. Proteccion automatica para Next.js builds grandes. |
| 14.7.4 | **Add NEXT_DEPLOYMENT_ID to Next.js framework inference** | [PR #14065](https://github.com/vercel/turborepo/pull/14065) | Turbo ahora detecta y pasa `NEXT_DEPLOYMENT_ID` automaticamente en framework inference. CryptoDuels con Next.js se beneficia. |
| 14.7.5 | **Fast-path numeric package manager versions** | [PR #13973](https://github.com/vercel/turborepo/pull/13973) | Optimizacion para parsing de versiones de package manager numericas (ej. `pnpm@12.1.0`). CryptoDuels con pnpm 12 se beneficia. |
| 14.7.6 | **Upgrade repository to pnpm 12** | [PR #13879](https://github.com/vercel/turborepo/pull/13879) | Turborepo official upgrades su propio tooling a pnpm 12. Confirma compatibilidad con pnpm 12 — CryptoDuels ya usa pnpm 12. |
| 14.7.7 | **Pass through LOCALAPPDATA by default** | [PR #14056](https://github.com/vercel/turborepo/pull/14056) | Windows: `LOCALAPPDATA` se pasa por defecto a los procesos de Turbo. CryptoDuels en Windows — herramientas de Node pueden depender de esta variable. |
| 14.7.8 | **Support pnpm 6 single-package lockfiles** | [PR #13928](https://github.com/vercel/turborepo/pull/13928) | Fix backward compatibility con lockfiles antiguos de pnpm 6. CryptoDuels no usa pnpm 6 pero asegura migraciones. |
| 14.7.9 | **Bump tar to 7.5.22** (CVE-2026-73566) | [PR #13911](https://github.com/vercel/turborepo/pull/13911) | Security fix para tar dependency. CryptoDuels protegido con `^2.10.13`. |

> **Highlight v2.10.13**: La mayoria son **performance interna** — binary search, compiled matchers, dense membership, batch queries. CryptoDuels se beneficia automaticamente en cada `turbo run` sin configuracion. El fix de task metadata (§14.7.2) es el unico cambio observable directamente. **`^2.10.13` es la version minima recomendada para CryptoDuels.**

### 14.8 v2.10.11-canary.4 — Aug 16, 2026

| # | Feature | Fuente | Impacto CryptoDuels |
|---|---------|--------|---------------------|
| 14.7.1 | Canary release — internal refactors | [Release v2.10.11-canary.4](https://github.com/vercel/turborepo/releases/tag/v2.10.11-canary.4) | Release de canaries para testear cambios de 2.10.11. No es stable — CryptoDuels no debe migrar hasta release final. |

**Highlight 2.10.x**: v2.10.9 es principalmente un release de performance — la reescritura del parser de lockfiles pnpm (v2.10.9 §14.3.1) es la feature mas significativa y beneficia directamente a CryptoDuels con `pnpm@12.1.0`. **v2.10.10** es un security release — js-yaml RCE (v2.10.10 §14.4.1) motiva la actualizacion. **v2.10.11** trae fixes criticos para worktrees de Git (v2.10.11 §14.5.1). **v2.10.12** Windows pnpm execution (v2.10.12 §14.6.1). **v2.10.13** es la version minima recomendada — 30+ PRs de performance interna (v2.10.13 §14.7.1) que benefician a CryptoDuels automaticamente. Las deprecations de §14.0 siguen vigentes para preparar 3.0.

## 15. Anti-Patterns

| Anti-Pattern | Problem | Fix |
|-------------|---------|-----|
| Barrel imports from `packages/shared` | Loads entire package, breaks tree-shaking | Import from specific source file |
| Missing `dependsOn: ["^build"]` in app tasks | Shared package not built before app | Always declare upstream deps |
| `"cache": true` on `dev` tasks | Dev server cached, never re-runs | `"cache": false, "persistent": true` |
| No `--filter` in Railway build | Builds all packages including contracts | `--filter=worker` |
| Missing `--env-mode=loose` on Railway | Build fails — undeclared env vars | Add to Railway build command |
| `fetch-depth: 1` in CI + `--affected` | Change detection broken, all packages run | `fetch-depth: 0` |
| Barrel `index.ts` re-exporting everything | Forces full rebuild on any change | Direct file imports only |
| `outputs` missing `.next/**` | Next.js build not cached | Always include build output dirs |
| Including `.next/cache/**` in outputs | Cache artifact is huge | Exclude with `!.next/cache/**` |
| Committing `.turbo/` directory | Local cache in git history | Add to `.gitignore` |
| Hardcoding `"pipeline"` key (v1 API) | Deprecated in Turborepo v2 | Use `"tasks"` key |
| No `globalDependencies` for tsconfig | tsconfig changes miss cache | Usa `$TURBO_ROOT$` en `inputs` por-task (§13.2) — `globalDependencies` esta deprecated, sera reemplazado por `global.inputs` en 3.0 |

## 16. Reference Map

| Topic | Skill / Doc |
|-------|-------------|
| Railway deploy setup | `.pi/skills/railway-general-knowledge` |
| GitHub Actions CI patterns | `.pi/skills/github-actions-templates` |
| Deploy strategies (Vercel/Railway split) | `.pi/skills/deployment-strategies` |
| Full config examples | `references/turbo-config-examples.md` |
| Novedades 2.9 (microsyntax, query, etc.) | `references/turbo-2-9-features.md` |
| `turbo prune` + Docker deploy | `references/turbo-prune-deployment.md` |
| 3.0 migration guide (deprecations, global.inputs, daemon removal) | https://turbo.build/repo/docs/reference/command-line-reference |
| Turborepo official docs | https://turbo.build/repo/docs |
