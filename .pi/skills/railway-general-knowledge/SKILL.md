---
name: railway-general-knowledge
description: >-
  Railway platform general knowledge — project setup, service configuration, Turborepo
  monorepo builds, persistent WebSocket workers, environment variables, custom domains,
  CLI operations, GitHub integration, volumes, scaling, health checks, networking,
  logs, and troubleshooting.
  Triggers on Railway, railway, deploy worker, persistent WebSocket, railway up,
  railway link, railway service, railway domain, railway logs, railway variables.
trigger: "cuando se deploya a Railway o se configura el worker backend"
scope: root
auto_invoke:
  - "Deploying apps/worker/ to Railway"
  - "Configuring Railway services or networking"
  - "Setting up Railway CLI or GitHub integration"
  - "Troubleshooting Railway deployments or logs"
allowed-tools: Read Edit Write Glob Grep Bash
metadata:
  filePattern:
    - "**/railway.toml"
    - "**/railway.json"
    - "**/Procfile"
    - "**/nixpacks.toml"
  bashPattern:
    - "railway"
    - "railway up"
    - "railway deploy"
    - "railway link"
    - "railway logs"
  priority: 85
---

> Verificado: 2026-09-08. CLI latest stable v5.49.5. Railpack 0.39.0 (latest, 2026-09-03).
>
> **Railpack 0.39.0** (latest, 2026-09-03) — Fix crash TanStack Start Nitro + dependency section warning. [fuente: https://github.com/railwayapp/railpack/releases/tag/v0.39.0]
> **Railpack 0.38.0 (BREAKING)** — pnpm se instala via Mise en vez de Corepack. `devEngines` en package.json tiene precedencia sobre `engines`, `.nvmrc` y lockfiles para resolucion de Node.js y pnpm. [fuente: https://github.com/railwayapp/railpack/releases/tag/v0.38.0]
> **Railpack 0.37.1** — Debian 13 (trixie), GCC 14, `RAILPACK_DISABLE_CACHES` via `--env`. [PR #696](https://github.com/railwayapp/railpack/pull/696) [PR #698](https://github.com/railwayapp/railpack/pull/698) [PR #705](https://github.com/railwayapp/railpack/pull/705)
> **Vercel v58.0.0** (latest, 2026-07-27) — breaking: `VERCEL_TOML_CONFIG_ENABLED` feature flag removido, `vercel.toml` always enabled. See Vercel Delta section.
>
> **Delta septiembre 2026 (Railpack 0.38–0.39, CLI 5.49.5)** — see Railpack + CLI sections below.
> **Delta septiembre 2026 (Platform)** — Postgres CLI, MySQL HA, Feature Flags. See Platform Updates §9a.
> **Delta agosto 2026 (Railpack 0.37.x)** — see Railpack section below.
> **Delta agosto 2026 (Platform)** — see Platform Updates section below.
> **Delta julho 2026 (Vercel v58.0.0)** — see Vercel section below.
>
> Delta mayo 2026 (refresh trimestral deep):
> - **ioredis `family: 0` OBLIGATORIO** — sin este flag el worker no conecta a Redis via `redis.railway.internal`. DNS privado tarda ~3s al arrancar: retry/backoff en startup. Ver Gotchas + `references/troubleshooting.md`.
> - **Redis template oficial desactualizado** — Railway official Redis = v7.x. Para Redis 8 + HGETEX (cross-ref `redis-patterns` Q2): usar community-maintained (8.6.1) o Redis Stack (8.2.1).
> - **`rootDirectory` rompe pnpm** — Railway cae a npm si rootDirectory apunta a subdirectorio (lock file esta en raiz). NUNCA en shared monorepo.
> - **Build/start commands** corregidos a `pnpm turbo build` / `pnpm --filter worker start`. **Region** = Pro-only; Hobby = US West.
>
> Delta abril 2026 integrado: #0284 Skip Rebuilds, #0286 Remote MCP+Agent CLI, #0287 IPv6 outbound; Q1 2026: Series B, Railpack default, Locomotive log drain, dashboard nuevo. Riesgo reliability: incident 20-nov-2025 — worker idempotente + on-chain recovery.

# Railway General Knowledge

## 1. Deploy Pipeline

```
Git push → Railway detects change → Railpack build → Health check → Swap (zero-downtime) → Live
                                          ↓ (if build fails)
                                    Previous deploy stays active
```

Build system auto-detects language/framework. Override with `railway.toml` or `railway.json` `builder` field.

> **Nixpacks is deprecated** — new services default to Railpack. Existing Nixpacks services keep working but receive no new features. Migrate by setting `"builder": "RAILPACK"` in `railway.json`.

---

## 2. Prerequisites

| Item | Detail |
|------|--------|
| CLI | `npm i -g @railway/cli` (or `brew install railway`) |
| Account | `railway login` (browser OAuth) |
| Project token | `RAILWAY_TOKEN` (project-scoped, for CI) |
| Account token | `RAILWAY_API_TOKEN` (account-scoped, broader access) |
| GitHub linked | Required for auto-deploy; connect in dashboard Settings |

---

## 3. Project Setup

```bash
railway login          # Authenticate
railway init           # Create new project (or link existing)
railway link           # Link local dir to existing project
railway status         # Show linked project/environment/service
```

### `railway.toml` / `railway.json` — Full Field Reference

Both formats supported. JSON is recommended for IDE schema validation:

```json
{
  "$schema": "https://railway.com/railway.schema.json",
  "build": {
    "builder": "RAILPACK"
  },
  "deploy": {
    "startCommand": "node apps/worker/dist/index.js"
  }
}
```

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

---

## 4. Railpack — Build System (Default)

Railpack replaced Nixpacks as Railway's default builder. Go-based, uses BuildKit directly.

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

**Strategy:** Keep a single Railway project linked to the monorepo root. Each Railway service declares its own `buildCommand` and `startCommand`. **NEVER set `rootDirectory`** in a shared monorepo — Railway falls back to npm (abandona pnpm) porque el lock file esta en la raiz, no en el subdirectorio.

### Example `railway.toml` for `apps/worker/` (Railpack)

```toml
[build]
builder = "RAILPACK"
buildCommand = "pnpm turbo build --filter=worker --env-mode=loose"
watchPatterns = ["apps/worker/**", "packages/shared/**"]

[deploy]
startCommand = "pnpm --filter worker start"
healthcheckPath = "/health"
healthcheckTimeout = 60
restartPolicyType = "ALWAYS"
drainingSeconds = 30
```

Or as `railway.json`:

```json
{
  "$schema": "https://railway.com/railway.schema.json",
  "build": {
    "builder": "RAILPACK",
    "buildCommand": "pnpm turbo build --filter=worker --env-mode=loose",
    "watchPatterns": ["apps/worker/**", "packages/shared/**"]
  },
  "deploy": {
    "startCommand": "pnpm --filter worker start",
    "healthcheckPath": "/health",
    "healthcheckTimeout": 60,
    "restartPolicyType": "ALWAYS",
    "drainingSeconds": 30
  }
}
```

### Turborepo Gotchas

| Issue | Fix |
|-------|-----|
| Railway env vars not visible to turbo tasks | Add `--env-mode=loose` to turbo build command |
| Cross-service rebuilds (web triggers worker rebuild) | Set `watchPatterns` to limit scope |
| `pnpm` not found / cae a npm | NO setear `rootDirectory` en monorepo compartido — Railway busca lock file en raiz; si rootDirectory apunta a subdirectorio, no encuentra pnpm-lock y cae a npm |
| Turbo cache stale | Set `TURBO_REMOTE_ONLY=1` or disable cache on Railway |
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
| Shared variable sets | Reusable sets referenced by `${{shared.KEY}}` |
| Reference syntax | `${{ServiceName.VAR}}` — live-linked, updates automatically |
| Git variables | Auto-injected: `RAILWAY_GIT_COMMIT_SHA`, `RAILWAY_GIT_BRANCH`, `RAILWAY_GIT_AUTHOR` |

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
| Networking | `railway domain` | Manage domains |
| AI Agent | `railway agent` | Interactive Railway Agent session |
| AI Agent (apr 2026+) | `railway agent -p "prompt"` | Single-shot natural-language query |
| Cloud Agents (ago 2026) | `railway ca` | List and manage cloud agent sessions (VM-based, railway-mcp included) |
| AI Agent flags | `--thread-id <ID>` | Continue existing chat thread |
| AI Agent flags | `--list` | List existing agent threads |
| AI Agent flags | `--service <NAME>` | Scope conversation to a service |
| AI Agent flags | `--environment <ENV>` | Use specific environment |
| AI Agent flags | `--json` | Output response as JSON (for scripting) |
| Setup | `railway setup agent` | Install Railway agent skills for AI tools (Claude Code, Cursor, OpenCode, etc.) and configure MCP |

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

---

## 9. GitHub Integration

| Feature | Detail |
|---------|--------|
| Auto-deploy | Push to configured branch → Railway auto-builds and deploys |
| Branch deploys | Any branch can be deployed to any environment |
| PR environments | Ephemeral environment per PR; torn down on PR close |
| Rollbacks | One-click in deployment history dashboard |
| PR env overrides | Use `[environments.pr]` in `railway.toml` for PR-specific config |

```toml
# railway.toml — PR environment override example
[environments.pr]
[environments.pr.deploy]
startCommand = "node apps/worker/dist/index.js --debug"
```

---

## 9a. Platform Updates — septiembre 2026

### Postgres en CLI (Sep 4 2026)

- `railway postgres` — gestionar Postgres directamente desde CLI (crear, conectar, backups)
- **CryptoDuels impact**: Si el worker migrara de Redis a Postgres para persistencia de estado de duels, esta CLI simplifica la operacion. Actualmente Redis via ioredis es suficiente para session/cache/matchmaking.
- **Reference**: https://railway.com/changelog/2026-09-04-postgres-in-the-railway-cli

### MySQL High Availability (Aug 28 2026)

- MySQL ahora disponible con HA (junto a Redis HA y Postgres HA existentes)
- Failover automatico via MySQL InnoDB Cluster + Router
- **CryptoDuels impact**: Opcion alternativa a Postgres si se necesitara una relational DB en el futuro. Para el worker actual (Redis-backed), no aplica.
- **Reference**: https://railway.com/changelog/2026-08-28-railway-plugin-for-grok-bot

### Feature Flags nativos (Jul 10 2026)

- Feature flags integrados en el dashboard de Railway — activar/desactivar features por environment sin redeploy
- **CryptoDuels impact**: Alternativa a restarts manuales o rollback del worker para habilitar/deshabilitar features de juego. Por ejemplo: deshabilitar un juego nuevo sin redeploy, o habilitar matchmaking en un environment de staging antes de production. Reducir risk de deploy para cambios operacionales.
- **Reference**: https://railway.com/changelog/2026-07-10-feature-flags

### IaC SDK replaces Config as Code (BREAKING — Dec 2026)

- **Config as Code going away** — Starting Aug 28 2026, services in new projects no longer use Config as Code. Old system sunsetting Dec 1 2026.
- **New: Infrastructure as Code (IaC) SDK** — `railway.com/infrastructure-as-code`
- **Impact on CryptoDuels**: Both `apps/web` and `apps/worker` already use `railway.toml` / `railway.json`. The existing config-as-code files will continue to work until Dec 2026 migration deadline. Plan IaC SDK migration before Dec 1 2026.
- **Reference**: https://docs.railway.com/infrastructure-as-code#migrating-from-config-as-code

### Cloud Agents (`railway ca`)

- `railway ca` — list and manage cloud agent sessions from CLI
- Sessions run on dedicated VMs, accessible from terminal, web, and iOS app
- Each session includes `railway-mcp` for agent-to-deployment workflows
- **Reference**: https://railway.com/changelog/2026-08-20-railway-anon

### Edge Rules

- Customize Railway's edge behavior before requests reach your service
- Conditions: client IP, CIDR ranges, hostnames, paths, request headers
- Actions: Allow, Block (4xx), Challenge, Redirect (301/302/307/308), Override caching
- **Reference**: https://docs.railway.com/networking/edge-rules

### Redis High Availability

- Convert existing Redis service to cluster with Redis Sentinel + HAProxy
- Automatic failover via Sentinel; HAProxy routes to current primary
- Endpoint variable references auto-updated; hardcoded connection strings need manual update
- **Reference**: https://docs.railway.com/databases/redis-ha

### Access Groups (Enterprise)

- Workspace-level access control: group users, assign roles, attach to projects
- **Reference**: https://docs.railway.com/enterprise/access-groups

### Railway Agent Connectors (beta)

- Connect Notion, Linear, Sentry via OAuth, or custom remote MCP server
- **Reference**: https://docs.railway.com/ai/agent-connectors

### Anonymous Deploys (`dev.new`)

- Deploy without an account at `railway.com/new` or `dev.new`
- 60-minute window to build and claim the project
- **Reference**: https://railway.com/changelog/2026-08-20-railway-anon

---

## 10. Volumes & Persistence

```bash
railway volume add                    # Interactive volume creation
railway volume add --mount /data      # Specify mount path
railway volume list                   # List all volumes
railway volume delete -v <VOLUME_ID>  # Delete a volume
railway volume update -v <ID> -n <new-name>  # Rename volume (auto-keeps old name in ref vars)
railway volume files list /           # Non-interactive file listing
railway volume files download /file .  # Download a file from volume
railway volume files upload ./local /file  # Upload a file to volume
railway volume browse /               # Interactive TUI file browser
```

| Item | Detail |
|------|--------|
| Default storage | Ephemeral — wiped on each deploy |
| Volumes | Persistent across deploys; survives restarts |
| Volume env vars | `RAILWAY_VOLUME_NAME`, `RAILWAY_VOLUME_MOUNT_PATH` auto-injected |
| Permissions | Volumes mounted as `root` user. Set `RAILWAY_RUN_UID=0` for non-root images. |
| Mount timing | Volumes mounted at **start** only, not at build time — pre-deploy commands CANNOT access volumes |
| Alternative | Use external DB/Redis instead of volumes for stateful data |
| Zero-downtime caveat | Volumes **prevent** zero-downtime deploys (only one replica can mount at a time per volume) |

### Volume Live Resizing

- Increase volume capacity **without downtime** from Volume Settings → **Live Resize**.
- Available on all paid plans (Hobby + Pro).
- Railway expands storage while service continues running; filesystem auto-extends.
- If volume is at 100% capacity, Railway may perform an **offline resize** (restarting the service briefly) for data integrity checks.

### Volume Backups

Services with volumes support both manual and scheduled backups. [fuente: https://docs.railway.com/volumes/backups]

**Schedule options** (configured in Service → Settings → Backups):

| Schedule | Frequency | Retention |
|----------|-----------|-----------|
| Daily | Every 24 hours | 6 days |
| Weekly | Every 7 days | 1 month |
| Monthly | Every 30 days | 3 months |

**Manual backups:**
- Limited to **50% of the volume's total capacity** (to prevent excessive storage consumption).
- Can be triggered at any time from the Service → Backups tab.

**Restore process:**
1. Navigate to Service → Backups tab → select backup by date stamp → click **Restore**.
2. Railway stages a change: creates a **new volume** (named with the backup's date timestamp) at the same mount path. The original volume is unmounted.
3. Review in project canvas via `Details` button → click **Deploy** to apply.
4. Service redeploys with the restored volume mounted.
5. **Caveat**: Restoring removes newer backups created after the saved backup. Older backups remain accessible.

**Backup properties:**
- Incremental (Copy-on-Write) — only charge for differences beyond the base volume.
- Backups limited to the same project + environment.
- Wiping a volume deletes all its backups.
- Stale cache possible: backup sizes may show slightly inaccurate data.

---

## 11. Scaling & Resources

| Feature | Detail |
|---------|--------|
| Auto-scaling | Enabled by default; no config needed |
| Manual replicas | `numReplicas` in `railway.toml` or `railway scale --replicas N` |
| Multi-region | `multiRegionConfig` in `railway.toml`; specify region + replica count. Region selection = **Pro-only**; Hobby = US West por defecto. Elegir region cerca del RPC provider (Alchemy US East, Chainstack global) para minimizar latencia Ronin. |
| Scale-to-zero | `sleepApplication = true`; sleeps after ~10 min idle — **NOT for WS workers** |
| Max resources (Pro) | 24 vCPU / 24 GB RAM per replica |
| Resource limits | Set in dashboard per service (CPU/RAM hard limits) |

---

## 12. Health Checks

| Item | Detail |
|------|--------|
| Type | HTTP only (`healthcheckPath` must return 200) |
| Default timeout | 300 seconds |
| Zero-downtime | Old deploy stays live until new replica passes health check |
| Health check origin | Requests come from `healthcheck.railway.app` — whitelist if needed |
| External monitoring | Railway has no built-in uptime monitoring; use Uptime Kuma or Better Uptime |
| Worker health endpoint | Implement `GET /health` returning `{"status":"ok"}` + HTTP 200 |

```typescript
// apps/worker/src/health.ts — minimal health endpoint
app.get('/health', (_req, res) => res.json({ status: 'ok', uptime: process.uptime() }));
```

---

## 13. Restart Policy

| Policy | Behavior | Plan |
|--------|----------|------|
| `ON_FAILURE` | Restart on non-zero exit, up to `maxRetries` (default 10) | All |
| `ALWAYS` | Always restart on exit (crash or clean shutdown) | Paid only |
| `NEVER` | No automatic restart | All |

- Use `ALWAYS` for the CryptoDuels WS worker — ensures persistence through OOM/crash/deploy
- `restartPolicyMaxRetries` only applies to `ON_FAILURE`
- With multiple replicas: only the crashed replica restarts, others unaffected

---

## 14. Logs & Observability

```bash
railway logs                  # Live log stream (current service)
railway logs --build          # Build phase logs
railway logs -n 200           # Last 200 lines
railway logs --service worker # Specific service
railway ssh                   # SSH session into running container
```

| Tool | Purpose |
|------|---------|
| Railway dashboard | Deployment logs, build logs, history, metrics |
| `railway logs` CLI | Live streaming in terminal |
| `railway ssh` | Live debugging inside container |
| Sentry | Error tracking + stack traces (integrate via `SENTRY_DSN` env var) |
| Datadog/Grafana | External APM (Railway has no built-in APM) |

### Log Drains — Railway NO tiene log drain nativo

Railway **NO** ofrece un log drain (forward stdout a un intake URL externo). Opciones para shippear logs:

| Opcion | Pros | Cons |
|--------|------|------|
| **Locomotive** (template oficial Railway) | Plug-and-play, env-var driven, auto-metadata (project/service/env), modos Axiom / Sentry / SigNoz / OTel HTTP | Refresh metadata cada 10–20 min (nombres pueden quedar stale al renombrar); debe deployarse en el mismo proyecto que el servicio cuyos logs ship |
| **Vector / Fluent Bit** sidecar | Maximo control, multi-destino | Ops overhead — gestionar otro contenedor |
| **App-side** (vendor SDK / OTel) | Sin infraestructura extra | Acoplas codigo a vendor; no captura logs nativos del runtime de Railway |

**Locomotive env vars clave**: `LOCOMOTIVE_ENABLE_HTTP_LOGS=true` (logs HTTP), `LOCOMOTIVE_ENABLE_DEPLOY_LOGS=true` (build/deploy logs), `LOCOMOTIVE_MODE=axiom|sentry|signoz|otel_http`, mas las credenciales del destino. Para Sentry: `X-Sentry-Auth` header con DSN. Para OTel self-hosted (SigNoz on-prem, etc.) usar `otel_http` con la URL del Collector.

**CryptoDuels recomendacion**: Sentry (errors) + Locomotive a Axiom (logs estructurados de duels/withdrawals/operator tx) — los wide-events del worker deben ir a un sistema queryable, NO solo al dashboard de Railway.

---

## 15. Troubleshooting & Anti-Patterns

Tablas situacionales (debugging build/runtime/networking + lista de patrones a evitar) movidas a `references/troubleshooting.md` para mantener este archivo bajo el umbral de tamaño. Consultar al diagnosticar fallos de deploy, health checks, WS drops, env vars no visibles, scale-to-zero, IPv6 binding, log shipping, etc.

---

## 16. Gotchas — CryptoDuels

| Gotcha | Detail |
|--------|--------|
| PORT must be dynamic | Always `process.env.PORT` — never hardcode 3000/8080 |
| WS + HTTP same port | Railway routes HTTP Upgrade on the single PORT; no extra config |
| `restartPolicyType = "ALWAYS"` | Required for persistent WS worker; paid plan feature |
| No scale-to-zero | `sleepApplication = false` — WS connections must stay alive |
| Ronin RPC as env var | `RONIN_RPC_URL` env var per environment (mainnet vs Saigon). Post-Skynet sunset: usar Alchemy / Chainstack / dRPC — NO endpoints Sky Mavis directos |
| Contract addresses as env vars | `USDC_ADDRESS`, `VRF_ADDRESS`, `VAULT_ADDRESS` — set per Railway environment |
| ioredis `family: 0` OBLIGATORIO | `new Redis(url, { family: 0 })` — sin esto, worker no conecta a Redis via private network (IPv6-only legacy / dual-stack nuevo). Ver `references/troubleshooting.md` |
| Private networking for DB | Worker → DB via `<db-service>.railway.internal`, no public URL. DNS privado tarda ~3s al arrancar: implementar retry/backoff en conexion Redis al startup |
| Redis template oficial desactualizado | Official Railway Redis template = v7.x. Para Redis 8 (HGETEX, cross-ref `redis-patterns` Q2): usar community-maintained template (8.6.1) o Redis Stack (8.2.1) |
| Turbo env-mode | `--env-mode=loose` so `RONIN_RPC_URL` etc. pass through to turbo tasks |
| Graceful WS disconnect | `drainingSeconds = 30` — allows in-flight duels to complete before shutdown |
| SIWE nonce state | Store nonces in Redis/DB, not in-memory — restarts wipe memory |
| Operator nonce queue | Rebuild from on-chain state on startup; Railway restart = fresh process |
| WebSocket auth header | Ronin RPC WS requires `X-API-Key`; set as sealed Railway env var |
| Bind a `::` no `0.0.0.0` | Private networking dual-stack (IPv4+IPv6 nuevo / IPv6-only legacy) — bind a todas las interfaces |
| Reliability mitigation | Worker reconstruye estado on-chain en startup (Ronin events). NO depender de Railway uptime para correctness — el worker debe ser idempotente y crash-safe |
| Log shipping | Railway sin log drain nativo. Deployar **Locomotive** (mismo proyecto que worker) o app-side via Sentry SDK |
| IaC SDK migration | Config as Code sunsetting Dec 1 2026. Planear migration a IaC SDK. Ver Platform Updates §9a. |
| Redis HA (ago 2026) | Railway ahora ofrece Redis HA (Sentinel + HAProxy) via Service → Database → Config → High Availability. Convertir service existente a cluster con failover automatico. Endpoint vars actualizadas automaticamente. Hardcoded connection strings requieren update manual. Ver §9a. |
| Railpack devEngines (v0.38.0) | `devEngines` en package.json tiene precedencia sobre `engines` y `.nvmrc`. Si la raiz del monorepo tiene `devEngines.node` o `devEngines.pnpm`, esos valores ganan. Verificar que no haya conflictos. [fuente: https://github.com/railwayapp/railpack/releases/tag/v0.38.0] |
| Railpack pnpm via Mise (v0.38.0) | pnpm se instala via Mise, no Corepack. No afecta el behavior del build pero puede cambiar la version de pnpm resuelta si hay pinning via Corepack que ya no aplica. [fuente: https://github.com/railwayapp/railpack/releases/tag/v0.38.0] |

---

## 17. Reference Map

| File / Location | Purpose |
|----------------|---------|
| `apps/worker/railway.toml` | Worker service Railway config |
| `apps/worker/src/index.ts` | Entry point — must use `process.env.PORT` |
| `apps/worker/src/health.ts` | `GET /health` endpoint for Railway health check |
| `.railwayignore` | Files excluded from `railway up` uploads |
| `packages/shared/` | Shared types/constants — included in `watchPatterns` |
| Railway dashboard → Variables | Set `RONIN_RPC_URL`, `VAULT_ADDRESS`, `SENTRY_DSN`, etc. |
| Railway dashboard → Networking | TCP proxy config, custom domains, private networking |
| Railway dashboard → Deployments | Rollback, build logs, deployment history |
| `references/troubleshooting.md` | Tabla situacional de problemas + tabla de anti-patrones |

## 18. Vercel Delta (Split Deploy — Web)

CryptoDuels usa deploy split: Vercel para `apps/web`, Railway para `apps/worker`.

### Vercel v58.0.0 (2026-07-27) — Breaking Changes

- **`VERCEL_TOML_CONFIG_ENABLED` feature flag REMOVED** — `vercel.toml` support is now always enabled. No feature flag needed.
- **`proxy.entrypoint` + `proxy.matcher`** — Node.js Routing Middleware entrypoints via `proxy.entrypoint`, with optional path matching via `proxy.matcher`. The matcher may be configured in the entrypoint source or `vercel.json`, but not both.
- **Connect connectors targetable by slug/stable ID** — attaching Connect connectors to project custom environments.
- **Custom-environment targeting for Connex trigger destinations**.

### Vercel CLI — CryptoDuels Usage

```bash
# Deploy web app (root directory: apps/web)
cd apps/web && npx vercel --prod

# Deploy with vercel.toml (always enabled since v58)
# vercel.toml structure:
# [build]
# command = "pnpm turbo build --filter=web"
# [outputDirectory]
# path = ".next"
# [framework]
# name = "nextjs"
```

**Reference**: https://github.com/vercel/vercel/releases (v58.0.0 = latest, 2026-07-27)
