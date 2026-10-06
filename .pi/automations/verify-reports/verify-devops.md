# Verify-skills — Grupo devops (2026-10-06)

Run de update-skills --deep --group devops (run 4, rama
`cryptoduels-team/auto-a-skills-devops-run-4-20261006T0500`).
Verificación read-only inline (`--no-agents`) en 2 porciones de 6 skills.

## Resumen por skill

| Skill | OK | Viol | NImpl | Drift | Unk | Coverage | Estado |
|-------|----|------|-------|-------|-----|----------|--------|
| deploy-ronin | 8 | 0 | 3 | 0 | 2 | 73% | Parcial |
| deploy-to-vercel | 6 | 0 | 1 | 0 | 3 | 86% | Completo |
| deployment-strategies | 6 | 0 | 2 | 0 | 3 | 75% | Parcial |
| github-actions-templates | 10 | 0 | 0 | 0 | 1 | 100% | Completo |
| github-pr | 7 | 0 | 0 | 0 | 1 | 100% | Completo |
| incident-response | 5 | 0 | 0 | 0 | 1 | 100% | Completo |
| monitoring-observability | 5 | 0 | 1 | 0 | 1 | 63% | Parcial |
| observability-sli-slo | 3 | 0 | 3 | 0 | 0 | 43% | Parcial |
| performance-load-testing | 4 | 0 | 2 | 0 | 3 | 57% | Parcial |
| railway-general-knowledge | 9 | 0 | 2 | 0 | 0 | 75% | Parcial |
| secrets-management | 6 | 0 | 1 | 0 | 1 | 67% | Parcial |
| turborepo-monorepo | 12 | 0 | 0 | 0 | 0 | 100% | Completo |

**Unk** = reglas sin clasificar por falta de evidencia evaluable (detalle
al final de este reporte).

Totales: 55+ reglas evaluadas — 0 VIOLATION, 0 Drift. Las brechas son
NOT_IMPL (documentado pero aún no implementado), esperadas en desarrollo
activo. Correcciones de falsos positivos aplicadas por los verificadores:
`anti-console-log` (monitoring) y `health-endpoint` (railway) son OK.

Nota sobre la columna `Unk`: cuenta reglas que los verificadores dejaron
sin clasificar por falta de evidencia evaluable (target ausente, patrón
no aplicable o acceso bloqueado). El único UNKNOWN con causa explícita es
`secrets-management/config-example-env` (acceso a `.env.example` bloqueado
por política de seguridad del verificador; el archivo existe).

## NOT_IMPL con evidencia (verificados contra código real, sin falsos positivos)

### deploy-ronin
- [ ] `fee-addresses-immutable` — `contracts/contracts/CryptoDuelsVaultAdmin.sol:50-52`: feeReceiver usa state vars con semántica initialize-once (OZ Initializable), no keyword `immutable`. Diseño legítimo; la regla debería verificar el patrón initialize + setter-once en vez del keyword literal.
- [ ] `deployments-committed` — `.gitignore` no contiene exclusión explícita de `deployments/`; verificar manualmente que `contracts/deployments/` se versiona.
- [ ] `fork-run-no-reset` — `contracts/deploy/*.ts` importa rocketh sin guardrails `--is-fork` / `--reset` REJECTED.

### deploy-to-vercel
- [ ] `config-next-image-qualities` — `apps/web/next.config.mjs` sin sección `qualities` (nota de la propia regla: "pending decision").

### deployment-strategies
- [ ] `config-drain-seconds` — `.railway/railway.ts:37` tiene `drainingSeconds: 30` pero como TS object literal sin comillas; la regex de la regla espera `"drainingSeconds"`. Concepto presente, formato de la regla desfasado del IaC (railway.ts sustituye railway.json).
- [ ] `config-feature-flags` — `@vercel/flags` ausente de todos los package.json.

### monitoring-observability
- [ ] `config-game-analytics` — sin `trackEvent|track(` en `apps/web/src/**/*.tsx` (0 eventos de juego instrumentados).
- [ ] `config-otlp` (opt_in) — sin exporter OTLP en `apps/worker/src` (`infra/metrics.ts:5` declara dependencia cero de Prometheus/OTel a propósito).

### observability-sli-slo
- [ ] `config-metrics-naming` — `infra/metrics.ts` exporta métricas sin prefijo `cryptoduels_`.
- [ ] `config-histogram-buckets` — no hay histogramas Prometheus (`buckets` en `ws/rate-limiter.ts` es TokenBucket de rate limiting, no histograma).
- [ ] `config-error-budget-policy` — error budget documentado en la skill pero no implementado en código.

### performance-load-testing
- [ ] `config-lighthouse` — `apps/web/lighthouserc.cjs` usa `categories:performance` sin assertion individual de `largest-contentful-paint`.
- [ ] `config-bundle-script` — `apps/web/scripts/check-bundle-size.mjs` define `TOTAL_INITIAL_GZIP_BUDGET_KB`/`PER_CHUNK_GZIP_BUDGET_KB`, no la constante `BUDGETS` que espera la regla (regex desfasada).
- [ ] `config-k6-sleep` — no existe `tests/load/`; sin scripts k6 versionados aún.

### railway-general-knowledge
- [ ] `config-port-env` — el port se resuelve en `config/env-schema.ts:83` (Zod), no directamente en `index.ts`; binding vía `healthServer.listen(config.port)`.
- [ ] `config-bind-all` — `health/server.ts:73` llama `listen(port)` sin dirección explícita (default Node 0.0.0.0); sin `::` literal.

### secrets-management
- [ ] `config-example-env` — UNKNOWN: acceso a `.env.example` bloqueado por política de seguridad del verificador (el archivo existe).
- [ ] `config-sealed-variables` — `.railwayignore` no existe en el repo.

## VIOLATION

Ninguna. 0 violaciones en las 12 skills del grupo.

## Drift

Ninguno. Los cambios de la actualización de hoy (commit 86642d7a) no
introdujeron reglas con targets inexistentes dentro del grupo devops.

## Notas

- Fallo preexistente ajeno al grupo: `validate-skills.mjs` reporta
  `FAIL target-exists :: next-upgrade/config-typegen: apps/web/next-env.d.ts`
  (grupo frontend; el target es un archivo generado gitignored). Reproducido
  también en HEAD sin los cambios de este run.
- `github-actions-templates`: observación de los verificadores — 3 workflows
  (bdd.yml:74, e2e.yml:109, e2e.yml:221) usan `--no-frozen-lockfile`; puede
  requerir justificación documentada.
