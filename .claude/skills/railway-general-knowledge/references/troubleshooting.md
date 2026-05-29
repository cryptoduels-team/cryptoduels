# Railway Troubleshooting & Anti-Patterns

> Referencia situacional. Consultar cuando algo falla en deploy, build, runtime o networking. Para flujo principal y CryptoDuels gotchas, ver `SKILL.md`.

## ioredis + Private Networking — Snippet Obligatorio

Worker a Redis via `redis.railway.internal` REQUIERE `family: 0`. Sin esto, falla en legacy envs (IPv6-only) y puede fallar en nuevos (dual-stack). Ademas, el DNS privado tarda ~3s al arrancar — usar `retryStrategy` para absorber ese delay.

```typescript
// apps/worker/src/redis.ts — CryptoDuels
import Redis from 'ioredis';

export const redis = new Redis(process.env.REDIS_URL!, {
  family: 0,              // OBLIGATORIO: resuelve IPv4 e IPv6 (Railway private network)
  maxRetriesPerRequest: null,
  enableOfflineQueue: true,
  retryStrategy: (times) => {
    // DNS resolver privado tarda ~3s al arrancar — absorber con backoff
    if (times > 10) return null; // abandona despues de 10 intentos
    return Math.min(times * 300, 3000);
  },
});
```

**Env var**: `REDIS_URL` = `redis://default:<password>@redis.railway.internal:6379` (URL de Railway dashboard → service → Connect).

## `railway metrics` — Flags de referencia (may 2026)

```bash
railway metrics                          # Última hora (default)
railway metrics --since 6h               # Últimas 6 horas; también acepta --since 7d
railway metrics --cpu --memory           # Solo CPU y RAM
railway metrics --http --path /health    # Métricas HTTP filtradas por ruta
railway metrics --http --method POST     # Filtrar por método HTTP
railway metrics --all                    # Tabla compacta: todos los servicios
railway metrics --watch                  # TUI live con charts en tiempo real
railway metrics --json                   # JSON estructurado (útil para CI/scripts)
railway metrics --raw --json             # Raw data para scripting avanzado
```

> **NOTA WS**: `--http` excluye tráfico WebSocket desde abr-2026. Para el worker CryptoDuels: usar `--http` para latencias REST, `railway metrics` sin flags para carga total (WS incluido).

## Comandos de agente y MCP (abr 2026)

| Comando | Propósito |
|---------|-----------|
| `railway mcp install` | Configura MCP local para Claude Code, Cursor, Codex, OpenCode |
| `railway skills install` | Instala railway skill en `~/.agents/skills`; `--agent <name>` para target específico |
| `railway skills update` | Actualiza skills instaladas |
| `railway skills remove` | Desinstala skills |
| `railway shell` | Shell local cargado con variables Railway (alternativa ergonómica a `railway run`) |
| `railway setup agent` | Auto-configura Railway para agentes detectados en la máquina (one-shot) |

Remote MCP (`mcp.railway.com`): conectar desde Claude Code con `claude mcp add railway --transport http https://mcp.railway.com`. Auth via OAuth, 7 tools disponibles incluyendo `railway-agent` escape hatch.

## Redis Template Version

| Template | Version | Comando Railway |
|----------|---------|----------------|
| Official (desactualizado) | Redis 7.x | `railway deploy --template redis` |
| Community-maintained | Redis 8.6.1 | Buscar "redis-maintained" en Railway templates |
| Redis Stack | Redis 8.2.1 + RedisInsight | Buscar "redis-stack" en Railway templates |

**Para CryptoDuels**: usar community-maintained (8.6.1) — necesario si `redis-patterns` Q2 usa HGETEX (requiere Redis 8+). El template oficial está varias versiones atras.

## Troubleshooting

| Problem | Cause | Fix |
|---------|-------|-----|
| Build fails: "command not found: turbo" | `turbo` not in PATH during build | Add `pnpm` prefix: `pnpm turbo build --filter=worker` |
| ioredis reconnecting / FATAL Redis connect | `family` not set; IPv6-only private network | `new Redis(url, { family: 0 })` — ver snippet arriba |
| DNS privado no resuelve al arrancar | Railway DNS resolver tarda ~3s | `retryStrategy` con backoff (ver snippet); no usar `lazyConnect` sin retry |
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
| App fails to bind on legacy env | Bound a `0.0.0.0` solo | Cambia a `::` (dual-stack) — IPv6-only legacy envs lo requieren |
| IPv6 outbound falla con `ENETUNREACH` | Outbound IPv6 desactivado (default) | Activar en Settings → Networking → Enable Outbound IPv6 + redeploy. GA para todos los workspaces desde abr-2026; IPv4 sigue en paralelo al activarlo. |
| Stale service name en logs (Locomotive) | Metadata cache 10–20 min | Esperar refresh o reiniciar Locomotive; aplica solo si renombraste el servicio |

---

## Anti-Patterns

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
| Bind a `0.0.0.0` (legado) | Bind a `::` para soportar dual-stack y legacy IPv6-only envs |
| Confiar solo en `railway logs` para auditoria | Shipear a Axiom/Sentry/SigNoz via Locomotive — el dashboard no es queryable a largo plazo |
| Asumir que Railway = uptime garantizado | Worker idempotente + on-chain state recovery. GCP outage 19-may-2026: ~8h plataforma caída (control plane GCP suspendido, edge proxies fallaron al expirar cache rutas). Ver `references/railway-metal.md` |
