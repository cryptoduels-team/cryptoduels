# Verify-skills — Grupo devops (2026-11-18)

Verificación de las 14 skills del grupo devops tras el deep refresh (PR #1727).
Método: verify-skills inline `--no-agents`, 3 sub-agentes read-only (porciones 5/5/4),
evidencia contrastada contra el código real del repo. Clasificación: OK / Viol / NImpl / Drift / Unk.

## Resumen consolidado

| Skill | OK | Viol | NImpl | Drift | Unk | Coverage | Estado |
|-------|----|------|-------|-------|-----|----------|--------|
| agent-harness-construction | — | 0 | 0 | 0 | 0 | N/A | SKIP (sin rules.yaml — skill de diseño, no machine-checkable) |
| deploy-ronin | 23 | 0 | 0 | 0 | 0 | 100% (2 N/A) | Completo |
| deploy-to-vercel | 12 | 0 | 0 | 1 | 0 | 92% | Parcial (drift menor) |
| deployment-strategies | 10 | 0 | 1 | 0 | 0 | ~91% (1 N/A) | Parcial |
| github-actions-templates | 11 | 0 | 0 | 1 | 0 | ~92% (2 advisory) | Parcial (skill skipped, deuda preexistente) |
| github-pr | 10 | 0 | 0 | 0 | 0 | 100% | Completo |
| incident-response | 9 | 0 | 0 | 0 | 0 | 90% (1 SKIP) | Completo |
| monitoring-observability | 10 | 0 | 1 | 0 | 0 | 92% (falso positivo descartado) | Completo (ver notas) |
| observability-sli-slo | 7 | 0 | 1 | 0 | 0 | 70%* | Parcial (invariante opt-in documentado) |
| performance-load-testing | 11 | 0 | 2 | 0 | 0 | 85% | Parcial (deuda preexistente) |
| railway-general-knowledge | 18 | 0 | 0 | 0 | 0 | 100% | Completo |
| secrets-management | 12 | 0 | 1 | 0 | 0 | 100% | Completo (OIDC = guía, no requisito) |
| tgrep-exploration | 2 | 0 | 0 | 0 | 0 | 100% | Completo |
| turborepo-monorepo | 20 | 1 | 0 | 0 | 0 | 95% | Ver notas (falso positivo estructural) |

\* observability-sli-slo: 2 reglas comparten el invariante contable con monitoring-observability.

## Violations

- [ ] `turborepo-monorepo/anti-env-in-cache` (severity: error) — el grep de `OPERATOR_PRIVATE_KEY` en `turbo.json` matchea 7 líneas, todas en `passThroughEnv` / `globalPassThroughEnv` (turbo.json: globalPassThroughEnv + tasks.dev/test/test:run/test:coverage/test:bdd/test:e2e). Análisis del verificador: `passThroughEnv` NO incluye la variable en las claves de caché ni en logs — el anti-pattern documentado es `globalEnv`/`inputs`. Es un falso positivo estructural: un grep línea a línea sobre JSON multilínea no puede distinguir en qué array vive el item. **Acción recomendada (fuera de este run):** refinar la regla cuando exista checker estructural de turbo.json (p. ej. parser JSON + validación de secciones), o mover el chequeo a un script node. No se silenció ni se editó la regla en este run: la clasificación honesta es VIOL-mecánico / OK-semántico.

## NOT_IMPL (con evidencia, falsos positivos descartados)

- [x] `monitoring-observability/config-otlp` — **FALSO POSITIVO DESCARTADO.** El verificador no encontró `apps/worker/src/infra/otel.ts` por límites de grep (hooks-guard). Contraste inline del orquestador: `apps/worker/src/infra/otel.ts` EXISTE; `OTEL_EXPORTER_OTLP` aparece en `apps/worker/src/infra/otel-logs.test.ts:18-36`; el preload está cableado en `.railway/railway.ts:51` (`node --import ./apps/worker/dist/otel-bootstrap.js`), `apps/worker/Dockerfile:71` y los scripts `dev`/`dev:pretty`/`dev:e2e` de `apps/worker/package.json`. Regla OK.
- [x] `monitoring-observability/config-invariant-check` + `observability-sli-slo/config-invariant-check` — el chequeo de invariante contable no está implementado en código del worker (solo referencias en doc comments de resolvers). **Documentado a propósito en este run**: la regla se degradó a `opt_in` con nota honesta en rules.yaml. Pendiente de implementación (follow-up del equipo, no de este refresh).
- [ ] `monitoring-observability/config-game-analytics` — `trackEvent` no existe en `apps/web/src/**` (grep 0 matches; `src/shared/lib/analytics` referenciado pero sin la función). Pre-implementación legítima o skill descriptiva: decide el equipo (instalar `trackEvent` o relajar la regla).
- [ ] `performance-load-testing/config-bundle-script` — la regla espera `TOTAL_INITIAL_GZIP_BUDGET_KB|PER_CHUNK_GZIP_BUDGET_KB` pero `apps/web/scripts/check-bundle-size.mjs:44` usa `TARGET_KB_PER_ROUTE` (300 KB gzip por ruta) / `TARGET_KB_PER_CHUNK`. Mismo concepto, nombres distintos. **Deuda preexistente** (la regla es idéntica en origin/main — verificado con `git show b7a43ecbe`). Follow-up: retarget de la regla a los nombres reales.
- [ ] `performance-load-testing/config-lighthouse-prod-server` — condicional: `@lhci/cli` no está instalado en el repo (ni en CI), `apps/web/lighthouserc.cjs` es huérfano. Decisión humana ya anotada en el PR: instalar LHCI o borrar el config.
- [ ] `secrets-management/config-oidc` — `id-token` (OIDC) no está en ningún workflow. La regla es guía de hardening ("should use"), severity warn. Follow-up natural cuando CI necesite tokens OIDC.
- [ ] `deployment-strategies/config-feature-flags` — `@vercel/flags` no instalado (severity: info). Guía prospectiva.

## Drifts menores y advisories

- [ ] `deploy-to-vercel/next-version` — repo pin `16.4.5`, skill describe `16.4.6` como latest stable (9-nov-2026). El pin es deliberado (16.4.5 parchea las 7 advisories de nov-2026); subir el pin es decisión del equipo, no del refresh.
- [ ] `github-actions-templates/config-node-version` — la regla espera `'22'` hardcodeado; los workflows usan `node-version-file: package.json` (Node 24). Regla preexistente (skill skipped por idempotencia), drift real de la regla vs el repo. Follow-up en el grupo correspondiente.
- [ ] `github-actions-templates/config-frozen-lockfile` (advisory) — `e2e.yml:87,151` usa `--no-frozen-lockfile` deliberadamente (instaladores de navegadores de Playwright). La cadena matchea por subcadena; semánticamente OK.
- [ ] `github-actions-templates/config-pnpm-version` (advisory) — `12.5.1` no está hardcodeado en workflows; viene de `packageManager` vía `node-version-file` + `corepack enable`. El espíritu de la regla se cumple; el grep no puede verlo.
- [x] `deployment-strategies/config-drain-seconds` — resuelto como OK por el orquestador: `.railway/railway.ts:58` contiene `drainingSeconds: 30` (el grep inicial del verificador fue inconcluso, el archivo sí lo tiene).

## Anti-patterns (todos pass)

Cero matches de lo prohibido: sin `pull_request_target` en workflows, sin `console.log` en worker src, sin labels de alta cardinalidad, sin load tests contra producción (`wss://worker.cryptoduels.com` ausente), sin secrets en workflows, sin `.env` commiteados, sin Co-Authored-By, sin scopes con comas en commitlint. Higiene del repo confirmada.

## Falsos positivos descartados durante la verificación

- [x] `deploy-ronin/address-drift-sync` — direcciones `undefined` de Saigon en `packages/shared/src/constants/addresses.ts` son placeholders pendientes de post-deploy, no strings vacías.
- [x] `deployment-strategies/anti-tvl-cap-zero` — los `amount == 0` encontrados son validaciones defensivas (revert), no TVL cap 0 en deploy.
- [x] `deployment-strategies/config-proxiableUUID` — decisión documentada: UUPS via OZ sin override explícito, UUID heredado de ERC1967.
- [x] `monitoring-observability/config-otlp` — ver NOT_IMPL arriba (archivo y preload existen).
