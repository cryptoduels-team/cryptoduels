# Verify-skills — Grupo design (2026-10-13)

Run: update-skills --deep --group design · commit skills: 805e7cd2 · 2 sub-agentes inline (--no-agents), division 5+4.

## Tabla por skill

| Skill | OK | Viol | NImpl | Drift | Unk | Coverage | Estado |
|-------|----|------|-------|-------|-----|----------|--------|
| accessibility | 13 | 0 | 0 | 1 | 0 | 93% | Drift |
| apple-experience | 8 | 0 | 0 | 0 | 5 | 100% | Completo (5 llm-eval sin certeza) |
| brutalist-skill | 6 | 0 | 8 | 0 | 0 | 43% | Parcial (opt-in estético no adoptado) |
| landing-page-patterns | 13 | 0 | 2 | 0 | 0 | 87% | Completo |
| redesign-skill | 9 | 0 | 1 | 0 | 0 | 90% | Completo |
| seo | 15 | 0 | 0 | 0 | 0 | 100% | Completo |
| soft-skill | 12 | 0 | 0 | 0 | 0 | 100% | Completo |
| taste-skill | 20 | 0 | 0 | 0 | 0 | 100% | Completo |
| web-design-guidelines | 15 | 0 | 0 | 0 | 0 | 100% | Completo |

## VIOLATION

- [x] Ninguna. Falsos positivos descartados con evidencia:
  - [x] `dialog.tsx:56` y `ConnectWalletModal.tsx:87` (outline-none) → contenedores Radix UI con foco interno, patron estandar.
  - [x] `setTimeout` en games/ (autodismiss) → secuencias de animacion (CoinFlip/Dice/HigherLower/Chess/Pong), no auto-dismiss de resultados.
  - [x] `justify-center` landing (no-center-hero) → hero-visual deco (HeroSection.tsx:140), no el <h1> (linea 50).
  - [x] hex en `canvas-tokens.test.ts:35-45` y `ChessBoard.test.tsx:44-45` → fixtures de testing, no UI.

## DRIFT

- [ ] accessibility/axe-core-version: rules.yaml espera `@axe-core/playwright@^4.14.0`; `apps/web/package.json:53` tiene `^4.13.0`. Accion sugerida: bump de dependencia en proximo PR de deps (no en este PR de skills, para mantener el scope de escritura).

## NOT_IMPL (verificados contra codigo real)

- [ ] brutalist-skill/industrial-brutalist-ui/no-border-radius — `--radius: 0` ausente en apps/web/src/ (grep 0 matches). Opt-in, estetica brutalista no adoptada.
- [ ] brutalist-skill/industrial-brutalist-ui/substrate-consistency — "Swiss" ausente en apps/web/src/. Opt-in no adoptado.
- [ ] brutalist-skill/industrial-brutalist-ui/mono-ligatures-disabled — `font-variant-ligatures: none` ausente. Opt-in no adoptado.
- [ ] brutalist-skill/industrial-brutalist-ui/no-gradients — gradients presentes (glow radial, 20+ archivos) pero la estetica brutalista es opt-in y no fue optada; no es violacion.
- [ ] brutalist-skill/industrial-brutalist-ui/no-drop-shadows — idem (box-shadow en GameCard/TierCard/glass-refraction).
- [ ] brutalist-skill/industrial-brutalist-ui/no-translucency — `backdrop-filter` solo en `glass-refraction.test.tsx`, no en src/.
- [ ] brutalist-skill/industrial-brutalist-ui/ascii-decoration — "bracket" ausente en apps/web/src/.
- [ ] brutalist-skill/industrial-brutalist-ui/semantic-telemetry-tags — `<data>` ausente en apps/web/src/.
- [ ] landing-page-patterns/live-activity-feed — `DuelResolved` no consumido en landing/; LiveActivityFeed.tsx:19-27 usa polling `setInterval`+fetch (desviacion documentada intencional en el propio codigo).
- [ ] landing-page-patterns/cta-secondary-in-nav — heuristic grep case-sensitive "nav" no matchea `LandingNav.tsx` (wrapper de 4 lineas que exporta StickyFloatingNav); posible falso negativo del pattern, revisar la regla.
- [ ] redesign-skill/deprecated-markers — `@deprecated` ausente en apps/web/src/.

## UNKNOWN (llm-eval sin certeza, no bloquean)

- [ ] apple-experience/liquid-glass-text-contrast
- [ ] apple-experience/one-accent
- [ ] apple-experience/phosphor-icon-suffix
- [ ] apple-experience/route-transitions-native
- [ ] apple-experience/gsap-hover-asymmetry

## Post-commit 805e7cd2

- [x] overscroll: guideline documentada; codigo real aplica `overscroll-behavior: contain` en `globals.css:201` ([data-game-animation]) — scope correcto, sin drift.
- [x] curly quotes: guideline informativa sin regla enforceable en rules.yaml; el codigo no la contradice.
- [x] seo floor Next.js 16.3.8: `apps/web/package.json:52` `"next": "^16.3.8"` — coincide.

## Deuda preexistente (ajena a este run)

- [ ] `pnpm run validate:skills` falla con group-orphan: `agent-harness-construction` y `latency-critical-systems` no estan en groups.yaml (introducido por adopt ECC #1462).
