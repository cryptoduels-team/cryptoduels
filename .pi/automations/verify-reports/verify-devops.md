# Verify-skills — Grupo devops (2026-11-24)

Verificación de las 14 skills del grupo devops tras el deep refresh (PR #1761).
Método: `--no-agents` inline en 3 porciones (read-only, sin runner MCP).
Reglas tipo `note` (informativas) excluidas del denominador de coverage.

## Resumen por skill

| Skill | OK | Viol | NImpl | Drift | Unk | Coverage | Estado |
|---|---|---|---|---|---|---|---|
| agent-harness-construction | — | — | — | — | — | — | [SKIP] skill-no-rules |
| deploy-ronin | 23 | 0 | 0 | 1 | 0 | 96% (23/24) | Completo |
| deploy-to-vercel | 13 | 0 | 0 | 0 | 0 | 100% (13/13) | Completo |
| deployment-strategies | 11 | 0 | 1 | 0 | 0 | 92% (11/12) | Completo |
| github-actions-templates | 13 | 0 | 0 | 1 | 0 | 93% (13/14) | Completo |
| github-pr | 10 | 0 | 0 | 0 | 0 | 100% (10/10) | Completo |
| incident-response | 10 | 0 | 0 | 0 | 0 | 100% (10/10) | Completo |
| monitoring-observability | 11 | 0 | 0 | 0 | 1 | 100% | Completo |
| observability-sli-slo | 10 | 0 | 0 | 0 | 0 | 100% (10/10) | Completo |
| performance-load-testing | 10 | 1 | 1 | 1 | 0 | 77% (10/13) | Violation (warn) |
| railway-general-knowledge | 18 | 0 | 0 | 0 | 0 | 100% (18/18) | Completo |
| secrets-management | 12 | 0 | 1 | 0 | 0 | 92% (12/13) | Completo |
| tgrep-exploration | 2 | 0 | 0 | 0 | 0 | 100% (2/2) | Completo |
| turborepo-monorepo | 19 | 0 | 0 | 0 | 0 | 100% (19/19) | Completo |

Exit code equivalente: 0 — ninguna VIOLATION de severity error.
Totales: 55 reglas en porción 2 (51 OK), grupo ~167 reglas, 162 OK, 1 violations (warn), 3 NOT_IMPL, 2 drift, 1 unknown (opt-in).

## VIOLATIONS (1, severity warn)

- [ ] `performance-load-testing/config-lighthouse-prod-server` (warn) — `apps/web/lighthouserc.cjs:18`: `startServerCommand: 'pnpm dev'` (Lighthouse mediría dev, no build de producción). Atenuante: el config está huérfano (`@lhci/cli` no instalado), el gate activo hoy es `k6 inspect` en `.github/workflows/performance.yml`. No enmendar en este run (config dormido, fuera del alcance de skills); decisión pendiente: o instalar `@lhci/cli` y apuntar a un build de producción, o retirar el config huérfano.

## NOT_IMPL (3, todos info/warn, verificados contra código y confirmados genuinos)

- [ ] `deployment-strategies/config-feature-flags` (info) — `@vercel/flags` ni GrowthBook en ningún package.json. Genuino: el proyecto usa flags home-grown (ADR-0018).
- [ ] `performance-load-testing/config-lighthouse` (warn) — `apps/web/lighthouserc.cjs` sin aserción `largest-contentful-paint < 2.5s` (solo comentario). Mismo huérfano de arriba.
- [ ] `secrets-management/config-oidc` (info) — sin `id-token` en workflows; migración a OIDC recomendada por la skill, no obligatoria.

## DRIFT (2)

- [ ] `deploy-ronin/saigon-vrf-self-operated` — la regla espera `vrf: '0x997021d7…'` (ADR-0034) pero `packages/shared/src/constants/addresses.ts:56` tiene `0x68c8ff69…` ("Redeployed 2026-11-21"). El `expect` de la skill quedó obsoleto tras el redeploy genérico; actualizarlo en el próximo refresh (no se toca aquí para no acoplarse a una dirección durante el run).
- [ ] `github-actions-templates/config-dependabot-actions` (warn) — `dependabot.yml:67` usa `interval: "daily"` vs "weekly" esperado; más agresivo que la regla, semánticamente superado.
- [ ] `performance-load-testing/version-lhci` (info) — drift documentado por la propia regla (LHCI huérfano desde 2026-11-18).

Traspasado del run 2026-11-18 (pendiente de residir en la skill, no en el reporte):

- [ ] (run anterior) `deploy-ronin/saigon-vrf-self-operated` — igual finding, persiste.

## UNKNOWN (1)

- [ ] `monitoring-observability/config-invariant-check` — opt-in por diseño hasta que el gauge de invariantes ship; excluida del coverage.

## SKIP (1)

- [ ] `agent-harness-construction` — sin `references/rules.yaml` (skill de teoría; verify-skills solo verifica reglas machine-checkable).

## Falsos positivos descartados (verificados contra código real)

- `deploy-ronin/deployments-committed` — deployments no está en .gitignore: OK.
- `github-actions-templates/config-pnpm-version` — corepack + `packageManager: "pnpm@12.5.1"`: OK indirecto.
- `deployment-strategies/anti-tvl-cap-zero` — los `amount == 0` son guards `revert`, no TVL cap: OK.
- `github-pr/anti-ai-attribution` — 3 hits de `Co-Authored-By`, todos citas de la propia prohibición: OK.
- `performance-load-testing/anti-onchain-loadtest` — hits son comentario de test BDD y ABIs generadas: OK.
- `railway/config-bind-all` — únicos `127.0.0.1` en socket efímero de test harness: OK.
- `railway/anti-permessage-deflate` — 9 hits, todos `perMessageDeflate: false`: OK. Sugerencia焊: anclar la regex a `perMessageDeflate: true` para evitar el false positivo mecánico.
- `railway/iac-healthcheck-exists` — regex con quote final no matchea prefijo `/healthz`: OK en el archivo `.railway/railway.ts`.

## Uncertainties declaradas por los verificadores

- 3 líneas `--no-frozen-lockfile` en `bdd.yml`/`e2e.yml` quedaron fuera del scope de la regla `config-frozen-lockfile` (solo exige presencia); si el autor las considera violación latente, decidir en un PR ajeno a este run.
- `deploy-ronin` / `note`-rules (2): excluidas por diseño, contenido no verificado.
- Verificación manual con read/grep, no el runner MCP de verify-skills; equivalencia de resultado asumida.

## Seguimiento desde el run anterior (2026-11-18)

- [x] `github-pr/anti-ai-attribution` — confirmado limpio (los hits eran citas de la prohibición).
- [x] LHCI huérfano — persiste (config dormido en `apps/web/lighthouserc.cjs`), ocupado de nuevo en Violations arriba.
- [x] OTel pins sin parche (GHSAs nov-2026) — documentado en monitoring-observability y observability-sli-slo; bump de deps sigue pendiente como trabajo de código (fuera del alcance de skills).
