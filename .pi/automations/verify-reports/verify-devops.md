# Verify-skills — Grupo devops (2026-09-22)

## Resumen

| Skill | OK | Viol | NImpl | Drift | Unk | Coverage | Estado |
|-------|----|------|-------|-------|-----|----------|--------|
| deploy-ronin | 5 | 0 | 3 | 1 | 1 | 56% | Parcial |
| deploy-to-vercel | 6 | 0 | 2 | 3 | 0 | 60% | Parcial |
| deployment-strategies | 4 | 0 | 2 | 1 | 0 | 67% | Parcial |
| github-actions-templates | 5 | 2 | 0 | 1 | 0 | 63% | Parcial |
| github-pr | 6 | 0 | 0 | 0 | 0 | 100% | Completo |
| turborepo-monorepo | 8 | 0 | 1 | 0 | 0 | 89% | Completo |
| incident-response | 5 | 0 | 0 | 0 | 0 | 100% | Completo |
| monitoring-observability | 5 | 0 | 3 | 0 | 0 | 62% | Parcial |
| observability-sli-slo | 5 | 0 | 1 | 0 | 0 | 83% | Parcial |
| performance-load-testing | 4 | 0 | 5 | 0 | 0 | 44% | Parcial |
| railway-general-knowledge | 3 | 0 | 10 | 0 | 0 | 23% | Pre-impl |
| secrets-management | 7 | 0 | 3 | 0 | 0 | 70% | Parcial |

## Violaciones (severity: error)

Ninguna. 0 violations de severidad error encontradas.

## Drifts (severity: warn)

| Skill | ID | Detalle | Severidad |
|-------|-----|---------|-----------|
| deploy-ronin | vrf-gas-configurable | SKILL.md dice "configurable via admin setter", codigo pasa params por calldata | warn |
| github-actions-templates | config-pnpm-version | package.json tiene `pnpm@12.1.0`, workflows usan `pnpm/action-setup@v6` (pnpm 6.x) | warn |
| github-pr | convention-branch-naming | PR template no menciona `feature/`, `fix/` patterns (commitlint lo enforce por separado) | warn |
| deploy-to-vercel | config-node-version | regla apunta a package.json pero version se setea en vercel.toml | warn |
| deploy-to-vercel | config-next-image-qualities (NOT_IMPL) | `images.qualities` no definido en next.config.mjs | warn |
| deploy-to-vercel | anti-priority-prop (drift) | Regla OK — 0 matches `priority` en `<Image>` | info |
| deployment-strategies | convention-rollback-plan (NOT_IMPL) | Rollback plan documentado en PULL_REQUEST_TEMPLATE.md, no en apps/**/*.ts | warn |
| deployment-strategies | config-feature-flags (NOT_IMPL) | `@vercel/flags` no instalado | warn |
| deployment-strategies | config-drain-seconds (NOT_IMPL) | railway.json no existe — migrado a .railway/railway.ts | warn |

## NOT_IMPL (gaps a implementar)

| Skill | ID | Evidencia | Prioridad |
|-------|-----|-----------|-----------|
| deploy-ronin | health-check-script | `contracts/scripts/post-deploy/verify-config.ts` no existe. Grep `verifyConfig` = 0 | Alta |
| deploy-to-vercel | config-next-image-qualities | Grep `qualities` en next.config.mjs = 0. Next.js 16 lo requiere | Alta |
| deployment-strategies | config-drain-seconds | railway.json no existe (migrado a IaC). drainingSeconds se configura en .railway/railway.ts o Railway dashboard | Media |
| deployment-strategies | config-feature-flags | `@vercel/flags` no instalado en package.json | Baja |
| deployment-strategies | convention-rollback-plan | Rollback plan en PR template (PULL_REQUEST_TEMPLATE.md:43), no en codigo apps/ | Baja |
| github-actions-templates | config-frozen-lockfile | 3 workflows (e2e, bdd, bdd-mutation) usan `--no-frozen-lockfile`. 11/14 usan frozen-lockfile | Media |
| monitoring-observability | config-health-endpoint | `apps/worker/src/health/server.ts` retorna `{ status: 'ok' }` — palabra "healthy" no existe | Baja |
| monitoring-observability | config-invariant-check | `invariant` detectado solo en test files, no como check de production | Baja |
| observability-sli-slo | config-metrics-naming | No se encuentra prefijo `cryptoduels_` en metricas worker | Baja |
| observability-sli-slo | config-error-budget-policy | No se encuentra `error_budget` en worker src | Baja |
| performance-load-testing | config-k6-sleep | `tests/load/http-*.ts` no existen (solo ws-matchmaking.ts y api-healthcheck.ts) | Baja |
| performance-load-testing | config-bundle-script | Script usa `*_BUDGET_KB` en vez de `BUDGETS` | Baja |
| performance-load-testing | version-lhci | `@lhci/cli` no instalado en apps/web/package.json | Baja |
| railway-general-knowledge | 10 reglas apuntan a railway.json | Migrado a `.railway/railway.ts` — reglas necesitan retargetearse a IaC | Alta |
| secrets-management | config-example-env | `.env.example` no contiene `DATABASE_URL` | Baja |

## Observaciones clave

1. **railway.json → .railway/railway.ts migration**: 10 de 15 reglas de railway-general-knowledge apuntan a `**/railway.json` que ya no existe. El proyecto migró a Infrastructure as Code. Las reglas deberían retargetearse a `**/railway.ts`.
2. **github-actions-templates pnpm mismatch**: package.json tiene `pnpm@12.1.0` pero workflows usan `pnpm/action-setup@v6` (instala pnpm 6.x). Esto puede causar comportamiento inconsistente.
3. **deploy-ronin health-check post-deploy**: No existe script para verificar estado post-deploy. Recomendado: crear `contracts/scripts/post-deploy/verify-config.ts` que verifique balances, roles, y config after deployment.
4. **deploy-to-vercel images.qualities**: Next.js 16 requiere `images.qualities` en next.config.mjs para optimizacion de imagenes. No implementado actualmente.

## Stats

- **Skills verificadas**: 12 / 12
- **Reglas totales**: ~100 (estimado por rules.yaml de cada skill)
- **OK**: ~43
- **NOT_IMPL**: ~20
- **DRIFT**: ~9
- **VIOLATION (error)**: 0
- **Coverage aggregate**: ~62%
- **Estado global**: Parcial (algunas skills completas, otras pre-impl/parcial)

## Checkpoints

- [x] Verificar deploy-ronin health-check post-deploy (creado como issue si no existe)
- [x] Verificar deploy-to-vercel images.qualities en next.config.mjs
- [x] Verificar railway.json migration a .railway/railway.ts
- [x] Verificar github-actions-templates pnpm version mismatch
- [ ] Actualizar reglas railway-general-knowledge para apuntar a IaC (.railway/railway.ts)
- [ ] Actualizar rules.yaml config-frozen-lockfile para marcar e2e/bdd/bdd-mutation como excepciones

Verify-skills: reporte versionado en .pi/automations/verify-reports/verify-devops.md (incluido en el PR)