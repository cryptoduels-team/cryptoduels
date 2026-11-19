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
| Stale service name en logs (Locomotive) | Metadata cache 10–20 min | Esperar refresh o reiniciar Locomotive; aplica solo si renombraste el servicio |
| Cloud Agent session no aparece | `railway ca` requiere auth; anon deploys no crean sessions persistentes | Verificar `railway login` y plan activo |
| IaC SDK: `railway.toml` no reconocido en nuevo proyecto | Los servicios nuevos no pueden optar a Config as Code (hard cutoff 2026-12-01) | Migrar con `railway config migrate` → https://docs.railway.com/infrastructure-as-code. **CryptoDuels**: ya migrado a `.railway/railway.ts`. |
| Sandboxes GA (Sep 18 2026) | `railway sandbox` crea entornos ephemerales auto-destruidos tras 24h | Ideal para PR workflows — reemplaza Focused PR Environments en algunos casos

---

## Config as Code → IaC SDK Migration (COMPLETADA)

Config as Code (`railway.json` / `railway.toml`) está **deprecado** y sus archivos dejan de leerse
el **2026-12-01**; los servicios nuevos no pueden optar a ese sistema.
[fuente: https://docs.railway.com/infrastructure-as-code]

- **CryptoDuels**: MIGRADO — `.railway/railway.ts` con `defineRailway()`, `service()`, `partial`,
  `preserve()` para secretos; gate en `scripts/check-railway-iac.mjs`.
- **Trampa principal**: el archivo **no** se aplica en el deploy. `git push` construye y despliega
  la imagen, pero la infraestructura (variables, healthcheck, builder, réplicas) solo cambia con
  `railway config plan` + `railway config apply`. Un merge "que no hace nada" suele ser esto.
- `railway config migrate status` dice qué servicio sigue en el sistema viejo; `cutover` hace el
  switch y `undo` lo revierte. Detalle en [`iac-sdk.md`](iac-sdk.md).

---

## Incidente de seguridad 21-oct-2026 — qué revisar

| Síntoma / pregunta | Qué hacer |
|---|---|
| "¿Tengo que rotar algo?" | Sí: secretos guardados en Railway antes del 21-oct (en este repo `OPERATOR_PRIVATE_KEY`, `BOT_PRIVATE_KEY`, headers de Axiom, `REDIS_URL`), más los tokens de CI/workspace. Ver `SKILL.md` §7a |
| Roté `REDIS_URL` y el worker sigue con la vieja | El valor es literal (`preserve()`), no `${{...}}`: el redeploy automático no aplica. Actualizar la variable y redeployar |
| Un servicio no se redeployó al regenerar la password de la DB | Solo se redeployan los servicios que referencian la credencial por variable de Railway [fuente: https://railway.com/changelog/2026-10-30-automatic-security-updates] |
| ¿Puedo consultar quién creó un token? | Workspace Settings → Tokens (desde 5-nov-2026), con audit log de creación/revocación [fuente: https://railway.com/changelog/2026-11-06-workspace-token-management] |
| La CA de Redis expone acceso público | Quitar TCP proxy y dominio público: el worker entra por `redis.railway.internal`, nunca por internet |

---

## Redis HA — Migration Considerations

Converting a standalone Redis service to HA (Sentinel + HAProxy):
- **Connection endpoints change** — variable references auto-updated, hardcoded URLs break
- **Active connections dropped** during conversion (like any deploy)
- **Setup**: Database → Config → High Availability → "Convert to HA"
- **CryptoDuels**: si el worker usa `REDIS_URL` como env var (no hardcoded), la conversion es transparente tras redeploy
- **Reference**: https://docs.railway.com/databases/redis-ha

---

## Anti-Patterns

| Do NOT | Do Instead |
|--------|-----------|
| Hardcode `PORT=8080` | `const port = process.env.PORT ?? 8080` |
| Store session/nonce state in-memory only | Use Redis or DB for persistent state |
| Enable scale-to-zero on WS worker | Set `sleepApplication = false` |
| Set `rootDirectory` in monorepo | Use `buildCommand` with `--filter` instead |
| Commit secrets to `railway.toml` | Variables en Railway o `preserve()` en `.railway/railway.ts` |
| Use `ON_FAILURE` for critical worker | Use `ALWAYS` (paid) for guaranteed uptime |
| Ignore `drainingSeconds` | Set 20–60s for graceful WS connection drain |
| Use volume for ephemeral worker data | Volumes block zero-downtime; use external store |
| Hardcode contract addresses | Set per-environment Railway vars; reference in code |
| Deploy from local with `railway up` in CI | Use GitHub integration for reproducible CI deploys |
| Bind a `0.0.0.0` (legado) | Bind a `::` para soportar dual-stack y legacy IPv6-only envs |
| Confiar solo en `railway logs` para auditoria | Shipear a Axiom/SigNoz via Locomotive — el dashboard no es queryable a largo plazo |
| Asumir que Railway = uptime garantizado | Worker idempotente + on-chain state recovery; Railway tuvo incidentes (20-nov-2025 queue de deploys; 21-oct-2026 acceso a sistemas internos con rotación de credenciales obligatoria) |
| Rely on Config as Code (deprecated) | Sunsetting Dec 1 2026. Migrar a IaC SDK antes de deadline |
