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

> 9a. Platform Updates (sep → nov 2026) moved to [platform-updates-2026.md](platform-updates-2026.md).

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
| Type | HTTP only (`healthcheckPath` en Config as Code, `healthcheck` en IaC; debe devolver 200) |
| Default timeout | 300 seconds |
| Zero-downtime | Old deploy stays live until new replica passes health check |
| Health check origin | Requests come from `healthcheck.railway.app` — whitelist if needed |
| External monitoring | Railway has no built-in uptime monitoring; use Uptime Kuma or Better Uptime |
| Worker health endpoint | `apps/worker/src/health/server.ts` sirve `/healthz` (liveness, siempre 200 si el proceso vive), `/readyz` (readiness → 503 cuando degradado), `/metricsz`, `/sloz`, `/activityz`. Railway apunta a **`/healthz`**: un readiness como healthcheck reiniciaría el worker en un pico de carga, que es peor que el pico |

```typescript
// apps/worker/src/health/server.ts — patrón real (no una ruta única /health)
case '/healthz':  // liveness: Railway healthcheckPath
case '/readyz':   // readiness: 200 ready / 503 degraded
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
| IaC migration | **Completada** en este repo: `.railway/railway.ts` es la fuente de verdad y `scripts/check-railway-iac.mjs` la gatea. Config as Code (`railway.json`/`railway.toml`) está deprecado con hard cutoff 2027-01-01. Railway **no aplica** el archivo en el deploy: `railway config apply`. Ver §9a y [`iac-sdk.md`](iac-sdk.md). |
| Rotación post-incidente (21-oct-2026) | Secretos en Railway anteriores al 21-oct se consideran expuestos: rotar + redeployar. Los valores literales (`preserve()`) **no** se redeployan solos. Ver `SKILL.md` §7a. [fuente: https://blog.railway.com/p/preliminary-report-october-security-incident] |
| Redis HA (ago 2026) | Railway ahora ofrece Redis HA (Sentinel + HAProxy) via Service → Database → Config → High Availability. Convertir service existente a cluster con failover automatico. Endpoint vars actualizadas automaticamente. Hardcoded connection strings requieren update manual. Ver §9a. |
| Railpack devEngines (v0.38.0) | `devEngines` en package.json tiene precedencia sobre `engines` y `.nvmrc`. Si la raiz del monorepo tiene `devEngines.node` o `devEngines.pnpm`, esos valores ganan. Verificar que no haya conflictos. [fuente: https://github.com/railwayapp/railpack/releases/tag/v0.38.0] |
| Railpack pnpm via Mise (v0.38.0) | pnpm se instala via Mise, no Corepack. No afecta el behavior del build pero puede cambiar la version de pnpm resuelta si hay pinning via Corepack que ya no aplica. [fuente: https://github.com/railwayapp/railpack/releases/tag/v0.38.0] |

---

## 17. Reference Map

| File / Location | Purpose |
|----------------|---------|
| `.railway/railway.ts` | **Fuente de verdad** de la infraestructura del worker (IaC SDK); se aplica con `railway config apply`, no en el deploy |
| `scripts/check-railway-iac.mjs` | Gate de drift de IaC (corre en `.github/workflows/hooks.yml`) |
| `apps/worker/Dockerfile` | Imagen multistage con el binario Stockfish en `/app/bin` |
| `apps/worker/src/index.ts` | Entry point — must use `process.env.PORT` |
| `apps/worker/src/health/server.ts` | `/healthz` (liveness, healthcheck de Railway), `/readyz`, `/metricsz`, `/sloz` |
| `.railwayignore` | Files excluded from `railway up` uploads |
| `packages/shared/` | Shared types/constants — included in `watchPatterns` |
| `references/iac-sdk.md` | DSL IaC + comandos `railway config` + gate de drift |
| Railway dashboard → Variables | Set `RONIN_RPC_URL`, `VAULT_ADDRESS`, error tracking DSN, etc. |
| Railway dashboard → Networking | TCP proxy config, custom domains, private networking |
| Railway dashboard → Deployments | Rollback, build logs, deployment history |
| `references/troubleshooting.md` | Tabla situacional de problemas + tabla de anti-patrones |

## 18. Vercel Delta (Split Deploy — Web)

CryptoDuels usa deploy split: Vercel para `apps/web`, Railway para `apps/worker`.

**Daemons (Vercel, Public Beta nov-2026)**: se evalúa como alternativa al worker y **no se migra** —
los bindings documentados son HTTP y no hay garantía primaria de session affinity / upgrades WS
bidireccionales; además consume Provisioned Memory en idle, el peor caso para un WS worker.
Railway sigue siendo la fuente de verdad del worker; si esa evaluación se reabre, se decide en la
skill `deploy-to-vercel` y este archivo solo refleja el resultado.
[fuente: https://vercel.com/docs/daemons]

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
