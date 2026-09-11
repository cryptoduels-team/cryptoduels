# Verify-skills — Grupo devops (2026-09-08)

> Ejecutado como paso final de la automatizacion update-skills --deep --group devops (PR de este run).
> Metodologia: verify-skills --no-agents, 2 sub-agentes (porciones A y B de 6 skills).
> Read-only: no se modifico codigo ni skills durante la verificacion.

## Resumen

- **12 skills verificadas** | 0 VIOLATIONS | 77 NOT_IMPL | 2 DRIFT | 0 Unknown
- Estado dominante: **Pre-impl / Parcial** — el proyecto implementa parcialmente lo documentado; sin violaciones activas.
- Gaps criticos: Sentry SDK no instalado, sin load testing (k6/Lighthouse), sin PR template ni commit-msg hook, sin metricas custom, sin secret scanning en CI.

## Tabla consolidada

| Skill | OK | Viol | NImpl | Drift | Unk | Coverage | Estado |
|---|---|---|---|---|---|---|---|
| turborepo-monorepo | 13 | 0 | 0 | 2 | 0 | 87% | Drift |
| railway-general-knowledge | 5 | 0 | 10 | 0 | 0 | 33% | Parcial |
| deploy-ronin | 8 | 0 | 9 | 0 | 0 | 47% | Parcial |
| deploy-to-vercel | 8 | 0 | 2 | 0 | 0 | 80% | Completo |
| deployment-strategies | 4 | 0 | 5 | 0 | 0 | 44% | Parcial |
| github-actions-templates | 10 | 0 | 4 | 0 | 0 | 71% | Parcial |
| sentry | 2 | 0 | 9 | 0 | 0 | 18% | Pre-impl |
| monitoring-observability | 2 | 0 | 9 | 0 | 0 | 18% | Pre-impl |
| observability-sli-slo | 3 | 0 | 7 | 0 | 0 | 30% | Pre-impl |
| performance-load-testing | 2 | 0 | 8 | 0 | 0 | 20% | Pre-impl |
| secrets-management | 7 | 0 | 6 | 0 | 0 | 54% | Parcial |
| github-pr | 1 | 0 | 7 | 0 | 0 | 13% | Pre-impl |
| **TOTAL** | **65** | **0** | **76** | **2** | **0** | — | — |

## DRIFT (2)

- [ ] `turborepo-monorepo/version-turbo` — package.json:13 tiene `turbo@^2.10.11`, skill referencia `^2.10.12` (1 patch atras; bump bajo riesgo)
- [ ] `turborepo-monorepo/pnpm-lockfile` — lockfileVersion 9.0 en pnpm-lock.yaml:2 (informativo, solo confirmar compatibilidad)

## NOT_IMPL destacados (falsos positivos descartados y clasificados)

### Drift de la skill, no del proyecto (config existe con otro formato/ruta)
- [ ] `railway-general-knowledge`: 8 reglas apuntan a `**/railway.toml` pero el repo usa `railway.json` — RAILPACK, healthcheckPath, drainingSeconds, ALWAYS, sleepApplication, watchPatterns existen y son correctos en railway.json. Corregir paths en rules.yaml.
- [ ] `railway-general-knowledge/anti-permessage-deflate` — falso positivo: `perMessageDeflate: false` en apps/worker/src/ws/server.ts:40 es el valor CORRECTO (prevencion CRIME). La regla tipo anti-pattern greps la keyword sin verificar el valor.
- [ ] `railway-general-knowledge/config-port-env` y `config-bind-all` — viven en bootstrap.ts, no index.ts (ruta de regla desactualizada).
- [ ] `deploy-ronin`: 4 NOT_IMPL por `contracts/scripts/post-deploy/` no existir como directorio (scripts equivalentes en `contracts/scripts/`: configure-tiers.ts, verify-vault-config.ts). Alinear estructura documentada.
- [ ] `github-pr/convention-commit-format` — commitlint 21 + simple-git-hooks activos en el repo; la regla greps el literal "Conventional Commits" en AGENTS.md.

### Gaps reales de implementacion (prioridad sugerida)
- [ ] **Sentry SDK no instalado** en apps/web (`@sentry/nextjs` ausente en package.json) — bloquea 11 reglas de sentry + 3 de monitoring-observability + 2 de observability-sli-slo
- [ ] Sin load testing: no hay `**/tests/load/*.ts` (k6), ni `apps/web/lighthouserc.cjs`, ni `check-bundle-size.mjs` — 8 reglas de performance-load-testing
- [ ] Sin `.github/PULL_REQUEST_TEMPLATE.md` (test plan, rollback plan) ni `.husky/.git-commit-msg` — 7 reglas de github-pr
- [ ] Sin secret scanning en CI: no existe `.github/workflows/secret-scan.yml` ni `.gitleaks.toml`; sin OIDC (`id-token`) en workflows — 4 reglas de secrets-management
- [ ] `.env.example` no existe en raiz (existe el check env-sync en CI pero el archivo base falta) — `secrets-management/config-example-env`
- [ ] Sin metricas custom en worker: no hay prefijo `cryptoduels_`, histogram buckets, ni `Sentry.metrics` — 5 reglas de observability-sli-slo
- [ ] `monitoring-observability`: sin modulo de invariantes en produccion del worker, `correlationId` ausente en logging de operaciones de fondos, sin game analytics (`trackEvent`) en frontend
- [ ] `github-actions-templates`: bdd.yml sin `timeout-minutes`; dependabot.yml sin ecosystem `github-actions`; workflows usan `pnpm/action-setup@v4` (deprecado) en vez de `pnpm/setup@v2`; pnpm version no pinneada en workflows
- [ ] `deployment-strategies`: sin skew protection en next.config.mjs, sin `@vercel/flags`, sin `proxiableUUID` en contratos (hardhat-deploy UUPS lo maneja internamente — validar)

## VIOLATION

Ninguna. 0 violaciones activas en las 12 skills del grupo.

---
- [x] Verificacion ejecutada el 2026-09-08 (2 sub-agentes, porcion A reintentada 1 vez tras resultado vacio)
- [ ] Acciones priorizadas pendientes de planificacion (Sentry SDK, load testing, PR template, secret scanning CI)
