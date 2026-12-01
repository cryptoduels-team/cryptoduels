# Verify-skills — Grupo devops (2026-12-01)

## Resumen por skill
| Skill | OK | Viol | NImpl | Drift | Unk | Coverage | Estado |
|-------|----|------|-------|-------|-----|----------|--------|
| railway-general-knowledge | 18 | 1 | 0 | 0 | 0 | 95% (18/19) | Violation! (warn) |
| performance-load-testing | 10 | 1 | 1 | 0 | 0 | 83% (10/12) | Violation! (warn) |
| github-pr | 10 | 0 | 0 | 0 | 0 | 100% (10/10) | Completo |
| monitoring-observability | 11 | 0 | 0 | 0 | 0 | 100% (11/11) | Completo |
| deploy-to-vercel | 13 | 0 | 0 | 0 | 0 | 100% (13/13) | Completo |
| deploy-ronin | 24 | 0 | 0 | 0 | 0 | 100% (24/24) | Completo |
| turborepo-monorepo | 19 | 0 | 0 | 0 | 0 | 100% (19/19) | Completo |
| observability-sli-slo | 10 | 0 | 0 | 0 | 0 | 100% | Completo |
| incident-response | 10 | 0 | 0 | 0 | 0 | 100% | Completo |
| secrets-management | 13 | 0 | 0 | 0 | 0 | 100% | Completo |
| agent-harness-construction | — | — | — | — | — | — | SKIP (G3: sin rules.yaml) |
| deployment-strategies | 10 | 0 | 1 | 0 | 0 | 91% | Completo |
| tgrep-exploration | 2 | 0 | 0 | 0 | 0 | 100% | Completo |
| github-actions-templates | 14 | 0 | 0 | 0 | 0 | 100% | Completo |

Exit code simulado: 0 — ninguna VIOLATION con severity error. Las 2 warnings
están explicadas (falso positivo de regla / config dormante). Verificación en
2 porciones (A: 7 skills actualizadas; B: 7 restantes), read-only, contra
código real con grep/read directo.

## Hallazgos abiertos
- [ ] `railway-general-knowledge/config-bind-all` (warn) — `apps/worker/src/__tests__/factories/ws-test-harness.ts:103` — falso positivo: binding loopback en test factory, no en el servidor de producción (`apps/worker/src/health/server.ts:92` hace listen sin host, patrón correcto). Falta: excluir `**/__tests__/**` en la regla del rules.yaml.
- [ ] `deployment-strategies/anti-tvl-cap-zero` (regla, calidad) — regex `amount.*==.*0` dispara en 5 guards defensivos (`contracts/CryptoDuelsVault.sol:117,135,318,384`, `contracts/CryptoDuelsVaultQueue.sol:90`) — todos `if (amount == 0) revert ZeroAmount()`, no un TVL cap = 0. Falta: afinar la regex para excluir `== 0` + `revert` (riesgo de VIOLATION falsa en un run estricto de CI).
- [ ] `secrets-management/anti-git-environment` (regla, calidad) — tipada como `anti-pattern` pero su descripción exige lo opuesto (que `.gitignore` excluya `.env`, lo cual es cierto: `.gitignore:8-22`). Falta: retipar la regla a `pattern` en rules.yaml.
- [ ] `deploy-ronin/fee-addresses-immutable` (info) — la regla cita `CryptoDuelsVaultSkill.sol:96-97`; las asignaciones están hoy en líneas 114-115. El check pasa; solo el número de línea del texto quedó desactualizado.
- [ ] `performance-load-testing/config-lighthouse-prod-server` (warn) — ver «Traspasado»: sigue abierta, config huérfano (no ejecuta nada hoy).

## Traspasado desde el run anterior (2026-11-24)
- [x] `github-actions-templates/config-dependabot-actions` — RESUELTO: verify run 2026-12-01 (porción B) confirma dependabot github-actions OK (`.github/dependabot.yml:64`); el interval `daily` supera semánticamente el `weekly` esperado.
- [ ] `performance-load-testing/config-lighthouse-prod-server` — SIGUE ABIERTO desde 2026-11-24: `apps/web/lighthouserc.cjs:19` usa `startServerCommand: 'pnpm dev'`; config huérfano (`@lhci/cli` no instalado, ningún workflow lo usa) — latente hasta que se reintegre al CI. Decisión pendiente: instalar LHCI apuntando a build de producción, o retirar el config.
- [ ] `performance-load-testing/config-lighthouse` — SIGUE ABIERTO desde 2026-11-24: sin aserción `largest-contentful-paint < 2.5s` (`apps/web/lighthouserc.cjs:33-40`); el umbral vive solo en comentario. Mismo config huérfano.
- [ ] `deployment-strategies/config-feature-flags` — SIGUE ABIERTO desde 2026-11-24: sin `@vercel/flags`/GrowthBook en package.json; genuino, el proyecto usa flags home-grown (ADR-0018).
- [ ] `secrets-management/config-oidc` — SIGUE ABIERTO desde 2026-11-24: sin `id-token` en workflows; sin credenciales de cloud provider en CI, migración recomendada no obligatoria.
- [ ] `performance-load-testing/version-lhci` — SIGUE ABIERTO desde 2026-11-24: drift documentado por la propia regla (LHCI huérfano desde 2026-11-18); regla excluida como N/A en este run.
- [ ] `monitoring-observability/config-invariant-check` — SIGUE ABIERTO desde 2026-11-24: opt-in por diseño hasta que el gauge de invariantes ship; excluida del coverage también en este run.
- [ ] `agent-harness-construction` — SIGUE ABIERTO desde 2026-11-24: sin `references/rules.yaml` (skill de teoría; verify-skills solo verifica reglas machine-checkable); SKIP G3 también en este run.

## Reglas STALE nuevas
0 — ninguna. Fuente: `pnpm check:rules` (958 reglas evaluadas, 0 stale, 0 unresolved). Solo cuenta lo que estaba verde en el run anterior.
