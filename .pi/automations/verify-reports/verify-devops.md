# Verify-skills — Grupo devops (2026-09-14)

Ejecución: Fase 6 de `update-skills-devops.md` reproducida manualmente (read-only).
Método: Fase A/B determinista (`verify-skills/references/type-verification.md`) + pasada de falsos positivos de Fase C, contrastada con el run del 2026-09-08.
Targets: `turbo.json`, `.github/`, `vercel.toml`, `railway.json`. Alcance: 13 skills, 151 reglas.

## Resumen por skill

| Skill | OK | Viol | NImpl | Drift | Unk | Coverage | Estado |
|-------|----|------|-------|-------|-----|----------|--------|
| deploy-ronin | 11 | 0 | 7 | 0 | 0 | 61% | Parcial |
| deploy-to-vercel | 6 | 0 | 4 | 0 | 0 | 60% | Parcial |
| deployment-strategies | 7 | 0 | 3 | 0 | 0 | 70% | Parcial |
| github-actions-templates | 11 | 0 | 3 | 0 | 0 | 79% | Completo |
| github-pr | 4 | 0 | 4 | 0 | 0 | 50% | Parcial |
| incident-response | 5 | 0 | 0 | 0 | 0 | 100% | Completo |
| monitoring-observability | 5 | 0 | 6 | 0 | 0 | 45% | Parcial |
| observability-sli-slo | 5 | 0 | 5 | 0 | 0 | 50% | Parcial |
| performance-load-testing | 3 | 0 | 7 | 0 | 0 | 30% | Parcial |
| railway-general-knowledge | 13 | 0 | 2 | 0 | 0 | 87% | Completo |
| secrets-management | 9 | 0 | 5 | 0 | 0 | 64% | Parcial |
| sentry | 1 | 0 | 10 | 0 | 0 | 9% | Pre-impl |
| turborepo-monorepo | 14 | 0 | 0 | 1 | 0 | 93% | Completo |

Totales: 94 OK | 0 VIOLATION | 56 NOT_IMPL | 1 DRIFT | 0 UNKNOWN. Coverage del grupo: 62% (94/151).

## NOT_IMPL — Gaps reales (agrupados por causa)

- [ ] **Sentry SDK no instalado** (`@sentry/nextjs` ausente): bloquea 10 reglas de `sentry` y 4 de `monitoring-observability`/`observability-sli-slo` (tunnelRoute, tracesSampleRate, beforeSend, sendDefaultPii, source maps, metrics API, logs explícitos).
- [ ] **Sin load testing**: no hay `**/tests/load/*.ts` (k6), `apps/web/lighthouserc.cjs` ni `apps/web/scripts/check-bundle-size.mjs` — 7 reglas de `performance-load-testing` (LCP, thresholds, sleep, numberOfRuns, BUDGETS, @lhci/cli).
- [ ] **Sin PR template ni commit-msg hook**: `.github/PULL_REQUEST_TEMPLATE.md` y `.husky/.git-commit-msg` ausentes — 4 reglas de `github-pr` (test plan, rollback plan, title length, branch naming).
- [ ] **Sin secret scanning en CI**: no existe `.github/workflows/secret-scan.yml`, `.gitleaks.toml`, ni `id-token` (OIDC) — 4 reglas de `secrets-management`.
- [ ] **Sin `.env.example`** en la raíz — `secrets-management/config-example-env`.
- [ ] **Sin métricas custom en el worker**: no hay prefijo `cryptoduels_`, `Sentry.metrics`, ni `error_budget` — 3 reglas de `observability-sli-slo`.
- [ ] **Sin game analytics** (`trackEvent`) en frontend — `monitoring-observability/config-game-analytics`.
- [ ] **`github-actions-templates`**: dependabot sin ecosistema `github-actions`; workflows usan `pnpm/action-setup@v4` (deprecado) y no pinnan versión de pnpm (`11.5.0`).
- [ ] **`deployment-strategies`**: sin skew protection, sin `@vercel/flags`, sin `proxiableUUID` en contratos (hardhat-deploy gestiona UUPS — validar).
- [ ] **`github-pr/convention-commit-format`** reclasificado: commitlint 21 + simple-git-hooks están activos; la regla greps el literal "Conventional Commits" en AGENTS.md → defecto de regla.
- [ ] `deploy-ronin`: 5 reglas dependen de `contracts/scripts/post-deploy/*` inexistente (ownership-transfer, allowlist-mainnet, rollback-script, hardhat-grep-exclude-ci, hardhat-verify-programmatic); `health-check-script` y `tier-configuration` SÍ existen con otro path (`scripts/configure-tiers.ts`, `scripts/verify-vault-config.ts`).

## Falsos positivos descartados (Fase C)

- [x] `deploy-to-vercel/anti-priority-prop` — matchea un comentario (`LobbyContent.tsx:58`).
- [x] `monitoring-observability/anti-console-log` — matchea la descripción de un test (`logger.test.ts:49`).
- [x] `railway-general-knowledge/anti-permessage-deflate` — matchea una declaración de tipo en test; producción tiene `perMessageDeflate: false` (correcto, prevención CRIME) en `apps/worker/src/ws/server.ts`.
- [x] `performance-load-testing/anti-onchain-loadtest` — matchea un comentario de seed en test (`bdd-deposit-withdraw-connection.test.ts:62`).
- [x] `turborepo-monorepo/anti-pattern-barrel-index` — matchea el comentario `// This package uses direct imports — no barrel exports` (`packages/shared/src/index.ts:1`).
- [x] `turborepo-monorepo/anti-commit-turbo` — `.turbo/` está correctamente en `.gitignore`; la regla anti-pattern está invertida.
- [x] `secrets-management/anti-git-environment` y `anti-artifact-env` — matchean `.env*.local` y `workflow_dispatch:`; reglas invertidas/amplias.

## Defectos de regla detectados (Fase C)

- [ ] `railway-general-knowledge` — 8 reglas apuntan a `**/railway.toml`, pero el repo usa `railway.json`: RAILPACK, healthcheckPath, drainingSeconds, ALWAYS, watchPatterns existen y son correctos. `config-port-env`/`config-bind-all` viven en `bootstrap.ts`, no `index.ts`.
- [ ] `turborepo-monorepo/config-turbo-json` y `config-pnpm-workspace` — el `expect` usa comillas JSON sobre YAML (`"$schema"`, `"apps/*"`), imposibles de matchear.
- [ ] `deployment-strategies/config-drain-seconds` — mismo caso `railway.toml` vs `railway.json`.
- [ ] `deployment-strategies/anti-tvl-cap-zero`, `github-actions-templates/anti-matrix-node`, `secrets-management/verified-2026-08-25` — anti-patterns o literales que matchean construcción legítima (setTier, matrix, fecha).
- [ ] `incident-response/severity-classification` — la SKILL.md define severidades con otro formato que el literal `SEV1.*SEV2.*SEV3`.

## DRIFT (1)

- [ ] `turborepo-monorepo/version-turbo` — skill referencia `turbo@^2.10.12`; `package.json` declara `^2.10.11` (1 patch atrás; bump bajo riesgo).

## Notas

- 0 VIOLATION reales. El grupo está **Pre-impl/Parcial** por diseño: el proyecto aún no integra Sentry, load testing, PR template ni secret scanning en CI.
- El fix de mayor apalancamiento es corregir los paths `railway.toml` → `railway.json` en `rules.yaml` (8 reglas) y los targets `src/app/` → `app/`.
- Verify-skills es read-only: no se editó código ni skills.
- Verify-skills: reporte versionado en verify-reports/verify-devops.md (incluido en el PR).
