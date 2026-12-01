# Verify-skills — Grupo design (2026-12-01)

Método: 2 sub-agentes read-only (porciones 6+5 skills) con verify-skills inline `--no-agents`;
`pnpm check:rules` ejecutado por el orquestador (evaluated 958 | stale 0 | unresolved 0).
Notas de límite: evaluación llm-eval no ejecutada inline (queda como Unk); verificador sin
dato de STALE propio — la fuente de la sección STALE es `pnpm check:rules` del orquestador.

## Resumen por skill
| Skill | OK | Viol | NImpl | Drift | Unk | Coverage | Estado |
|-------|----|------|-------|-------|-----|----------|--------|
| accessibility | 16 | 1 | 0 | 0 | 0 | 94% | Violation! (1 regla error, ver hallazgos) |
| apple-experience | 12 | 0 | 0 | 0 | 5 | 100% (12/12) | Completo |
| brutalist-skill | 7 | 2 | 0 | 1 | 5 | 70% (7/10) | Violation! (reglas opt-in de estética no adoptada) |
| impeccable | — | — | — | — | — | — | skill-no-rules (sin references/rules.yaml) |
| landing-page-patterns | 17 | 0 | 0 | 0 | 0 | 100% | Completo |
| redesign-skill | 11 | 1 | 0 | 0 | 0 | 92% (11/12) | Violation! (warn, casi-FP) |
| seo | 16 | 0 | 0 | 0 | 0 | 100% | Completo |
| unslop-ui | — | — | — | — | — | — | skill-no-rules (sin references/rules.yaml) |
| soft-skill | 12 | 0 | 0 | 0 | 1 | 100% | Completo |
| taste-skill | 18 | 1 | 0 | 0 | 1 | 95% (18/19) | Violation! |
| web-design-guidelines | 20 | 1 | 0 | 0 | 3 | 95% (20/21) | Violation! |

NOT_IMPL: 0 en todo el grupo (todos los candidatos evaluados resultaron falsos positivos,
descartados con evidencia: timers de animación/juego, fixtures de test, comentarios).

## Hallazgos abiertos
- [ ] `accessibility/no-outline-none-without-replacement` (error) — `apps/web/src/wallet/withdraw/WithdrawPage.tsx:263`, `apps/web/src/wallet/deposit/DepositPageInner.tsx:197` — falta añadir `focus-visible:ring-2` (hoy solo `active:scale`) o retarget la regla a elementos interactivos; los matches de `ConnectWalletModal.tsx:88` y `shared/ui/dialog.tsx:56` son contenedores Radix no interactivos (FP del grep crudo).
- [ ] `taste-skill/no-hardcoded-hex` (error) — `apps/web/app/_constants/branding.ts:38-56`, `apps/web/app/opengraph-image.tsx:15-16`, `apps/web/app/(interactive)/layout.tsx:46` — hex reales en fuente no-test; falta moverlos a tokens CSS o dotar la regla de excepciones (espejo de tokens / canvas ImageResponse).
- [ ] `web-design-guidelines/no-hex-literals` (error) — misma raíz y misma evidencia que `taste-skill/no-hardcoded-hex` — cerrar junto con la anterior.
- [ ] `redesign-existing-projects/no-3-equal-card-rows` (warn) — `apps/web/src/queue/ui/CommitRequiredCard.tsx:54` — `sm:grid-cols-3` sobre un `<dl>` de datos (no fila de cards de marketing); falta refinamiento de regla (excluir data lists) o decisión de aceptarlo.
- [ ] `industrial-brutalist-ui/no-gradients` + `no-drop-shadows` (error, `opt_in: true`) — `src/games/chess/ChessBoard.tsx:33,38`, `src/duels/ui/DuelNav.tsx:34`, `src/games/coin-flip/CoinVisual.tsx:72,108`, `src/games/dice/DiceField.tsx:59`, `src/lobby/ui/GameCard.tsx:52`, `src/lobby/tier-select/TierCard.tsx:45` — el proyecto no adopta la estética brutalista; falta decidir si las reglas opt-in quedan documentadas como no-aplicables o se retiran/re-targetan.
- [ ] `industrial-brutalist-ui/tailwind-v4-theme` (drift) — target `package.json` raíz sin `tailwindcss`; el pin 4.2.4 vive en `apps/web/package.json` (devDependencies) — falta retarget a `apps/web/package.json`. Nota: `pnpm check:rules` evalúa 0 STALE; discrepancia del target anotada para revisión.

## Traspasado desde el run anterior (2026-11-24)
- [x] `landing-page-patterns/live-activity-feed` — RESUELTO: `LiveActivityFeed.tsx:4,134` fetcha `/api/activity` cada 20 s y renderiza actividad resuelta on-chain (`ResolvedDuelActivity`); requisito implementado, FP descartado este run.
- [x] `seo/json-ld-in-server-components` — RESUELTO: `apps/web/app/layout.tsx:139` contiene `application/ld+json` (path corregido 2026-12-01; el citado `src/app/` no existe); coverage seo 100% y `validate:skills` con 0 dead targets.
- [x] `web-design-guidelines/shadcn-cn-package` — RESUELTO: `apps/web/src/shared/lib/cn.ts:1-2` existe (clsx+tailwind-merge) y la regla pasa; el retarget ya no aplica.
- [x] baseline global STALE del repo — RESUELTO: `pnpm check:rules` 2026-12-01 → stale 0, unresolved 0.
- [ ] `brutalist-skill` (5 reglas grep sin match: no-border-radius, substrate-consistency, mono-ligatures-disabled, ascii-decoration, semantic-telemetry-tags) — SIGUE ABIERTO desde 2026-11-24: estética brutalista no adoptada; coverage 70% (7/10) este run con las mismas 5 reglas sin cobertura.

## Reglas STALE nuevas
0 — ninguna. Fuente: `pnpm check:rules` (evaluated 958 | stale 0 | unresolved 0). Solo cuenta lo que estaba verde en el run anterior.
