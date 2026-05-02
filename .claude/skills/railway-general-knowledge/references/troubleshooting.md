# Railway Troubleshooting & Anti-Patterns

> Referencia situacional. Consultar cuando algo falla en deploy, build, runtime o networking. Para flujo principal y CryptoDuels gotchas, ver `SKILL.md`.

## Troubleshooting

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
| App fails to bind on legacy env | Bound a `0.0.0.0` solo | Cambia a `::` (dual-stack) — IPv6-only legacy envs lo requieren |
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
| Asumir que Railway = uptime garantizado | Worker idempotente + on-chain state recovery; Railway tuvo incidente 20-nov-2025 que retraso deploys por queue |
