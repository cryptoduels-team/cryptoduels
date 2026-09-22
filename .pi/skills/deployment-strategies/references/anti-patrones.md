# deployment-strategies — material de referencia

## Anti-Patrones

| No hagas | Haz |
|---|---|
| Upgrade UUPS en mainnet sin Saigon first | Ring 0 completo en Saigon → Ring 1 mainnet |
| Feature flag que bloquea withdraw/cancel | NEVER-PAUSE invariant — esos paths siempre disponibles |
| Rolling Release sin Skew Protection | Activar Skew Protection siempre — un usuario puede cargar HTML v1 y golpear API v2 |
| Skew Protection sin considerar retention policy | Retention policy limita max age de skew — configurar ambos coherentes |
| TVL cap = 0 tras deploy de contrato | Incrementar TVL cap progresivamente; mantenerlo activo durante Ring 1 |
| Sourcify API v1 post-Sourcify 4.0 | Migrar a API v2; `hardhat-verify` ya usa v2 internamente |
| rocketh `--reset` en modo fork | Eliminar el flag en fork; matar y reiniciar el nodo para reiniciar estado |
| Blue-green flip sin smoke test | Verificar healthcheck Y withdraw alcanzable antes de flip |
| Multi-sig con 1 sola firma en mainnet | Minimo 2/3 firmas para upgrade UUPS |
| Feature flags que nunca se limpian | Ticket de limpieza creado al mismo tiempo que el flag |
| Deploy viernes a las 6pm | Deploy en horario laboral con equipo (aunque sea 1) disponible |
| Rollback manual (revert codigo + redeploy) | Usar rollback de plataforma — instantaneo, inmutable |

---

## GitHub Code Quality (Jul 2026, GA)

GitHub Code Quality is now generally available as of 2026-07-20. It enforces quality gates via repository rulesets, blocking merges/deploys that don't meet defined thresholds. Applicable to CryptoDuels deployment gate in CI/CD.

**Key features aplicables al deploy flow:**
- Quality gates via rulesets — bloquea merge/deploy si no pasa los thresholds definidos
- Organization-level targeting — aplicar reglas a repositorios especificos
- License estimate in public preview — estimar costos de licencias necesarias

**Integrar con deploy strategy:**
- Configurar ruleset que requiera Code Quality check passing — esto se convierte en el gate de Ring 2 antes de producción
- Combinar con Native Deployment Checks de Vercel para duplificar validacion lint+typecheck a dos niveles (GitHub + Vercel)
- Agentic autofix (preview Jul 10) — GitHub puede auto-arreglar code scanning alerts, reduciendo la friccion de fixes post-review

> Cross-ref: `github-actions-templates` para configurar los workflows, `deploy-to-vercel` para Native Deployment Checks

## Monorepo Turborepo — Deploy Selectivo

CryptoDuels es un monorepo con Turborepo ^2.10.7. Cada servicio se despliega de forma independiente:

```
apps/web      → Vercel (Next.js 16 App Router)
apps/worker   → Railway (Node.js WebSocket)
contracts     → Ronin (Solidity, hardhat-deploy)
packages/shared → tipado compartido (sin deploy propio)
```

**Deploy selectivo con `--filter`:**

```bash
# Solo build/deploy web (ignora worker y contracts)
turbo deploy --filter=web

# Solo worker
turbo deploy --filter=worker

# Web + worker (sin contracts)
turbo deploy --filter=web --filter=worker

# Contracts solo (saigon)
turbo deploy --filter=@cryptoduels/contracts
```

**Configuracion turbo.json pipeline para deploy:**

```json
{
  "$schema": "https://turbo.build/schema.json",
  "tasks": {
    "deploy": {
      "dependsOn": ["^build"],
      "inputs": ["src/**", "package.json"],
      "outputLogs": "new-only"
    }
  }
}
```

**Railway con monorepo:** Railway puede deployar directamente desde el monorepo usando `--filter` o especificando el `rootDirectory` en el service config. El worker se deploya desde `apps/worker/`:

```bash
# Railway CLI con directorio raiz especifico
railway deploy --service worker --path apps/worker
```

> Cross-ref: `turborepo-monorepo` para configuracion turbo.json y workspace dependencies

## Related Skills

| Necesidad | Skill |
|---|---|
| CI/CD workflows | `github-actions-templates` |
| Monitoring post-deploy (Speed Insights, logs, alertas) | `monitoring-observability` |
| Performance testing antes de deploy | `performance-load-testing` |
| Resilencia post-deploy (circuit breaker, retry) | `resilience-patterns` |
| Secrets de Vercel/Railway por entorno | `secrets-management` |
| Deploy del worker en Railway | `railway-general-knowledge` |
| Monorepo Turborepo — build pipelines | `turborepo-monorepo` |
| Deploy de contratos Ronin (Saigon/mainnet) | `deploy-ronin` |
| UUPS proxy patterns y storage layout | `uups-proxy-patterns` |
| Multi-sig Gnosis Safe para upgrades | `gnosis-safe-multisig` |
| Rollback plan UI/UX | `redesign-skill` |

> Verificado: 2026-09-22 — Fuentes: vercel.com/docs/rolling-releases (2026-06-30), vercel.com/docs/cli/rolling-release (2026-06-30), vercel.com/docs/instant-rollback (2026-07-07), vercel.com/docs/security/deployment-protection, vercel.com/changelog (2026-08-07), vercel.com/changelog/elastic-build-machines-2026-09-03, docs.railway.com/deployments, docs.railway.com/develop/healthchecks, railway.com/changelog/2026-07-10-feature-flags, docs.openzeppelin.com/contracts/5.x/api/proxy (v5.6.1), docs.skymavis.com/ronin/smart-contracts/reference/guidelines, github.com/NomicFoundation/hardhat/pull/8487 (hardhat 3.13.0), github.com/argotorg/sourcify/pull/2877 (Sourcify 4.0.0), github.com/wighawag/rocketh (hardhat-deploy 2.0.23, rocketh 0.21.0, rocketh-export)
