# railway-general-knowledge — reference material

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
- **One-click Postgres major version upgrades** (Sep 11 2026) — upgrade from dashboard without manual dump/restore or downtime planning. Railway handles the in-place migration.
  - **CryptoDuels impact**: No aplica actualmente (Redis-backed), pero relevante si se agrega Postgres para auditoría de duels, historial on-chain, o logging de analytics.
  - **Reference**: https://railway.com/changelog/2026-09-11-one-click-postgres-major-version-upgrades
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

### Railway Sandboxes (GA — Sep 18 2026)

- Sandboxes now generally available — ephemeral, pre-built dev environments from a branch or commit
- Auto-destroyed after 24h idle or 72h max lifetime (configurable)
- Each sandbox gets its own project, services, Redis, Postgres, domains, and variables
- Perfect for PR-based development: `railway sandbox` spins up a full copy of the prod-like environment
- **CryptoDuels impact**: Podria reemplazar Focused PR Environments para entornos de desarrollo aislados por feature branch. Cada sandbox es un proyecto completo con sus propios services y variables.
- **Reference**: https://railway.com/changelog/2026-09-18-railway-sandboxes

### Railway iOS / Mobile App

- Railway iOS app available — deploy, view logs, manage variables, and trigger deploys from mobile
- Also available for Android via web progressive app
- **Reference**: https://railway.com/changelog/2026-06-19-railway-mobile-app-for-ios

### Railway for iOS (May 15 2026)

- Mobile deployment capability — trigger deploys, check logs, manage services from iOS
- Full OAuth login with `railway login` session sync
- **Reference**: https://railway.com/changelog/2026-05-15-railway-for-ios

### Railway Agent CLI (May 2026)

- `railway setup agent` — auto-installs the `use-railway` skill for Claude Code, Cursor, OpenCode, OpenAI Codex, Factory Droid, and GitHub Copilot, and configures the Railway MCP server
- Idempotent — safe to re-run
- **Reference**: https://docs.railway.com/ai/agent-setup

### Chat Agent Sandbox (May 22 2026)

- Railway Agent runs in an isolated sandbox — no access to your codebase, variables, or production services unless explicitly granted
- Sandboxed agent can still deploy, read logs, and run commands — but cannot access secrets or production resources without approval
- **Reference**: https://railway.com/changelog/2026-05-22-chat-agent-sandbox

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

- Connect Notion, Linear, Servicios de error tracking via OAuth, or custom remote MCP server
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
| Servicio de error tracking | Trazas y stack traces (integrate via vendor DSN env var) |
| Datadog/Grafana | External APM (Railway has no built-in APM) |

### Log Drains — Railway NO tiene log drain nativo

Railway **NO** ofrece un log drain (forward stdout a un intake URL externo). Opciones para shippear logs:

| Opcion | Pros | Cons |
|--------|------|------|
| **Locomotive** (template oficial Railway) | Plug-and-play, env-var driven, auto-metadata (project/service/env), modos Axiom / SigNoz / OTel HTTP | Refresh metadata cada 10–20 min (nombres pueden quedar stale al renombrar); debe deployarse en el mismo proyecto que el servicio cuyos logs ship |
| **Vector / Fluent Bit** sidecar | Maximo control, multi-destino | Ops overhead — gestionar otro contenedor |
| **App-side** (vendor SDK / OTel) | Sin infraestructura extra | Acoplas codigo a vendor; no captura logs nativos del runtime de Railway |

**Locomotive env vars clave**: `LOCOMOTIVE_ENABLE_HTTP_LOGS=true` (logs HTTP), `LOCOMOTIVE_ENABLE_DEPLOY_LOGS=true` (build/deploy logs), `LOCOMOTIVE_MODE=axiom|signoz|otel_http`, mas las credenciales del destino. Para integraciones de error tracking, usar los headers/env vars del proveedor. Para OTel self-hosted (SigNoz on-prem, etc.) usar `otel_http` con la URL del Collector.

**CryptoDuels recomendacion**: Sistema de error tracking + Locomotive a Axiom (logs estructurados de duels/withdrawals/operator tx) — los wide-events del worker deben ir a un sistema queryable, NO solo al dashboard de Railway.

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
| Log shipping | Railway sin log drain nativo. Deployar **Locomotive** (mismo proyecto que worker) o app-side via error tracking SDK |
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
| Railway dashboard → Variables | Set `RONIN_RPC_URL`, `VAULT_ADDRESS`, error tracking DSN, etc. |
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
