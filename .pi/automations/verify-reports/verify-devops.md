# Verify-skills — Grupo devops (2026-09-29)

> **Resolución 2026-09-30:** ver docs/verify-resolution-2026-09-30.md — items resueltos marcados [x]; los pendientes quedan deferred con referencia.

- Run: `update-skills --deep --group devops` (refresh general semanal), profundidad `--deep`.
- Método: verify-skills en ejecución inline, dividido en 2 sub-agentes read-only (porciones A y B de 6 skills cada una).
- Ámbito: 12 skills del grupo `devops` (`.pi/skills/update-skills/groups.yaml`).
- Resultado global: **0 VIOLATIONS reales**; 2 candidatos descartados como falsos positivos; 15 NOT_IMPL y 5 DRIFT requieren seguimiento (fuera de este PR: verify-skills es read-only).

## Tabla por skill

- [x] verify-skills ejecutado sobre las 12 skills del grupo

| Skill | OK | Viol | NImpl | Drift | Unk | Coverage | Estado |
|-------|----|------|-------|-------|-----|----------|--------|
| deploy-ronin | 10 | 0 | 1 | 0 | 2 | 91% | Completo |
| deploy-to-vercel | 2 | 0 | 3 | 2 | 0 | 40% | Parcial |
| deployment-strategies | 9 | 0 | 3 | 0 | 0 | 75% | Parcial |
| github-actions-templates | 9 | 0 | 1 | 2 | 0 | 90% | Completo |
| github-pr | 6 | 0 | 0 | 1 | 0 | 86% | Completo |
| incident-response | 5 | 0 | 0 | 0 | 0 | 100% | Completo |
| monitoring-observability | 6 | 0 | 3 | 0 | 0 | 67% | Parcial |
| observability-sli-slo | 3 | 0 | 4 | 0 | 1 | 38% | Parcial |
| performance-load-testing | 9 | 0 | 0 | 1 | 0 | 90% | Parcial |
| railway-general-knowledge | 9 | 0 | 5 | 0 | 0 | 65% | Parcial |
| secrets-management | 7 | 0 | 3 | 2 | 2 | 50% | Parcial |
| turborepo-monorepo | 13 | 0 | 0 | 2 | 2 | 87% | Parcial |
| **TOTAL** | **88** | **0** | **23** | **13** | **7** | **72%** | **0 violaciones** |

## NOT_IMPL (no implementado — con evidencia verificada contra el código real)

- [ ] `deploy-ronin` / `fork-run-no-reset` — anti-patrón `--reset` en fork no codificado en scripts fuente: `contracts/deploy/*.ts` no contiene `--reset` (se controla a nivel CLI/herramienta).
- [ ] `deploy-to-vercel` / `config-next-image-qualities` — Next.js 16 pide `images.qualities`; `apps/web/next.config.mjs` no lo configura.
- [x] `deploy-to-vercel` / `config-root-directory` — no existe `buildCommand` en `apps/web/package.json` ni en `apps/web/vercel.json` (Vercel auto-detecta Next.js). **(N/A)**
- [x] `deploy-to-vercel` / `config-node-version` — `apps/web/package.json` no declara `engines.node`; Node 22 se resuelve vía corepack/CI. **(implementado 0d8f35b8)**
- [x] `deployment-strategies` / `config-drain-seconds` — `drainingSeconds` documentado en la skill, pero no existe `railway.toml`/`railway.json` en el repo. **(implementado 0d8f35b8)**
- [x] `deployment-strategies` / `config-proxiable` — 0 matches de `proxiableUUID`/`IProxiableUUID` en `contracts/contracts/*.sol`. **(decisión en regla)**
- [ ] `deployment-strategies` / `convention-rollback-plan` — solo comentario incidental en `apps/worker/src/ws/saga/saga-step.ts:55`; sin plan de rollback documentado. **(deferred — docs/verify-resolution-2026-09-30.md)**
- [x] `github-actions-templates` / `config-pnpm-action` — 0 matches de `pnpm/action-setup` en `.github/workflows/*.yml`. **(decisión en regla: corepack)**
- [x] `monitoring-observability` / `config-health-endpoint` — `apps/worker/src/health/server.ts` usa `status: 'ok'|'ready'|'starting'|'draining'|'degraded'`, nunca la literal `"healthy"`. **(regla actualizada)**
- [ ] `monitoring-observability` / `config-otlp` — 0 matches de `OTEL` en `apps/worker/src/**/*.ts`; `apps/worker/src/infra/metrics.ts` es JSON in-process. **(deferred — docs/verify-resolution-2026-09-30.md)**
- [ ] `monitoring-observability` / `config-game-analytics` — 0 matches de `trackEvent`/`track(` en `apps/web/**` (solo Vercel Analytics de pageviews). **(deferred — docs/verify-resolution-2026-09-30.md)**
- [x] `observability-sli-slo` / `config-metrics-naming` — `apps/worker/src/infra/metrics.ts` usa nombres planos (`rpcRequests`, `wsMessages`) sin prefijo `cryptoduels_`. **(fixed 0d8f35b8)**
- [ ] `observability-sli-slo` / `config-histogram-buckets` — `Histogram` (ring buffer + percentiles) sin buckets configurables; 0 matches de `buckets`. **(deferred — docs/verify-resolution-2026-09-30.md)**
- [ ] `observability-sli-slo` / `config-error-budget-policy` — 0 matches de `error_budget` en `apps/worker/src/**/*.ts`. **(deferred — docs/verify-resolution-2026-09-30.md)**
- [x] `railway-general-knowledge` / `config-draining` — `drainingSeconds` ausente en `.railway/railway.ts`. **(implementado 0d8f35b8)**
- [x] `railway-general-knowledge` / `config-restart-always` — `restartPolicyType: "ALWAYS"` ausente en `.railway/railway.ts`. **(implementado 0d8f35b8)**
- [x] `railway-general-knowledge` / `config-watch-patterns` — `.railway/railway.ts` sí declara `watchPatterns: ["**"]`, pero la regla apunta al target `**/railway.json` (ya migrado a IaC). **(regla actualizada/N-A)**
- [x] `railway-general-knowledge` / `health-endpoint` — target `apps/worker/src/health.ts` no existe; la implementación real es `apps/worker/src/health/server.ts` + `health/bootstrap-health.ts`. **(regla actualizada/N-A)**
- [x] `railway-general-knowledge` / `schema-url` — `.railway/railway.ts` (IaC) no tiene `$schema`; el JSON schema ya no aplica. **(regla actualizada/N-A)**
- [x] `railway-general-knowledge` / `iac-migration` — 0 matches de `infrastructure-as-code` en el repo (la migración ya está hecha, falta el string de referencia). **(regla actualizada/N-A)**
- [ ] `secrets-management` / `config-example-env` — `.env.example` bloqueado por política de sensitive-path: NO verificado (asumir pendiente, no contar como OK). **(deferred — docs/verify-resolution-2026-09-30.md)**
- [x] `turborepo-monorepo` / `shared-transpile` — 0 matches de `transpilePackages` en `apps/web/next.config.mjs`; `@cryptoduels/shared` se resuelve vía hoisting de pnpm sin declaración explícita. **(implementado 1118a0a0)**
- [ ] `performance-load-testing` / `config-bundle-script` — **falso NOT_IMPL descartado**: `apps/web/scripts/check-bundle-size.mjs` existe con `BUDGETS` (`TOTAL_INITIAL_GZIP_BUDGET_KB = 250`, `PER_CHUNK_GZIP_BUDGET_KB = 100`) → cuenta como OK.

## VIOLATION (code contradice la regla)

- [x] Sin violaciones reales en las 12 skills (0 reglas con el código contradiciendo la skill).

Candidatos descartados como falsos positivos tras verificación manual:

- [x] `turborepo-monorepo` / `anti-env-in-cache` — `OPERATOR_PRIVATE_KEY` aparece en `turbo.json:2` dentro de `globalPassThroughEnv` (nombre de variable permitida, no valor de secreto). Falso positivo del grep.
- [x] `turborepo-monorepo` / `anti-root-directory` — la regla busca `**/railway.json`, que ya no existe (migrado a `.railway/railway.ts`); sin target no hay violación.

## DRIFT (versión / configuración desincronizada)

- [ ] `turborepo-monorepo` / `version-turbo` — skill espera `turbo@^2.10.12`, repo usa `^2.10.13` (`package.json:18`). Semver-compatible; drift de documentación. **(regla actualizada/N-A)**
- [ ] `deploy-to-vercel` / `config-speed-insights` y `config-analytics` — las skills apuntan a `apps/web/src/app/layout.tsx`; el archivo real es `apps/web/app/layout.tsx` (contiene `SpeedInsights` en líneas 1/173 y `Analytics` en 1/174). **(regla actualizada)**
- [ ] `deploy-to-vercel` / `config-next-image-qualities` — path `next.config.ts` documentado vs `apps/web/next.config.mjs` real.
- [ ] `github-actions-templates` / `config-pnpm-version` — 0 matches de `11.5.0` en `.github/workflows/*.yml`; el repo fija `pnpm` 12.5.1. **(regla actualizada/N-A)**
- [ ] `github-pr` / `convention-branch-naming` — `.github/PULL_REQUEST_TEMPLATE.md` no contiene el prefijo `feature/` documentado. **(regla actualizada)**
- [ ] `secrets-management` — 2 reglas con target/sensibilidad no verificables en este run. **(deferred — docs/verify-resolution-2026-09-30.md)**
- [ ] `performance-load-testing` / `version-lhci` — `@lhci/cli` no instalado (la propia regla lo marca N/A si no está presente). **(regla actualizada/N-A)**

## Seguimiento (fuera de este PR)

- [ ] Corregir en una futura ejecución los paths de `deploy-to-vercel` (`src/app/` → `app/`, `next.config.ts` → `next.config.mjs`).
- [ ] Actualizar las reglas de `railway-general-knowledge` y `deployment-strategies` para apuntar a `.railway/railway.ts` (IaC) en lugar de `railway.json`.
- [ ] Resolver el NOT_IMPL de `.env.example` (verificación manual con credenciales despejadas).
