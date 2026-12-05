---
name: railway-general-knowledge
description: >-
  Railway platform general knowledge — project setup, service configuration, Turborepo
  monorepo builds, persistent WebSocket workers, environment variables, custom domains,
  CLI operations, GitHub integration, volumes, scaling, health checks, networking,
  logs, and troubleshooting. Covers Infrastructure as Code (.railway/railway.ts, GA) and
  the Config as Code cutoff (2027-01-01), plus the Oct-2026 security incident and the
  credential-rotation procedure.
  Triggers on Railway, railway, deploy worker, persistent WebSocket, railway up,
  railway link, railway service, railway domain, railway logs, railway variables,
  railway config plan, railway config apply, .railway/railway.ts, IaC drift,
  credential rotation, workspace token.
trigger: "cuando se deploya a Railway o se configura el worker backend"
scope: root
auto_invoke:
  - "Deploying apps/worker/ to Railway"
  - "Configuring Railway services or networking"
  - "Setting up Railway CLI or GitHub integration"
  - "Troubleshooting Railway deployments or logs"
  - "Editing .railway/railway.ts or gating IaC drift in CI"
  - "Rotating Railway credentials after the Oct-2026 incident"
allowed-tools: Read Edit Write Glob Grep Bash
metadata:
  filePattern:
    - "**/railway.toml"
    - "**/railway.json"
    - "**/.railway/railway.ts"
    - "**/Procfile"
    - "**/nixpacks.toml"
  bashPattern:
    - "railway"
    - "railway up"
    - "railway config"
    - "railway deploy"
    - "railway link"
    - "railway logs"
  priority: 85
verified: 2026-12-01
---

> Verificado: 2026-12-01. CLI `@railway/cli` latest **5.77.1** (30-nov-2026) [fuente: https://github.com/railwayapp/cli/releases]; SDK `railway` (IaC) latest **3.17.0** (2026-11-13) [fuente: https://registry.npmjs.org/railway] — el repo pinnea `^3.16.0` (el CLI es global, no devDep). Railpack 0.39.0 (2026-09-03).
>
> **Delta oct–dic 2026 (leer antes de tocar infra):**
> - **Config as Code (`railway.json` / `railway.toml`) está DEPRECADO**, hard cutoff oficial **2027-01-01** (NO el 2026-12-01 que circuló antes). IaC `.railway/railway.ts` es GA y es lo que usa este repo. Railway **no lee `.railway/` durante el deploy**: se aplica con `railway config apply` o la Action `railwayapp/config@v1` — un `git push` no propaga infraestructura. [fuente: https://docs.railway.com/infrastructure-as-code]
> - **Migración guiada (repos con legacy CaC)**: `railway config migrate` (+ `cutover` / `undo` / `status`); `railway config plan` rechaza servicios que tengan un Config File path sin cutover; no borrar `railway.json` del repo antes del cutover. Este repo ya está cortado a IaC (sin `railway.json`/`railway.toml`): nada pendiente. [fuente: https://docs.railway.com/infrastructure-as-code] [fuente: https://github.com/railwayapp/cli/releases]
> - **CLI v5.77.1** (30-nov-2026) es la latest; actualizar con `railway upgrade` antes de tocar `railway config *`. [fuente: https://github.com/railwayapp/cli/releases]
> - **Incidente de seguridad 21-oct-2026**: hasta 1.85% de los workspaces (~100k) tuvieron variables de entorno expuestas cifradas y un subconjunto descifrado; **todos los API/project tokens se invalidaron el 21-oct 20:19 UTC**; target principal: claves de AI providers (~$740k en fraude). Builds restaurados el 22-oct con nueva infra de aislamiento por VM (doble capa). Recomendación oficial: revocar y reemplazar las credenciales guardadas en Railway antes del 21-oct y quitar acceso público a las bases de datos. Procedimiento en **§7a**. [fuente: https://blog.railway.com/p/preliminary-report-october-security-incident] [fuente: https://blog.railway.com/p/incident-report-october-security-incident]
> - **Reporte FINAL del incidente (10-nov-2026)**: los commits empujados **20-oct 17:03 → 22-oct 22:49 UTC no se desplegaron** en la plataforma; hay que re-deployar y recrear las credenciales de CLI/CI. Verificar si `main` tiene commits en esa ventana. [fuente: https://blog.railway.com/p/incident-report-october-security-incident] [fuente: https://blog.railway.com/p/security-disclosure-recommendation-recover-failing-deploys]
> - **Rotación de credenciales (30-oct y 5-nov-2026)**: regenerar la password de una DB **solo** redeploya automáticamente a los servicios que la referencian por variable de Railway; con valor literal (`preserve()` en IaC) hay que actualizar y redeployar a mano. [fuente: https://railway.com/changelog/2026-10-30-automatic-security-updates] [fuente: https://railway.com/changelog/2026-11-06-workspace-token-management]
> - **Workspace tokens (5-nov-2026)**: los admins ven y revocan **todos** los tokens del workspace, no solo los propios. Requiere rotar el `RAILWAY_TOKEN` de CI tras el incidente. [fuente: https://railway.com/changelog/2026-11-06-workspace-token-management]
> - **CLI**: `railway config migrate` (migración guiada, 16-oct), `railway cron`, `railway trace`, `railway upgrade`. [fuente: https://railway.com/changelog/2026-10-16-activity-feed-filters]
> **Railpack 0.39.0** (latest, 2026-09-03) — Fix crash TanStack Start Nitro + dependency section warning. [fuente: https://github.com/railwayapp/railpack/releases/tag/v0.39.0]
> **Railpack 0.38.0 (BREAKING)** — pnpm se instala via Mise en vez de Corepack. `devEngines` en package.json tiene precedencia sobre `engines`, `.nvmrc` y lockfiles para resolucion de Node.js y pnpm. [fuente: https://github.com/railwayapp/railpack/releases/tag/v0.38.0]
> **Railpack 0.37.1** — Debian 13 (trixie), GCC 14, `RAILPACK_DISABLE_CACHES` via `--env`. [PR #696](https://github.com/railwayapp/railpack/pull/696) [PR #698](https://github.com/railwayapp/railpack/pull/698) [PR #705](https://github.com/railwayapp/railpack/pull/705)
> **Vercel v58.0.0** (latest, 2026-07-27) — breaking: `VERCEL_TOML_CONFIG_ENABLED` feature flag removido, `vercel.toml` always enabled. See Vercel Delta section.
>
> **Delta septiembre 2026 (Railpack 0.38–0.39, CLI 5.49→5.59)** — see Railpack + CLI sections below.
> **Delta septiembre 2026 (Platform)** — Postgres CLI + major version upgrades, Sandboxes GA, MySQL HA, Feature Flags. See Platform Updates §9a.
> **Delta agosto 2026 (Railpack 0.37.x)** — see Railpack section below.
> **Delta agosto 2026 (Platform)** — see Platform Updates section below.
> **Delta julho 2026 (Vercel v58.0.0)** — see Vercel section below.
>
> Delta mayo 2026 (refresh trimestral deep):
> - **ioredis `family: 0` OBLIGATORIO** — sin este flag el worker no conecta a Redis via `redis.railway.internal`. DNS privado tarda ~3s al arrancar: retry/backoff en startup. Ver Gotchas + `references/troubleshooting.md`.
> - **Redis template oficial desactualizado** — Railway official Redis = v7.x. Para Redis 8 + HGETEX (cross-ref `redis-patterns` Q2): usar community-maintained (8.6.1) o Redis Stack (8.2.1).
> - **`rootDirectory` rompe pnpm** — Railway cae a npm si rootDirectory apunta a subdirectorio (lock file esta en raiz). NUNCA en shared monorepo.
> - **Build/start del worker** — el build es `tsup` dentro de `apps/worker/Dockerfile` (builder `DOCKERFILE`); el start que Railway ejecuta es `node --import ./apps/worker/dist/otel-bootstrap.js apps/worker/dist/index.js`, declarado en `start` del IaC y **no** en el CMD del Dockerfile. **Region** = Pro-only; Hobby = US West.
>
> Delta abril 2026 integrado: #0284 Skip Rebuilds, #0286 Remote MCP+Agent CLI, #0287 IPv6 outbound; Q1 2026: Series B, Railpack default, Locomotive log drain, dashboard nuevo. Riesgo reliability: incident 20-nov-2025 — worker idempotente + on-chain recovery.

# Railway General Knowledge

## 1. Deploy Pipeline

```
Git push → Railway detects change → build (Railpack | Dockerfile) → Health check → Swap (zero-downtime) → Live
                                          ↓ (if build fails)
                                    Previous deploy stays active
```

Build system auto-detects language/framework. El builder se declara en `.railway/railway.ts`
(ver §3); `railway.toml` / `railway.json` solo siguen leyéndose para servicios legacy hasta el
**2027-01-01**.

```
Railway NO aplica .railway/railway.ts en el deploy:
  git push ──► build ──► deploy          (runtime)
  railway config plan/apply  ──► infraestructura (servicios, variables, dominios, réplicas)
```

Esa separación es la trampa operativa del modelo nuevo: un cambio en `.railway/railway.ts`
mergeado a `main` no existe en producción hasta que se aplica. El gate local/CI del repo
(`node scripts/check-railway-iac.mjs`, en `.github/workflows/hooks.yml`) valida los
invariantes del archivo —ver `references/iac-sdk.md` §5— pero no lo aplica.

> **Nixpacks is deprecated** — new services default to Railpack. Existing Nixpacks services keep working but receive no new features. Migrate by setting `builder: 'RAILPACK'` in `.railway/railway.ts` (el equivalente en Config as Code, `"builder": "RAILPACK"` en `railway.json`, deja de leerse el 2027-01-01).

---

## 2. Prerequisites

| Item | Detail |
|------|--------|
| CLI | `npm i -g @railway/cli` (latest 5.77.1) o `brew install railway`; actualizar con `railway upgrade` |
| SDK de IaC | `railway` en `devDependencies` del repo (`^3.16.0`) — requerido para `railway config plan/apply` sobre `.railway/railway.ts` |
| Account | `railway login` (browser OAuth) |
| Project token | `RAILWAY_TOKEN` (scoped a **un entorno**, el que necesita el gate de drift en CI) |
| Account token | `RAILWAY_API_TOKEN` (account-scoped, broader access) |
| Workspace token | Revisable/revocable por admins en Workspace Settings → Tokens desde el 5-nov-2026 [fuente: https://railway.com/changelog/2026-11-06-workspace-token-management] |
| GitHub linked | Required for auto-deploy; connect in dashboard Settings |

---

## 3. Project Setup

```bash
railway login          # Authenticate
railway init           # Create new project (or link existing)
railway link           # Link local dir to existing project
railway status         # Show linked project/environment/service
```

### Infrastructure as Code — `.railway/railway.ts` (GA, el modelo actual)

El estado deseado del proyecto Railway se declara en un archivo TypeScript versionado y se
aplica con el CLI. Detalle completo (DSL, comandos, flags de CI, partials) en
[`references/iac-sdk.md`](references/iac-sdk.md).

```bash
railway link                 # proyecto + entorno sobre el que se planifica
railway config pull          # importar el estado actual (secretos → preserve())
railway config plan          # preview; --detailed-exit-code para gatear drift en CI
railway config apply --yes   # aplicar tras confirmar; destructivo exige --confirm-destructive
railway config migrate status  # si aún hay servicios en Config as Code
```

Reglas duras del modelo (documentadas, no interpretación):

- Un servicio **no** puede estar gestionado por Config as Code y por IaC a la vez.
- **Un solo archivo de autoría** por entorno (`.ts`, `.py` o `.go`).
- Los servicios nuevos no pueden optar a Config as Code; los archivos existentes
  **dejan de leerse el 2027-01-01**.
- `preserve()` significa "mantén el valor que ya está en Railway": el archivo nunca
  contiene el secreto. Es la forma correcta de declarar los secretos del worker.

### `railway.toml` / `railway.json` — DEPRECADO (legacy, cutoff 2027-01-01)

Solo relevante para servicios todavía en Config as Code. Si un servicio está en este
sistema, `railway config plan` se detiene y dice qué servicio migrar antes de que
`.railway/railway.ts` pueda gestionarlo.

| Field | Type | Description |
|-------|------|-------------|
| `$schema` | string | JSON schema URL for IDE completion |
| `[build]` | section | Build configuration |
| `build.builder` | string | `RAILPACK` (default), `DOCKERFILE`, `NIXPACKS` (deprecated) |
| `build.buildCommand` | string | Override default build command |
| `build.watchPatterns` | string[] | File globs that trigger rebuilds |
| `build.nixpacksPlan` | string | Path to custom Nixpacks plan (deprecated) |
| `[deploy]` | section | Runtime/deploy configuration |
| `deploy.startCommand` | string | Override start command |
| `deploy.healthcheckPath` | string | HTTP path for health check |
| `deploy.healthcheckTimeout` | int | Seconds before health check fails (default 300) |
| `deploy.restartPolicyType` | string | `ON_FAILURE`, `ALWAYS`, `NEVER` |
| `deploy.restartPolicyMaxRetries` | int | Max retries for `ON_FAILURE` (default 10) |
| `deploy.numReplicas` | int | Replica count |
| `deploy.drainingSeconds` | int | Grace period for in-flight connections on shutdown |
| `deploy.sleepApplication` | bool | Enable scale-to-zero (NOT for WS workers) |
| `deploy.multiRegionConfig` | object | Multi-region replica distribution |
| `[environments.NAME]` | section | Per-environment overrides (e.g., `environments.pr`) |

> Note: Railway always uses a Dockerfile if one is found, regardless of builder setting.
> En IaC, el builder se declara explícitamente en el bloque `build` del servicio
> (este repo usa `builder: 'DOCKERFILE'` con `dockerfilePath: 'apps/worker/Dockerfile'`).
> Claves equivalentes en el shape IaC: `healthcheck` (no `healthcheckPath`),
> `healthcheckTimeout`, `replicas`, `start`, `preDeploy`. `drainingSeconds`,
> `restartPolicyType`, `watchPatterns`, `sleepApplication` y `multiRegionConfig` **no
> aparecen** en la reference de IaC y el repo los usa igualmente: verificar con
> `railway config plan`, no asumirlos. [fuente: https://docs.railway.com/infrastructure-as-code/reference]

---

## 4. Railpack — Build System (Default)

Railpack replaced Nixpacks as Railway's default builder. Go-based, uses BuildKit directly.
**En este repo el builder del worker es `DOCKERFILE`** (la imagen debe llevar el binario Stockfish),
así que lo de abajo aplica a cualquier servicio que sí use Railpack — no al worker actual.

| Feature | Railpack | Nixpacks (deprecated) |
|---------|----------|-----------------------|
| Status | Active default | Deprecated, maintenance only |
| Image size | 38–77% smaller than Nixpacks | Large (single `/nix/store` layer) |
| Caching | BuildKit-powered, sharable across environments | Limited |
| Versioning | Granular (major.minor.patch) | Approximate |
| Config file | `railpack.json` | `nixpacks.toml` |
| Node default | lts (was Node 22) | Varies |

**Latest: Railpack 0.39.0** (2026-09-03). Full changelog: https://github.com/railwayapp/railpack/releases

### Migrate existing service to Railpack

```json
// railway.json
{
  "build": {
    "builder": "RAILPACK"
  }
}
```

Or update in Railway dashboard → Service Settings → Builder.

### Set Node version (Railpack)

Railpack reads `.nvmrc` or `engines.node` in `package.json`:

```json
// package.json
{
  "engines": { "node": "22.x" }
}
```

Or create `.nvmrc`:
```
22
```

### Railpack Changelog (v0.28.0 → v0.39.0)

**v0.39.0 (2026-09-03)** — patch fixes:
- **TanStack Start Nitro crash fix** — resolves build crash for TanStack Start apps using Nitro. [fuente: https://github.com/railwayapp/railpack/releases/tag/v0.39.0]
- **Dependency section warning fix** — suppresses spurious warning about dependency section in railpack.json. [fuente: https://github.com/railwayapp/railpack/releases/tag/v0.39.0]
- **Impact on CryptoDuels**: None — Next.js app, not TanStack Start. No migration needed.

**v0.38.0 (2026-09-01)** — **BREAKING** for pnpm builds:
- **pnpm installed via Mise instead of Corepack** — pnpm is now resolved through Mise version manager. Corepack is no longer used. [fuente: https://github.com/railwayapp/railpack/releases/tag/v0.38.0]
- **`devEngines` in package.json takes precedence over `engines`, `.nvmrc`, and lockfiles** for Node.js and pnpm version resolution. If your package.json has a `devEngines` section, it will override all other version pinning methods. [fuente: https://github.com/railwayapp/railpack/releases/tag/v0.38.0]
- **Impact on CryptoDuels**: **CRITICAL** — the monorepo root package.json must NOT have a `devEngines` section that conflicts with `.nvmrc` or `engines.node`. If `devEngines` exists, it wins. Verify that `devEngines.pnpm` and `devEngines.node` are either absent or match the desired versions. Current CryptoDuels pins `engines.node >= 22` — this still works UNLESS a `devEngines` block overrides it. No code change needed if `devEngines` is absent.

**v0.36.4 (2026-08-12)** — patch releases (0.36.1→0.36.3):
- **RAILPACK_BUILT_AT runtime env var** — exposes the timestamp the image was built. [PR #680](https://github.com/railwayapp/railpack/pull/680)
- **Multi-line env values in railpack.json** — added initial support for multiline env values. [PR #676](https://github.com/railwayapp/railpack/pull/676)
- **Safe mode mise** — safer Mise version resolution when config may be malformed. [PR #682](https://github.com/railwayapp/railpack/pull/682)
- mise updated to v2026.8.9.

**v0.36.3 (2026-08-12)** — same revert patch re-release:
- Re-release of v0.36.2 multiline env revert as a patch for 0.36.3. [PR #688](https://github.com/railwayapp/railpack/pull/688)

**v0.36.2 (2026-08-12)** — Breaking revert:
- **Revert of multiline env values** (#685 → #687) — multiline env support reverted due to issues. [PR #687](https://github.com/railwayapp/railpack/pull/687)
- **Exit code 75 for transient failures** — builds that fail due to transient issues (network, rate limits) exit with code 75. [PR #690](https://github.com/railwayapp/railpack/pull/690)

**v0.36.1 (2026-08-10)** — Breaking change for multiline env users:
- **Multi-line env values support** in `railpack.json` — env values can span multiple lines (breaking if you relied on literal newlines being preserved). [PR #676](https://github.com/railwayapp/railpack/pull/676)
- mise updated to v2026.8.9.

**v0.36.0 (2026-08-10)** — Breaking change for fixed-version users:
- **Node.js default version changed** — Railpack now defaults to `lts` instead of fixed `22.x`. If your skill/infra hardcodes `Node 22`, this doesn't affect you (you pin via `engines.node` or `.nvmrc`). [PR #650](https://github.com/railwayapp/railpack/pull/650)
- **TanStack Start auto-detection** (PR #672) — not applicable to CryptoDuels (Next.js)
- **Lockfile detection: `pnpm-lock.yaml` auto-detected** — no extra config needed. [PR #677](https://github.com/railwayapp/railpack/pull/677) — automatic benefit for CryptoDuels, pnpm is now detected purely from lockfile presence
- **`.dockerignore` support in local builds** (PR #373)
- **Config fix: `deploy.inputs` with filters no longer overwritten** (PR #562)
- mise updated to v2026.8.9.

**v0.35.0 (2026-07-28)** — Playwright browser install opt-in. [fuente: https://github.com/railwayapp/railpack/releases/tag/v0.35.0]
**v0.34.0 (2026-07-27)** — npm uses `npm install` by default (not `npm ci`). Set `RAILPACK_NODE_NPM_INSTALL="npm ci"` for deterministic builds. Commit lockfiles.
**v0.33.0 (2026-07-23)** — SvelteKit auto-detected, Apt packages spread operator, musl Alpine binaries.
**v0.32.0 (2026-07-22)** — Next.js in Nx workspaces, `--no-cache` flag, `RAILPACK_VERSION` env var.
**v0.31.0 (2026-07-13)** — BuildKit cache import/export (`--cache-from`/`--cache-to`).
**v0.30.0 (2026-06-22)** — Deno `.deno-version` files, `RAILPACK_NODE_VERSION` precedence fix.
**v0.29.0 (2026-06-18)** — Next.js static export as SPA, Bun-only apps skip Node.js.
**v0.28.0 (2026-06-17)** — Expo Web SPA detection, npm fetch retry count = 5.

**v0.37.1 (2026-08-24)** — patch release:
- **Cache disabling: `RAILPACK_DISABLE_CACHES` via `--env`** — no longer read from host process environment; must be passed explicitly via `--env`. Ensures cache mounts are deterministically stripped. Not applicable to CryptoDuels (Railway handles build env). [PR #696](https://github.com/railwayapp/railpack/pull/696)
- **Image environment: deduplicate `PATH` entries** — prevents duplicate paths in final image. [PR #697](https://github.com/railwayapp/railpack/pull/697)
- mise updated to v2026.8.11 (glibc precompiled Ruby binaries skipped on musl, deprecated npm versions filtered).

**v0.37.0 (2026-08-18)** — **BREAKING** for custom Apt packages and pinned base images:
- **Debian 13 (Trixie) base images** — builder and runtime base images upgraded to Debian 13. Custom Apt package lists and pinned base images must be compatible with Debian 13 package names. Configure via `RAILPACK_DEPLOY_APT_PACKAGES` or `deploy.aptPackages`. [PR #698](https://github.com/railwayapp/railpack/pull/698)
- **GCC 14 native builds** — native gem and extension compilation now uses GCC 14, treating incompatible pointer types as errors. [PR #705](https://github.com/railwayapp/railpack/pull/705)
- Builder images now include `libicu-dev` for .NET restore and native gem compilation on Debian 13.
- mise updated to v2026.8.6.
- **Impact on CryptoDuels**: None — Node.js builds don't use custom Apt packages or pinned base images. No migration needed.

**v0.28.0 (2026-06-17)**:
- **Expo Web SPA detection** — static export as SPA.
- npm fetch retry count increased to 5 (`NPM_CONFIG_FETCH_RETRIES=5`) for transient network error resilience.

## 5. Monorepo Config (CryptoDuels-specific)

**Strategy:** un solo proyecto de Railway linkeado a la raíz del monorepo, con la forma real
de este repo: **un único `.railway/railway.ts`** que declara `export const partial = "worker"`
(slice del worker; `apps/web` vive en Vercel). **NUNCA setear `rootDirectory`** en un monorepo
compartido — Railway busca el lock file en la raíz y cae a npm si apunta a un subdirectorio.

### Forma real del servicio `worker` (verificado en `.railway/railway.ts`, 2026-11-18)

| Clave | Valor en el repo | Por qué |
|---|---|---|
| `export const partial` | `"worker"` | Ownership del slice para `railway config partials` |
| `build.builder` | `'DOCKERFILE'` | La imagen debe llevar el binario Stockfish pineado; Railpack no tiene build step para él |
| `build.dockerfilePath` | `'apps/worker/Dockerfile'` | Multistage build + runtime con el motor en `/app/bin` |
| `build.watchPatterns` | `apps/worker/**`, `packages/shared/**`, `scripts/**`, Dockerfile, `package.json`, `pnpm-lock.yaml`, `turbo.json` | El Dockerfile hace `COPY . .` + `scripts/verify-stockfish.mjs`: un cambio en `scripts/` cambia la imagen y debe invalidar el build |
| `start` | `node --import ./apps/worker/dist/otel-bootstrap.js apps/worker/dist/index.js` | Railway **sobreescribe** el CMD/ENTRYPOINT del Dockerfile; el preload de OTel tiene que estar aquí o el worker arranca sin telemetría |
| `healthcheck` | `/healthz` | Ruta de liveness que expone `apps/worker/src/health/server.ts` |
| `healthcheckTimeout` | `60` | |
| `deploy.drainingSeconds` | `30` | Drain de WS + flush de la nonce queue; watchdog de hard-exit a los 28s |
| `deploy.restartPolicyType` | `"ALWAYS"` | Persistencia del WS worker |
| `variables` | flags no secretos literales (`TRUST_PROXY`, `ENGINE_DETECTION_ENABLED`, `STOCKFISH_PATH`) + `preserve()` para todo secreto | Los valores reales viven en el store cifrado de Railway |

El build del worker es `tsup` (`postbuild` copia los Lua a `dist/lua`); Turbo entra para
construir `@cryptoduels/shared` antes (`^build`), si no el checkout limpio de Railway falla con
imports sin resolver. `--env-mode=loose` sigue siendo el camino práctico en Railway (CI sin
envs declaradas), pero Turborepo lo documenta como paso de migración temporal: Strict es el
default y recomendado (advertencia de cache-poisoning en Loose); el destino es declarar
`env`/`globalEnv` en `turbo.json`. [fuente: https://turborepo.dev/docs/crafting-your-repository/using-environment-variables]

### Servicio `keeper` — proceso sin puerto, sin healthcheck (ADR-0042)

Segundo recurso del mismo `.railway/railway.ts` (`resources: [worker, keeper]`): Dockerfile.keeper
propio + start con preload OTLP (Railway sobreescribe el CMD), **sin healthcheck a propósito** —
un proceso sin puerto con healthcheck provoca redeploy infinito; `restartPolicyType ALWAYS` +
líneas de arranque en Axiom cubren liveness. `KEEPER_PRIVATE_KEY: preserve()`, nunca la del
operator (`expireDuel` es permissionless). Deploys **independientes por watchPatterns**, con una
caveat: el keeper importa módulos del worker (`operator/abi`, `logger`, `duels/state`) que NO
están en sus watchPatterns — tocarlos redeploya al worker mas no al keeper; coste conocido de
ADR-0042, auditar tras cambios de esos módulos. Gate: `check-railway-iac.test.mjs`.

### Variante Config as Code (solo legacy, cutoff 2027-01-01)

Si algún servicio del proyecto sigue en `railway.toml`, el equivalente funcional es:

```toml
[build]
builder = "DOCKERFILE"

[deploy]
startCommand = "node --import ./apps/worker/dist/otel-bootstrap.js apps/worker/dist/index.js"
healthcheckPath = "/healthz"
healthcheckTimeout = 60
restartPolicyType = "ALWAYS"
drainingSeconds = 30
```

No mover este repo de vuelta a ese formato: Config as Code está deprecado y `railway config plan`
se detiene si un servicio está gestionado por ambos sistemas.

### Turborepo Gotchas

| Issue | Fix |
|-------|-----|
| Railway env vars not visible to turbo tasks | Add `--env-mode=loose` to turbo build command (paso de migración: el destino es declarar `env`/`globalEnv` en `turbo.json`; Strict es default y recomendado) |
| Turbo cache stale | Set `TURBO_REMOTE_ONLY=1` or disable cache on Railway. Si se usa Remote Cache, activar signing de artefactos HMAC-SHA256: `remoteCache.signature: true` + `TURBO_REMOTE_CACHE_SIGNATURE_KEY`. [fuente: https://turborepo.dev/docs/core-concepts/remote-caching] |
| Cross-service rebuilds (web triggers worker rebuild) | Set `watchPatterns` to limit scope |
| `pnpm` not found / cae a npm | NO setear `rootDirectory` en monorepo compartido — Railway busca lock file en raiz; si rootDirectory apunta a subdirectorio, no encuentra pnpm-lock y cae a npm |
| Railpack Node version (v0.36.0+) | Now defaults to `lts` (was `22.x`). Pin via `engines.node` in `package.json` or `.nvmrc` to keep a specific major version. |
| Railpack pnpm lockfile detection (v0.36.0) | `pnpm-lock.yaml` auto-detected without extra config. Automatic for CryptoDuels monorepo. |
| Railpack npm default (v0.34.0) | npm projects now use `npm install` by default. Set `RAILPACK_NODE_NPM_INSTALL="npm ci"` for deterministic builds. Commit lockfiles. |
| Railpack pnpm via Mise (v0.38.0, BREAKING) | pnpm se instala via Mise, no Corepack. `devEngines` en package.json tiene precedencia sobre `engines` y `.nvmrc`. Verificar que no haya conflictos en la raiz del monorepo. [fuente: https://github.com/railwayapp/railpack/releases/tag/v0.38.0] |
| Railpack devEngines precedence (v0.38.0) | Si `devEngines` existe en package.json, gana sobre todo lo demas (engines, .nvmrc, lockfiles). Ausente = sin efecto. CryptoDuels: verificar que la raiz no tenga `devEngines` contradictorio. [fuente: https://github.com/railwayapp/railpack/releases/tag/v0.38.0] |
| Railpack Playwright opt-in (v0.35.0) | Playwright browser install es opt-in para evitar bloat. Set `RAILPACK_NODE_PLAYWRIGHT_INSTALL=1` si Playwright es dependency de produccion para E2E/Visual QA. [fuente: https://github.com/railwayapp/railpack/releases/tag/v0.35.0] |
| RAILPACK_VERSION env var (v0.32.0+) | Runtime images expose the Railpack version that produced the image. Useful for debugging build differences. |
| RAILPACK_BUILT_AT env var (v0.36.1+) | Exposes the build timestamp. Useful for cache busting or audit trails. |
| RAILPACK_NODE_NPM_INSTALL (v0.34.0+) | Set to `"npm ci"` for deterministic npm installs. Default is `npm install`. |

### Skip Rebuilds + Focused PR Environments (abr 2026)

- `watchPatterns` ahora **skipea el deploy entero** cuando ningun path coincide con el commit (antes solo skipaba el rebuild). Patrones gitignore-style, uno por linea, negaciones requieren regla previa que incluya archivos.
- **Auto-detect monorepo JS** (pnpm/npm/yarn/bun): Railway detecta el monorepo al importar el repo y crea un servicio por package con `watchPatterns` apuntando al directorio del package.
- **Focused PR Environments**: en PRs solo se deployan servicios afectados (paths cambiados + dependencias `${{service.URL}}`). Los demas se marcan como skipped en el comentario PR; deployable manualmente desde la canvas.
- Si configuras `rootDirectory: /app`, los patrones siguen operando desde `/`. Usar `/app/**.js` para matchear el nuevo root.

---

## 6. Services & Networking

### Private Networking

- Format: `<service-name>.railway.internal` (WireGuard-encrypted, free)
- Only accessible from within the same Railway project
- Use for worker↔database, worker↔Redis, etc.
- **Dual-stack IPv4+IPv6** (envs creados tras 16-oct-2025) — la DNS interna resuelve a ambos. **Legacy envs = IPv6-only** (binding a `0.0.0.0` falla).
- **Bind a `::`** (todas las interfaces) para compatibilidad legacy + nuevo. En Node: `server.listen({ port, host: '::' })`.

### Outbound IPv6 (opt-in, abr 2026)

- Disabled por defecto. Activar en Service → Settings → Networking → **Enable Outbound IPv6** + redeploy.
- IPv4 sigue funcionando en paralelo (no exclusivo). Útil cuando un destino externo (RPC, API) tiene mejor performance o solo soporta IPv6.

### Reference Variables (cross-service)

```
${{ServiceName.VARIABLE_NAME}}    # Reference another service's var
${{shared.VARIABLE_NAME}}         # Reference shared variable set
```

### TCP Proxy (non-HTTP public access)

- Required for raw TCP, custom protocols, non-HTTP WebSocket on a separate port
- Configure in service Settings → Networking → TCP Proxy
- Railway generates a public domain + proxy port; use `RAILWAY_TCP_PROXY_DOMAIN` / `RAILWAY_TCP_PROXY_PORT` for the public-facing address
- `RAILWAY_TCP_APPLICATION_PORT` — puerto interno al que el servicio escucha para el proxy TCP [fuente: https://docs.railway.com/reference/variables]
- Soporta HTTP y TCP simultaneamente en el mismo servicio
- Load balancing aleatorio entre replicas en la region mas cercana

### WebSocket Specifics

- WS + HTTP **must share the same PORT** — Railway routes HTTP Upgrade transparently
- No separate TCP proxy needed if WS is on the same HTTP port
- Always use `process.env.PORT` (Railway sets this dynamically)

### Railway System Variables

| Variable | Value |
|----------|-------|
| `PORT` | Assigned HTTP port (always use this) |
| `RAILWAY_PUBLIC_DOMAIN` | `<service>.up.railway.app` |
| `RAILWAY_PRIVATE_DOMAIN` | `<service>.railway.internal` |
| `RAILWAY_TCP_PROXY_DOMAIN` | Public TCP proxy domain (if TCP proxy enabled) |
| `RAILWAY_TCP_PROXY_PORT` | External port for TCP Proxy (if TCP proxy enabled) |
| `RAILWAY_TCP_APPLICATION_PORT` | Internal port for the TCP Proxy application [fuente: https://docs.railway.com/reference/variables] |
| `RAILWAY_ENVIRONMENT_NAME` | `production`, `staging`, etc. |
| `RAILWAY_ENVIRONMENT_ID` | Environment ID |
| `RAILWAY_SERVICE_NAME` | Service name |
| `RAILWAY_SERVICE_ID` | Service ID |
| `RAILWAY_PROJECT_NAME` | Project name |
| `RAILWAY_PROJECT_ID` | Project ID |
| `RAILWAY_GIT_COMMIT_SHA` | Current deploy commit hash |
| `RAILWAY_GIT_BRANCH` | Branch that triggered deploy |
| `RAILWAY_GIT_AUTHOR` | User of the commit that triggered the deploy |
| `RAILWAY_GIT_REPO_NAME` | Name of the repository that triggered the deploy |
| `RAILWAY_GIT_REPO_OWNER` | Name of the repository owner |
| `RAILWAY_GIT_COMMIT_MESSAGE` | Message of the commit that triggered the deploy |
| `RAILWAY_REPLICA_ID` | ID of current replica |
| `RAILWAY_REPLICA_REGION` | Region where replica is deployed (e.g. `us-west2`) |
| `RAILWAY_DEPLOYMENT_ID` | ID for the deployment |
| `RAILWAY_SNAPSHOT_ID` | Snapshot ID for the deployment |
| `RAILWAY_VOLUME_NAME` | Mounted volume name (if any) |
| `RAILWAY_VOLUME_MOUNT_PATH` | Volume mount path (if any) |
| `RAILWAY_SHM_SIZE_BYTES` | Shared memory size in bytes (default: 67108864 / 64 MB) |

### User-provided Configuration Variables

| Variable | Default | Description |
|----------|---------|-------------|
| `RAILWAY_DEPLOYMENT_OVERLAP_SECONDS` | `0` | How long the old deploy overlaps with the newest one |
| `RAILWAY_DOCKERFILE_PATH` | `Dockerfile` | Path to the Dockerfile to be used by the service |
| `RAILWAY_HEALTHCHECK_TIMEOUT_SEC` | `300` | Timeout length (in seconds) of healthchecks |
| `RAILWAY_DEPLOYMENT_DRAINING_SECONDS` | `0` | SIGTERM to SIGKILL buffer time (in seconds) |
| `RAILWAY_RUN_UID` | — | UID of the user to run the main process; set to `0` for root |

---

## 7. Environment Variables

```bash
railway variables set KEY=value                          # Set in current env/service
railway variables set KEY=value --service worker         # Target specific service
railway variables set KEY=value --environment production  # Target environment
railway variables                                        # List all vars
railway run node script.js                               # Run locally with Railway vars injected
```

| Concept | Detail |
|---------|--------|
| Sealed variables | Set once, never readable again in dashboard (for secrets) |
| Shared variable sets | Reusable sets referenced by `${{shared.KEY}}` (en IaC: `ctx.shared.KEY`) |
| Reference syntax | `${{ServiceName.VAR}}` — live-linked, **y** es lo que hace que la rotación propague |
| Valor literal / `preserve()` | No es una referencia: rotar la credencial obliga a actualizar el valor y redeployar a mano |
| Git variables | Auto-injected: `RAILWAY_GIT_COMMIT_SHA`, `RAILWAY_GIT_BRANCH`, `RAILWAY_GIT_AUTHOR` |

### 7a. Rotación de credenciales tras el incidente del 21-oct-2026

Qué pasó (primario, no rumor): acceso no autorizado a sistemas internos entre el 20-oct 13:58 UTC
y el 22-oct 03:32 UTC; los builds/deploys se pausaron, los servicios ya corriendo **siguieron
online**, dashboard/API/CLI caídos por tramos. Hasta el **1.85% de los workspaces (~100k)**
tuvieron variables de entorno expuestas en forma cifrada y un subconjunto descifrado; el atacante
buscaba claves de proveedores de IA (~$740k en fraude). Railway invalidó **todos los API/project
tokens** el 21-oct 20:19 UTC (sesiones invalidadas) y notificó a los proveedores externos para
revocar claves. Builds restaurados el 22-oct con nueva infra de aislamiento por VM (doble capa).
[fuente: https://blog.railway.com/p/preliminary-report-october-security-incident]
[fuente: https://blog.railway.com/p/incident-report-october-security-incident]
[fuente: https://railway.com/changelog/2026-10-23-october-21-security-incident]

Procedimiento para el proyecto CryptoDuels (mapea 1:1 con la recomendación oficial y con la regla
GGA de secretos — nunca en git, nunca en prosa, rotación por el dashboard/CLI):

| Paso | Acción concreta en este repo |
|---|---|
| 1 | Rotar los secretos que vivan en Railway: `OPERATOR_PRIVATE_KEY`, `BOT_PRIVATE_KEY`, `OTEL_EXPORTER_OTLP_LOGS_HEADERS` (token de Axiom), `REDIS_URL`. Se actualizan en el store de Railway; `.railway/railway.ts` solo declara `preserve()` y **no** cambia |
| 2 | Revocar y regenerar el `RAILWAY_TOKEN` de CI y cualquier token de workspace/account. Desde el 5-nov-2026 un admin ve y revoca **todos** los tokens del workspace (antes solo el creador). Revisar también los audit logs del workspace. [fuente: https://railway.com/changelog/2026-11-06-workspace-token-management]
| 3 | Quitar acceso público a las DBs: la Redis gestionada no debe tener TCP proxy ni dominio público; el worker entra por `redis.railway.internal` |
| 4 | Revisar GitHub audit logs y app installations (Railway usa GitHub App) y los audit logs del container registry |
5 | Redeployar el worker para que tome las credenciales nuevas. Si el valor es literal (`preserve()`), el redeploy automático **no** se dispara: es manual. [fuente: https://railway.com/changelog/2026-10-30-automatic-security-updates]
| 6 | **Re-deployar si hay commits empujados 20-oct 17:03 → 22-oct 22:49 UTC**: el reporte final (10-nov-2026) confirma que esos commits no se desplegaron; verificar la ventana en `main` y re-deployar el worker si la cubre. [fuente: https://blog.railway.com/p/incident-report-october-security-incident] [fuente: https://blog.railway.com/p/security-disclosure-recommendation-recover-failing-deploys]

Contexto que reduce el blast radius pero no lo elimina: las claves se guardan envelope-encrypted y
la rotación de credenciales de DB **sí** redeploya automáticamente los servicios conectados por
variable de Railway (30-oct/5-nov-2026), incluida Redis HA con failover coordinado
[fuente: https://railway.com/changelog/2026-11-06-workspace-token-management].
Lo que no cubre: nada de eso detecta un secreto ya filtrado fuera de Railway — de ahí la rotación.

Higiene permanente: parcheo automático de CVEs en servicios (30-oct-2026) redeploya la imagen
parcheada sin intervención y avisa al admin [fuente: https://railway.com/changelog/2026-10-30-automatic-security-updates]
— eso cubre el runtime de la plataforma, **no** las dependencias npm del worker (eso es Renovate/gate del repo).

---

## 8. Custom Domains

```bash
railway domain                    # Add auto *.up.railway.app domain
railway domain add example.com    # Add custom domain (then set CNAME)
```

| Step | Detail |
|------|--------|
| Auto domain | `<project>.up.railway.app` — instant, no DNS config |
| Custom domain | Add in dashboard → set CNAME to Railway target shown |
| SSL | Auto Let's Encrypt, no config needed |
| Cloudflare | Set SSL mode = **Full** (not Flexible); grey-cloud for TCP proxy |
| Multi-port routing | Different domains point to different internal ports via service settings |

---

## 9. CLI Reference

| Category | Command | Description |
|----------|---------|-------------|
| IaC | `railway config init` | Crear `.railway/railway.ts` (TS por defecto) |
| IaC | `railway config pull` | Importar el proyecto linkeado al archivo de autoría |
| IaC | `railway config plan` | Preview; `--detailed-exit-code` (0 sin cambios / 2 pendiente), `--json`, `--out <file>` |
| IaC | `railway config apply` | Plan + apply; `--yes`, `--confirm-destructive`, `--plan <file>` |
| IaC | `railway config migrate [status\|cutover\|undo]` / `--apply` | Migración guiada desde Config as Code (16-oct-2026) |
| IaC | `railway config partials` | Listar / liberar / transferir ownership de un partial |
| Upgrade | `railway upgrade` | Actualizar el CLI (necesario para features nuevas) |
| Auth | `railway login` | Authenticate via browser |
| Auth | `railway logout` | Clear credentials |
| Project | `railway init` | Create/link project |
| Project | `railway link` | Link directory to project |
| Project | `railway status` | Show current context |
| Deploy | `railway up` | Deploy from local files |
| Deploy | `railway deploy` | Trigger deploy from linked GitHub; deploy templates with `--template postgres` |
| Deploy | `railway rollback` | Rollback to previous deployment |
| Deploy listing | `railway deploy list` | List deployments; add `--json` for machine-readable output, `--limit N` to restrict count |
| Deploy statuses | — | `BUILDING`, `DEPLOYING`, `READY`, `ERROR`, `QUEUED`, `REMOVING`, `CRASHED` (not just READY/ERROR) |
| Variables | `railway variables` | List variables |
| Variables | `railway variables set K=V` | Set variable |
| Variables | `railway run <cmd>` | Run command with Railway env |
| Services | `railway service` | Switch active service |
| Services | `railway open` | Open project in browser |
| Environments | `railway environment` | Switch active environment |
| Logs | `railway logs` | Stream live logs |
| Logs | `railway logs --build` | Show build logs |
| Logs | `railway logs -n 100` | Last 100 log lines |
| Debugging | `railway ssh` | SSH into running service |
| Volumes | `railway volume add` | Add persistent volume |
| Volumes | `railway volume delete -v <ID>` | Delete a volume |
| Volumes | `railway volume list` | List all volumes |
| Volumes | `railway volume browse /` | Interactive TUI file browser |
| Volumes (files) | `railway volume files list /` | Non-interactive file listing |
| Volumes (files) | `railway volume files download` | Download file from volume |
| Volumes (files) | `railway volume files upload` | Upload file to volume |
| Postgres | `railway postgres` | Manage Postgres from CLI (Sep 2026). Create, connect, backup. [fuente: https://railway.com/changelog/2026-09-04-postgres-in-the-railway-cli] |
| Cron | `railway cron list` / `railway cron run` | Ejecuciones recientes (estado, duración, próxima) y disparo on-demand. [fuente: https://docs.railway.com/cli/cron] |
| Tracing | `railway trace` | Activar tracing y recorrer los spans de una request desde el terminal (5-nov-2026). [fuente: https://railway.com/changelog/2026-11-06-workspace-token-management] |
| Networking | `railway domain` | Manage domains |
| AI Agent | `railway agent` | Interactive Railway Agent session |
| AI Agent (apr 2026+) | `railway agent -p "prompt"` | Single-shot natural-language query |
| Cloud Agents (ago 2026) | `railway ca` | List and manage cloud agent sessions (VM-based, railway-mcp included) |
| Cloud Agent tasks (nov 2026) | `railway ca task run "<prompt>" --repo owner/repo` | Tarea en background con task ID; `railway ca task status <id> [--watch]`; `--interactive` para pausar; consume VM facturable |
| AI Agent flags | `--thread-id <ID>` | Continue existing chat thread |
| AI Agent flags | `--list` | List existing agent threads |
| AI Agent flags | `--service <NAME>` | Scope conversation to a service |
| AI Agent flags | `--environment <ENV>` | Use specific environment |
| AI Agent flags | `--json` | Output response as JSON (for scripting) |
| Setup | `railway setup agent` | Install Railway agent skills for AI tools (Claude Code, Cursor, OpenCode, OpenAI Codex, Factory Droid, GitHub Copilot) and configure MCP |

### Chat Agent Sandbox (May 22 2026)

- Railway Agent runs in an isolated sandbox — no access to your codebase, variables, or production services unless explicitly granted
- Sandboxed agent can still deploy, read logs, and run commands — but cannot access secrets or production resources without approval
- **Reference**: https://railway.com/changelog/2026-05-22-chat-agent-sandbox

### Remote MCP server (abr 2026)

`mcp.railway.com` permite conectar clientes (Claude Desktop, Cursor, etc.) a Railway via OAuth — sin tokens en disco, sin `railway login`. El cliente puede listar proyectos, leer/actualizar variables, redeployar, y delegar tareas multi-step al `railway-agent` interno (un solo prompt natural, Railway hace investigacion completa internamente y devuelve respuesta consolidada). Permisos por workspace/proyecto, revocable desde Settings.

### `railway setup agent` (2026-08+)

Auto-configures Railway tooling for AI coding agents and editors:

```bash
railway setup agent                  # Interactive: choose tools + MCP transport
railway setup agent -y               # Non-interactive: accept detected defaults
railway setup agent --remote         # Use CLI proxy with railway login creds
railway setup agent --remote --oauth # Direct HTTP endpoint, client handles OAuth
```

Automatically installs the `use-railway` skill for supported tools (Claude Code, Cursor, OpenCode, OpenAI Codex, Factory Droid, GitHub Copilot) and configures the Railway MCP server. Idempotent — safe to re-run.

| Transport | Flag | How it auths |
|-----------|------|---------------|
| Local MCP | (default) | Writes MCP config directly to editor config files |
| Remote MCP (CLI proxy) | `--remote` | Reuses `railway login` session via `railway mcp proxy` |
| Remote MCP (OAuth) | `--remote --oauth` | Writes `https://mcp.railway.com` directly; client handles OAuth flow |

### Railway Authentication (9-oct-2026)

Gatea los dominios públicos de los **deployments nuevos** detrás de un login; pensado para dominios
de preview de PR environments. Enterprise-only, SAML en camino. Para CryptoDuels no aplica (plan
actual y sin previews de Railway); no confundir con los tokens de CLI/API, que son cosa aparte.
[fuente: https://railway.com/changelog/railway-ios-auth-openrouter]

---

## Línea de carga (por qué aguanta miles de concurrentes)

El worker no escala por magia de la plataforma: cada instancia mantiene sus propias conexiones WS
(el upgrade HTTP queda clavado a la réplica que lo atendió), el fan-out entre instancias va por
Redis pub/sub y el techo se sube con `replicas` (mapa por región en IaC). Un redeploy no mata
duelos en curso: `drainingSeconds: 30` da margen al drain de sockets y al flush de la nonce queue,
con watchdog de hard-exit a los 28s. La correctness no depende del uptime de la plataforma: el
worker reconstruye estado desde eventos on-chain al arrancar — esa es la razón por la que un
incidente de Railway (21-oct-2026 incluido) no pierde duelos, y también por la que el worker puede
reiniciarse sin ceremonia.

---

## Reference material

El contenido de profundidad vive en:

- [`references/iac-sdk.md`](references/iac-sdk.md) — IaC `.railway/railway.ts`: DSL, `config plan/apply/pull/migrate`, flags de CI, partials, gate de drift del repo.
- [`references/9-github-integration.md`](references/9-github-integration.md) — 9. GitHub Integration, 10. Volumes & Persistence, 11. Scaling & Resources, 12. Health Checks, 13. Restart Policy, 14. Logs & Observability, 15. Troubleshooting & Anti-Patterns, 16. Gotchas — CryptoDuels, 17. Reference Map, 18. Vercel Delta (Split Deploy — Web).
- [`references/platform-updates-2026.md`](references/platform-updates-2026.md) — 9a. Platform Updates (sep → nov 2026): IaC GA, incidente de seguridad 21-oct, Cloud Agents, cambios de CLI.
- [`references/troubleshooting.md`](references/troubleshooting.md) — tabla situacional de fallos de deploy/runtime/red y anti-patrones.
