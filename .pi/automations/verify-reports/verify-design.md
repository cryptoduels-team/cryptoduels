# Verify Report — Grupo `design` (run 12, 2026-09-08)

> Generado por la automatización update-skills-design — Fase 6 (verify-skills, read-only). Verificación post-actualización contra el código real del monorepo. Ejecutado por 2 sub-agentes Verify Skills (`--no-agents`, inline, sin edición de código ni skills).

## Resumen

| Skill | OK | Viol | NImpl | Drift | Unk | Coverage | Estado |
|-------|----|------|-------|-------|-----|----------|--------|
| soft-skill (high-end-visual-design) | 10 | 0 | 0 | 0 | 2 | 100% | Completo |
| taste-skill (design-taste-frontend) | 18 | 0 | 0 | 0 | 0 | 100% | Completo |
| apple-experience (apple-experience-design) | 7 | 0 | 1 | 0 | 4 | 88% | Parcial |
| redesign-skill (redesign-existing-projects) | 9 | 0 | 2 | 0 | 0 | 82% | Parcial |
| brutalist-skill (industrial-brutalist-ui) | 9 | 2 | 3 | 0 | 1 | 69% | Violation |
| landing-page-patterns | 14 | 1 | 1 | 0 | 0 | 87% | Violation |
| web-design-guidelines | 15 | 0 | 1 | 1 | 3 | 88% | Parcial |
| accessibility | 12 | 0 | 2 | 0 | 0 | 86% | Completo |
| seo | 11 | 1 | 2 | 0 | 0 | 79% | Violation |

**Totales del grupo:** 105 OK / 4 Viol / 14 NImpl / 1 Drift / 10 Unk sobre ~134 reglas. Fallos de ejecución de sub-agentes: ninguno.

## Violaciones (con evidencia exacta)

- [ ] **brutalist-skill / `no-gradients`** (error) — `radial-gradient`/`linear-gradient` en producción: `apps/web/src/duels/ui/DuelContent.tsx:188`, `duels/ui/DuelNav.tsx:34`, `duels/ui/LiveDuelContent.tsx:267`, `duels/ui/SkillDuelContent.tsx:200`, `games/chess/ChessBoard.tsx:32,37`, `games/higher-lower/HigherLowerAnimation.tsx:207`, `games/coin-flip/CoinFlipAnimation.tsx:125`, `games/coin-flip/CoinVisual.tsx:72,108`, `games/dice/DiceField.tsx:54`, `landing/CTASection.tsx:10`, `landing/HeroSection.tsx:13,20,126`, `wallet/connect/ConnectWalletModal.tsx:124`, `matchmaking/ui/MatchmakingHeader.tsx:50-51`, `matchmaking/ui/MatchmakingNav.tsx:35`, `matchmaking/ui/MatchmakingContent.tsx:179-180`. Caveat de sustrato (igual que run 11): el proyecto eligió sustrato glass/Apple, la skill brutalista es opt-in-no-aplicable como sustrato global.
- [ ] **brutalist-skill / `no-drop-shadows`** (error) — `lobby/ui/GameCard.tsx:53`, `lobby/tier-select/TierCard.tsx:45` (`--shadow-glow-accent`); `shared/ui/badge.tsx:8`, `shared/ui/input.tsx:11` (`transition-[color,box-shadow]`). Mismo caveat de sustrato.
- [ ] **landing-page-patterns / `hero-has-trust-cue`** (warn) — `apps/web/src/landing/HeroSection.tsx` no contiene `roninchain.com`; muestra trust badges (VRF verificado, aprobación exacta, liquidación instantánea) sin enlace al explorador on-chain.
- [ ] **seo / `no-web3-providers-on-landing`** (error, posible false positive) — `apps/web/app/layout.tsx:130` monta `<QueryProvider>` en el root layout que sirve la landing. La regla espera providers Web3 separados en `(app)/`. Nota: QueryProvider es TanStack Query (data fetching), no wallet — probable refinamiento de regla necesario.

## NOT_IMPL (con evidencia)

- [ ] **apple-experience / `route-transitions-native`** — 0 hits de `transitionTypes`/`ViewTransition` en `apps/web/**/*.tsx` (Next 16.3.4 soporta la feature; el código no la usa).
- [ ] **redesign-skill / `incremental-migration`** (warn) — no hay `feature flag` en `apps/web/src/**/*.{tsx,ts}`.
- [ ] **redesign-skill / `deprecated-markers`** (info) — no hay `@deprecated` en `apps/web/src/**/*.{tsx,ts}`.
- [ ] **brutalist-skill / `no-border-radius`** — `--radius: 0.75rem` en `apps/web/app/tokens/base.css:230` (brutalist esperaría 0). Sustrato no adoptado.
- [ ] **brutalist-skill / `mono-ligatures-disabled`** — no hay `font-variant-ligatures: none`.
- [ ] **brutalist-skill / `semantic-telemetry-tags`** — sin `<data>`/`<samp>`/`<kbd>`/`<output>`.
- [ ] **landing-page-patterns / `live-activity-feed`** — sin suscripción a `DuelResolved` en `landing/**` para feed de actividad.
- [ ] **web-design-guidelines / `shadcn-cn-package`** — paquete `cn` no instalado; el repo usa `clsx` + `tailwind-merge` (migración `npx shadcn migrate cn` documentada en la skill como disponible, no aplicada).
- [ ] **accessibility / `reduced-motion-motion-config`** — target desactualizado (`apps/web/src/providers.{tsx,ts}` no existe); el real `src/shared/providers/MotionFeaturesProvider.tsx:10` SÍ tiene `reducedMotion="user"` → refinar target en rules.yaml.
- [ ] **accessibility / `skip-link`** — `SkipLink.tsx` existe pero no se importa en `app/layout.tsx` directamente (posible render vía AppShell); verificar en próximos runs.
- [ ] **seo / `app-layout-noindex`** — `robots` no es literal en `(app)/layout.tsx`; viene de `privateRouteMetadata` (`site-metadata.ts:30`) → feature existe vía composición.
- [ ] **seo / `organization-schema-sameas`** — `sameAs` en `src/shared/lib/json-ld.ts:9`, fuera del scope target `app/**` → refinar target.

## DRIFT

- [ ] **web-design-guidelines / `next-resolved-version`** (info) — regla esperaba `16.3.3`; `apps/web/package.json` declara `next@^16.3.4`. La skill ya documentó el bump; refinar la regla de lockfile en próximo update-skills.

## Falsos positivos descartados

- [x] seo `no-web3-providers-on-landing`: QueryProvider es TanStack Query, no wallet provider — probable refinamiento de regla.
- [x] accessibility `reduced-motion-motion-config` y seo `organization-schema-sameas`: features implementadas en paths distintos al target de la regla (indirección), no gaps reales.
- [x] llm-eval UNKNOWN (soft-skill ×2, apple-experience ×4, web-design-guidelines ×3, brutalist-skill ×1): requieren evaluación semántica, no bloquean.

## Notas de mantenimiento

- Única acción de código recomendada (fuera de alcance de esta automatización): enlazar trust badges del Hero al explorador on-chain (`hero-has-trust-cue`) y evaluar refinamiento del target de reglas con indirección.
- La migración shadcn `cn` (4.20.0–4.21.0) quedó documentada en soft-skill, taste-skill, redesign-skill y web-design-guidelines (+ regla en rules.yaml) como disponible pero NO aplicada (repo usa clsx + tailwind-merge, Tailwind pinned 4.2.4).
- Estado del grupo tras este run: 5 actualizadas, 3 al día, 0 error, 1 skipped (seo, idempotencia — verificada 2026-09-03).

Verify-skills: reporte versionado en verify-reports/verify-design.md (incluido en el PR).

## Anotaciones de revision agnostica (2026-09-11)

Verificacion de cada claim contra el arbol actual (rama `chore/verify-reports-port`). Los hallazgos siguientes NO proceden y quedan marcados en lugar de arrastrarse.

- [x] Claim corregido (2026-09-11): `redesign-skill` / `incremental-migration` — «no hay feature flag en apps/web/src/**/*.{tsx,ts}`. `apps/web/src/shared/lib/feature-flags.ts` existe y esta implementado (env-based, `NEXT_PUBLIC_FEATURE_FLAGS`). El gap reportado no existe en el arbol actual.
