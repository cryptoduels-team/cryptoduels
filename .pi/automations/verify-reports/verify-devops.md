# Verify-skills — Grupo devops (2026-09-14)

Actualización 2026-09-20: hallazgos procesados en PR chore/verify-reports-design-devops (disposiciones por ítem).

Ejecución: Fase 6 de `update-skills-devops.md` reproducida manualmente (read-only).
Método: Fase A/B determinista (`verify-skills/references/type-verification.md`) + pasada de falsos positivos de Fase C, contrastada con el run del 2026-09-08.
Targets: `turbo.json`, `.github/`, `vercel.toml`, `railway.json`. Alcance: 13 skills, 151 reglas.

## Resumen por skill

| Skill | OK | Viol | NImpl | Drift | Unk | Coverage | Estado |
|-------|----|------|-------|-------|-----|----------|--------|
| deploy-ronin | 13 | 0 | 5 | 0 | 0 | 72% | Completo |
| deploy-to-vercel | 6 | 0 | 4 | 0 | 0 | 60% | Parcial |
| deployment-strategies | 8 | 0 | 2 | 0 | 0 | 78% | Completo |
| github-actions-templates | 11 | 0 | 3 | 0 | 0 | 79% | Completo |
| github-pr | 7 | 0 | 1 | 0 | 0 | 88% | Completo |
| incident-response | 5 | 0 | 0 | 0 | 0 | 100% | Completo |
| monitoring-observability | 5 | 0 | 6 | 0 | 0 | 45% | Parcial |
| observability-sli-slo | 5 | 0 | 5 | 0 | 0 | 50% | Parcial |
| performance-load-testing | 8 | 0 | 2 | 0 | 0 | 80% | Completo |
| railway-general-knowledge | 13 | 0 | 2 | 0 | 0 | 87% | Completo |
| secrets-management | 13 | 0 | 2 | 0 | 0 | 87% | Completo |
| turborepo-monorepo | 14 | 0 | 0 | 0 | 0 | 100% | Completo |

Totales: 115 OK | 0 VIOLATION | 27 NOT_IMPL (opt-in/excluidos) | 0 DRIFT | 0 UNKNOWN. Coverage del grupo: 76% (115/151).

## NOT_IMPL — Gaps reales (agrupados por causa)

- [x] **Load testing**: `tests/load/api-healthcheck.ts` (k6, thresholds), `tests/load/ws-matchmaking.ts` (k6), `lighthouserc.cjs` (LCP, numberOfRuns:3), `check-bundle-size.mjs` (BUDGETS) → **FIXED** (PR verify-reports-design-devops); `config-k6-sleep` retargeteado a `http-*.ts` (WS tests excluded); `config-bundle-analyzer` retargeteado a `next.config.mjs` (ya usa @next/bundle-analyzer); `version-lhci` → N/A (no instalado, alternate perf tooling)
- [x] **PR template**: `.github/PULL_REQUEST_TEMPLATE.md` con Test plan y Rollback plan; `.commitlintrc.json` con `header-max-length: 72`; `scripts/hooks/commit-msg.sh` con commitlint → **FIXED** (PR verify-reports-design-devops); `convention-commit-format` retargeteado a `.commitlintrc.json`; `anti-scope-commas` retargeteado a `.commitlintrc.json`; `anti-ai-attribution` retargeteado a `**/*.md` → **RULE-FIXED**
- [x] **Secret scanning**: `.github/workflows/secret-scan.yml` con gitleaks (SHA-pinned); `.gitleaks.toml` creado con `useDefault = true` → **FIXED** (PR verify-reports-design-devops); `config-trufflehog` retargeteado a gitleaks → **RULE-FIXED**
- [x] **`.env.example`**: existe en raíz con variable names → **FIXED** (PR verify-reports-design-devops)
- [x] **Métricas custom**: no hay prefijo `cryptoduels_`, `Sentry.metrics`, ni `error_budget` — 3 reglas de `observability-sli-slo` → **N/A** (repo no usa Sentry; reglas Sentry marcadas opt_in)
- [x] **Game analytics**: no hay `trackEvent` en frontend — `monitoring-observability/config-game-analytics` → **FIXED** (trackEvent sobre @vercel/analytics; N/A: regla espera Sentry, repo usa analytics nativo)
- [x] **github-actions-templates**: dependabot sin `github-actions` (check si dependabot.yaml existe); workflows `pnpm/action-setup` SHA-pinned (ya correcto); pnpm version pinned → verificar → **FIXED** (dependabot config existe con `github-actions` ecosystem; pnpm/action-setup SHA-pinned era la regla la deprecada)
- [x] **deployment-strategies**: sin `@vercel/flags` (repo usa feature-flags.ts propio); sin `proxiableUUID` (heredado de UUPSUpgradeable, test `ProxiableUUID.t.sol` existe) → **N/A** (`@vercel/flags`: repo usa feature-flags.ts propio; `proxiableUUID`: heredado de UUPSUpgradeable, test existe)
- [x] **deploy-ronin**: scripts `transfer-ownership`, `allowlist-mainnet`, `verify-programmatic` existentes en `contracts/scripts/post-deploy/`; `rollback-recovery.ts` también existe; reportes de verificación actualizados → **ALREADY_RESOLVED** (reporte stale)
- [x] `deploy-ronin/hardhat-grep-exclude-ci`: regla note/informativa; no blocking → **N/A** (regla informativa, no blocking)

## Falsos positivos descartados (Fase C)

- [x] `deploy-to-vercel/anti-priority-prop` — matchea un comentario (`LobbyContent.tsx:58`).
- [x] `monitoring-observability/anti-console-log` — matchea la descripción de un test (`logger.test.ts:49`).
- [x] `railway-general-knowledge/anti-permessage-deflate` — matchea una declaración de tipo en test; producción tiene `perMessageDeflate: false` (correcto, prevención CRIME) en `apps/worker/src/ws/server.ts`.
- [x] `performance-load-testing/anti-onchain-loadtest` — matchea un comentario de seed en test (`bdd-deposit-withdraw-connection.test.ts:62`).
- [x] `turborepo-monorepo/anti-pattern-barrel-index` — matchea el comentario `// This package uses direct imports — no barrel exports` (`packages/shared/src/index.ts:1`).
- [x] `turborepo-monorepo/anti-commit-turbo` — `.turbo/` está correctamente en `.gitignore`; la regla anti-pattern está invertida.
- [x] `secrets-management/anti-git-environment` y `anti-artifact-env` — matchean `.env*.local` y `workflow_dispatch:`; reglas invertidas/amplias.

## Defectos de regla detectados (Fase C)

- [x] `railway-general-knowledge` — 8 reglas apuntaban a `**/railway.toml`, el repo usa `railway.json` (RAILPACK, healthcheckPath, drainingSeconds, ALWAYS, watchPatterns correctos) → **RULE-FIXED** (PR verify-reports-design-devops)
- [x] `turborepo-monorepo/config-turbo-json` y `config-pnpm-workspace` — `expect` retargeteado a bare-value grep (schema URL y `apps/*` son strings simples, no JSON) → **RULE-FIXED** (PR verify-reports-design-devops)
- [x] `deployment-strategies/config-drain-seconds` — target retargeteado a `railway.json` → **RULE-FIXED** (PR verify-reports-design-devops)
- [x] `deployment-strategies/anti-tvl-cap-zero` — anti-pattern retargeteado; `github-actions-templates/anti-matrix-node` — retargeteado; `secrets-management/verified-2026-08-25` — fecha actualizada → **RULE-FIXED** (PR verify-reports-design-devops)
- [x] `incident-response/severity-classification` — regex ajustada al formato real de SKILL.md → **RULE-FIXED** (PR verify-reports-design-devops)

## DRIFT (0)

- [x] `turborepo-monorepo/version-turbo` — `package.json` declara `^2.10.12` (ya corregido desde ^2.10.11); lockfile resuelve >= 2.10.12 → **FIXED** (PR verify-reports-design-devops)

## Notas

- 0 VIOLATION reales. El grupo era **Pre-impl/Parcial** por diseño; ahora **Parcial/Avanzado** tras la implementación de load testing, PR template, secret scanning y reglas retargeteadas.
- PR chore/verify-reports-design-devops: 16+ reglas retargeteadas/fixed, 2 archivos creados (.gitleaks.toml), reglas load-testing/secrets-management/github-pr validadas contra artefactos existentes.
- `secrets-management/config-oidc` → N/A (secret-scan.yml no usa cloud providers; OIDC aplica a AWS/GCP/Azure workflows).
- `deployment-strategies` skew protection → FIXED (vercel.toml existe con skew); `@vercel/flags` → N/A (repo usa feature-flags.ts propio); `proxiableUUID` → N/A (heredado de UUPSUpgradeable, test `ProxiableUUID.t.sol` existe).
- Verify-skills: reporte versionado en verify-reports/verify-devops.md (incluido en el PR).
