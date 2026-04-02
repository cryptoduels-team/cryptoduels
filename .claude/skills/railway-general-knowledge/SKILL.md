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

> Verificado: 2026-04-01. Railway Q1 2026: $100M Series B (Jan 23), Architecture View, Focused PR Environments, magic domains, deploy-less horizontal scaling, DB metrics, network flows, zero-downtime volume resizing, new dashboard layout (Mar 20), smart diagnosis, DNS management. CLI: enforce 2FA, updated command structure. Railpack ya documentado.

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
| Node default | v22 | Varies |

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

## 5. Monorepo Config (CryptoDuels-specific)

**Strategy:** Keep a single Railway project linked to the monorepo root. Each Railway service declares its own `buildCommand` and `startCommand`. Do NOT set `rootDirectory` — Turborepo needs the full repo context.

### Example `railway.toml` for `apps/worker/` (Railpack)

```toml
[build]
builder = "RAILPACK"
buildCommand = "npx turbo run build --filter=worker --env-mode=loose"
watchPatterns = ["apps/worker/**", "packages/shared/**"]

[deploy]
startCommand = "node apps/worker/dist/index.js"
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
    "buildCommand": "npx turbo run build --filter=worker --env-mode=loose",
    "watchPatterns": ["apps/worker/**", "packages/shared/**"]
  },
  "deploy": {
    "startCommand": "node apps/worker/dist/index.js",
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
| `pnpm` not found during build | Railpack auto-detects; ensure `packageManager` in `package.json` is set |
| Turbo cache stale | Set `TURBO_REMOTE_ONLY=1` or disable cache on Railway |
| Railpack Node version | Defaults to Node 22. Pin via `engines.node` in `package.json` or `.nvmrc` |

---

## 6. Services & Networking

### Private Networking

- Format: `<service-name>.railway.internal` (WireGuard-encrypted, free)
- Only accessible from within the same Railway project
- Use for worker↔database, worker↔Redis, etc.

### Reference Variables (cross-service)

```
${{ServiceName.VARIABLE_NAME}}    # Reference another service's var
${{shared.VARIABLE_NAME}}         # Reference shared variable set
```

### TCP Proxy (non-HTTP public access)

- Required for raw TCP, custom protocols, non-HTTP WebSocket on a separate port
- Configure in service Settings → Networking → TCP Proxy
- Railway assigns a public host + random port; use `RAILWAY_TCP_PROXY_DOMAIN` / `RAILWAY_TCP_PROXY_PORT`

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
| `RAILWAY_ENVIRONMENT_NAME` | `production`, `staging`, etc. |
| `RAILWAY_SERVICE_NAME` | Service name |
| `RAILWAY_PROJECT_NAME` | Project name |
| `RAILWAY_GIT_COMMIT_SHA` | Current deploy commit hash |
| `RAILWAY_GIT_BRANCH` | Branch that triggered deploy |
| `RAILWAY_REPLICA_ID` | ID of current replica |
| `RAILWAY_VOLUME_NAME` | Mounted volume name (if any) |
| `RAILWAY_VOLUME_MOUNT_PATH` | Volume mount path (if any) |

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
| Deploy | `railway deploy` | Trigger deploy from linked GitHub |
| Deploy | `railway rollback` | Rollback to previous deployment |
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
| Networking | `railway domain` | Manage domains |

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

## 10. Volumes & Persistence

```bash
railway volume add                    # Interactive volume creation
railway volume add --mount /data      # Specify mount path
```

| Item | Detail |
|------|--------|
| Default storage | Ephemeral — wiped on each deploy |
| Volumes | Persistent across deploys; survives restarts |
| Zero-downtime caveat | Volumes **prevent** zero-downtime deploys (only one replica can mount) |
| Volume env vars | `RAILWAY_VOLUME_NAME`, `RAILWAY_VOLUME_MOUNT_PATH` auto-injected |
| Alternative | Use external DB/Redis instead of volumes for stateful data |

---

## 11. Scaling & Resources

| Feature | Detail |
|---------|--------|
| Auto-scaling | Enabled by default; no config needed |
| Manual replicas | `numReplicas` in `railway.toml` or `railway scale --replicas N` |
| Multi-region | `multiRegionConfig` in `railway.toml`; specify region + replica count |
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

---

## 15. Troubleshooting

| Problem | Cause | Fix |
|---------|-------|-----|
| Build fails: "command not found: turbo" | `turbo` not in PATH during build | Add `npx` prefix: `npx turbo run build` |
| Health check timeout | Slow startup or wrong port | Ensure `process.env.PORT` used; increase `healthcheckTimeout` |
| WS connections drop on deploy | No drain period | Add `drainingSeconds = 30` in `railway.toml` |
| Env vars not visible in turbo tasks | Turbo strict env mode | Add `--env-mode=loose` to build command |
| Service loops crashing | `restartPolicyType = "ON_FAILURE"` + bug | Fix bug; temporarily use `NEVER` to inspect logs |
| Volume prevents zero-downtime | Single-mount volumes block swap | Use external DB or accept downtime during volume deploys |
| TCP proxy port changes on redeploy | Railway assigns new port | Always read `RAILWAY_TCP_PROXY_PORT` env var at runtime |
| Private networking unreachable | Service name mismatch | Verify exact service name in dashboard → use `<exact-name>.railway.internal` |
| PR env uses production secrets | Shared variable set | Override secrets in `[environments.pr]` with safe test values |
| Scale-to-zero kills WS worker | Default idle sleep enabled | Set `sleepApplication = false` (or leave unset); verify in service settings |
| `railway up` uploads entire monorepo | No `.railwayignore` | Add `.railwayignore` mirroring `.gitignore` + `node_modules` |
| Cross-service deploys triggered | No `watchPatterns` set | Add `watchPatterns = ["apps/worker/**", "packages/shared/**"]` |
| Railpack using wrong Node version | Default is Node 22 | Pin via `.nvmrc` or `engines.node` in `package.json`; Railpack reads both |
| Railpack config not found | `railway.json` not in root | Railway does not follow rootDirectory for config — use absolute path from repo root |
| Build still using Nixpacks | Service was created before Railpack default | Set `"builder": "RAILPACK"` in `railway.json` or update service settings in dashboard |

---

## 16. Gotchas — CryptoDuels

| Gotcha | Detail |
|--------|--------|
| PORT must be dynamic | Always `process.env.PORT` — never hardcode 3000/8080 |
| WS + HTTP same port | Railway routes HTTP Upgrade on the single PORT; no extra config |
| `restartPolicyType = "ALWAYS"` | Required for persistent WS worker; paid plan feature |
| No scale-to-zero | `sleepApplication = false` — WS connections must stay alive |
| Ronin RPC as env var | `RONIN_RPC_URL` env var per environment (mainnet vs Saigon testnet) |
| Contract addresses as env vars | `USDC_ADDRESS`, `VRF_ADDRESS`, `VAULT_ADDRESS` — set per Railway environment |
| Private networking for DB | Worker → DB via `<db-service>.railway.internal`, not public URL |
| Turbo env-mode | `--env-mode=loose` so `RONIN_RPC_URL` etc. pass through to turbo tasks |
| Graceful WS disconnect | `drainingSeconds = 30` — allows in-flight duels to complete before shutdown |
| SIWE nonce state | Store nonces in Redis/DB, not in-memory — restarts wipe memory |
| Operator nonce queue | Rebuild from on-chain state on startup; Railway restart = fresh process |
| WebSocket auth header | Ronin RPC WS requires `X-API-Key`; set as sealed Railway env var |

---

## 17. Anti-Patterns

| Do NOT | Do Instead |
|--------|-----------|
| Hardcode `PORT=8080` | `const port = process.env.PORT ?? 8080` |
| Store session/nonce state in-memory only | Use Redis or DB for persistent state |
| Enable scale-to-zero on WS worker | Set `sleepApplication = false` |
| Set `rootDirectory` in monorepo | Use `buildCommand` with `--filter` instead |
| Commit secrets to `railway.toml` | Use `railway variables set` or sealed vars |
| Use `ON_FAILURE` for critical worker | Use `ALWAYS` (paid) for guaranteed uptime |
| Ignore `drainingSeconds` | Set 20–60s for graceful WS connection drain |
| Use volume for ephemeral worker data | Volumes block zero-downtime; use external store |
| Hardcode contract addresses | Set per-environment Railway vars; reference in code |
| Deploy from local with `railway up` in CI | Use GitHub integration for reproducible CI deploys |

---

## 18. Reference Map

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
