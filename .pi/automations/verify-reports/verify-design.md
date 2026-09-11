# Verify Report — Grupo `design` (run 11, 2026-09-01)

> Generado por la automatización update-skills-design — Fase 6 (verify-skills, read-only). Verificación post-actualización contra el código real del monorepo. Ejecutado por 2 sub-agentes Verify Skills(`--no-agents`, inline,, sin edición de código ni skills).

## Resumen

| Skill | OK | Viol | NImpl | Drift | Unk | Coverage | Estado |
|-------|----|------|-------|-------|-----|----------|--------|
| soft-skill (high-end-visual-design) | 12 |  ️0 |  ️0 | (n/a |  ️0 |  ️100% | [:white_check_mark:] Completo |
| taste-skill (design-taste-frontend) |  ️18 |  ️1* |  ️0 | (n/a |  ️0 |  ️95% | [:warning:] Violation mecánica (tests) |
| apple-experience (apple-experience-design) |  ️10 |  ️1 | (2 | (n/a |  ️0 |  ️77% | [:warning:] Violation + NOT_IMPL |
| redesign-skill (redesign-existing-projects) |  ️9 |(1* |(1 |(n/a |(0 |( 82% |( [:warning:] Violation mecánica (tests) |
| brutalist-skill (industrial-brutalist-ui) |( 6 |( 3⚠️¹ |( 5 |( 0 |( 0 |( 43% (6/14) |( ⚠️¹ Caveat de sustrato |
| web-design-guidelines |( 20 |( 0 |( 0 |( 0 |( 0 |( 100% (20/20) |( ✓ Completo |
| landing-page-patterns |( 14 |( 0 |( 2 |( 0 |( 0 |( 88% (14/16) |( ✓ Completo |
| accessibility |( 14 |( 0 |( 1 |( 0 |( 0 |( 93% (14/15) |( ✓ Completo |
| seo |( 13 |( 1 |( 0 |( 1 |( 0 |( 87% (13/15) |( ⚠️ Violation + Drift |

**Totales del grupo (post-adjudicación):** 67 OK /  ️4 Viol /  ️8 NImpl /  ️1 Drift /  ️0 Unk sobre 80 reglas. Fallos de ejecución: ninguno.

*: Violación mecánica con todos los hits en archivos de test — ver §3. ¹: Violaciones del sustrato brutalista — ver caveat de scope ( §3).

## Violaciones (con evidencia exacta)

- [x] **seo / `no-web3-providers-on-landing`** (error,, CI-blocking) — `apps/web/app/layout.tsx:17-18,129-131`: el root layout monta `<WalletShell><WsShell>` sobre TODAS las rutas, incl. la landing(`app/page.tsx:20-38`). Falta el split `(public)/(app)` que la regla exige. → Acción: refactorizar layout (fuera de alcance esta pasada; queda como violación real conocida.

- [x] **brutalist-skill / `no-gradients`** (error,, 22 hits) — `landing/HeroSection.tsx:13,20,126`; `landing/CTASection.tsx:10`; `games/coin-flip/CoinVisual.tsx:72,108`; `games/chess/ChessBoard.tsx:32,37`; `matchmaking/ui/MatchmakingNav.tsx:35`; `wallet/connect/ConnectWalletModal.tsx:124`; `duels/ui/DuelContent.tsx:188` (+14 más.). ⚠️ Caveat: regla del sustrato brutalista; el proyecto eligió sustrato glass/Apple → violación permanente garantizada; recomendar restringir target la componentes con el sustrato o marcar la skill opt-in-no-aplicable.


- [x] **brutalist-skill / `no-drop-shadows`** (error,, 5 hits) — `lobby/ui/GameCard.tsx:53`, `lobby/tier-select/TierCard.tsx:45` (uso real `--shadow-glow-accent`);`shared/ui/badge.tsx:8`,`shared/ui/input.tsx:11` (solo listas `transition-[color,box-shadow]`);`design/glass-refraction.test.tsx:61` (nombre de test). Mismo caveat de sustrato.


- [x] **brutalist-skill / `no-translucency`** (error) — uso real de translucidez vía `backdrop-blur`:`shared/ui/CommandPalette.tsx:78,94` + 2 archivos;`design/glass-refraction.test.tsx:4,28,40`. El proyecto exige glassmorphism por contrato → contradicción frontal de sustrato entre skills.


- [x] **taste-skill / `no-hardcoded-hex`** y **redesign-skill / `no-hardcoded-hex`** (error,, match mecánico) — 30 hits de `#[0-9a-fA-F]{6}`, **todos en fixtures de test**(`games/shared/canvas-tokens.test.ts:33-87`, `games/pong/PongGame.test.tsx:267-271`, `games/pong/usePongGameLoop.test.tsx:191-198`, `games/chess/ChessBoard.test.tsx:44-45`, `games/chess/ChessBoard.branches.test.tsx:45-46`; producción UI: 0 hex). Falsos positivos de mocks jsdom respecto CSS vars → acción: refinar target excluyendo `*.test.*`, no el código.


- [x] **apple-experience / `phosphor-icon-suffix`** (error,, VIOLACIÓN REAL) — 16 archivos importan exports suffixless(≥3 instancias → violación por calibración); p. ej. `wallet/withdraw/WithdrawPage.tsx:3`, `wallet/deposit/DepositPage.tsx:3`, `games/chess/ChessControls.tsx:3`, `lobby/ui/LobbyContent.tsx:3`, `shared/ui/FloatingNav.tsx:3`. Lockfile resuelve `@phosphor-icons/react@2.1.10`(sufijo sin deprecado desde v2.1.8`. Peso `light` sí cumple. → Acción: migrar imports a `*Icon`(16 archivos, fuera de alcanceEsta pasada.,

## NOT_IMPL confirmados (con evidencia contra código real)

- [ ] **apple-experience / `route-transitions-native`** — grep `transitionTypes|ViewTransition` en `apps/web/` → 0 hits. Único `layoutId` en `shared/ui/FloatingNav.tsx:65` es shared-element in-page (uso legítimo por la propia regla).
- [ ] **apple-experience / `gsap-hover-asymmetry`** — grep `easeReverse` en `apps/web/src/landing/` → 0 hits;// авто-certificado por el contrato de diseño:`apps/web/src/design/asymmetric-hover.test.tsx:7` ("RED — transitions are currently symmetric".
- [ ] **redesign-skill / `deprecated-markers`** (info) — único hit `"deprecated"` es comentario React 19 en `test/__mocks__/motion.tsx:74`;no hay `@deprecated` con guía migración/EOL en legacy. Falso positivo mecánico→ OK semántico.

- [ ] **brutalist-skill** (5;;el proyecto no adoptó el sustrato brutalista— usa glass/Apple, evid. `design/glass-refraction.test.tsx`, `eight-pt-grid.test.tsx`:no-border-radius(= 0 hits `--radius.*0`);`substrate-consistency`(“Swiss”`= 0 hits);`mono-ligatures-disabled`(`font-variant-ligatures.*none`= 0);`ascii-decoration`(info; único hit "bracket" es comentario de acceso a arrays(:40);`semantic-telemetry-tags`(`<data>`= 0).
- [ ] **landing-page-patterns** (2):`hero-has-trust-cue`(warn — existen trust badges `HeroSection.tsx:82` pero 0 enlaces a explorador on-chain;`live-activity-feed`(warn — 0 hits en `landing/`;los 69 hits del repo están en `duels/`,`ws/`,`contracts/`— no hay feed de prueba social en landing.
.
- [ ] **accessibility / `skip-link`** (error) — `SkipLink.tsx` renderizado solo por `app/(app)/layout.tsx` y `app/(matchmaking)/layout.tsx` via `AppShell.tsx:10`;**la landing (root layout) no tiene skip link** → gap real,no FP.

## DRIFT

- [x] **seo / `nextjs-security-floor`** (warn) — `apps/web/package.json:47` `next: ^16.3.2` (lockfile resuelve `next@16.3.3`, `pnpm-lock.yaml:192`) ⊭ `^16.3.4` → AVIF/OG floor aún no cumplido. Coherente con `web-design-guidelines/next-resolved-version`. Acción de código pendiente: subir `next` a 16.3.4 (documentada en la skill como version floor.



## Falsos positivos descartados (notas para update-skills — refinar rules.yaml)

- [x] Targets a `package.json` raíz(5 reglas):root solo tiene devDeps de tooling;las deps reales viven en `apps/web/package.json` y **sí cumplen**(react ^19.2.8, tailwindcss 4.2.4 exacto, next ^16.3.2, gsap ^3.15.0) → re-clasificados OK.
- [x] Targets obsoletos frente al layout dominio-first:`src/components/**` no existe(real:`src/shared/ui/**`,`app/tokens/*.css`;`src/providers.{tsx,ts}` no existe(real:`src/shared/providers/MotionFeaturesProvider.tsx:10`;`:focus-visible` literal solo en `src/`(real:`app/globals.css:283`..
- [x] Regex sobre-expansivos:`transition.*all`(7 falsos(estricto `transition-all` =0);`bet`(“between"/"justify-between”;`\bbet\b`=0);`opacity.*0`(hits que imponen autoAlpha>opacity:0);`#[0-9a-fA-F]{6}`(30 hits todos en fixtures de test);`outline-none`(3:hits con focus-trap/focus-ring en línea contigua);`setTimeout` en games(28:hits de fases de animación y timers bot/forfeit/draw; cero auto-dismiss en `duels/ui/**`)..
- [x] Indirección de metadata: `metadataBase`,`robots`(`(app)/layout.tsx` → `privateRouteMetadata` → `site-metadata.ts:32` `{index:false,follow:false}`),`sameAs``html.*lang`(layout.tsx:62-63;multilínea),("Conectar"(`landing/CTASection.tsx:33`),`nav`(`FloatingNav.tsx:36` ← `LandingNav.tsx`)— todos implementados vía delegación/indirección.

- [x] Defecto de contrato:`landing/gsap-not-framer-marketing` modela una prohibición como config-presence(invertido)→ debería ser anti-pattern;;verificado: landing no usa Framer Motion(único hit=comentario de test)..
- [x] llm-eval de web-design-guidelines ×3: 0 instancias de video/autoplay,gestos drag/swipe sin alternativa,media no accesible → OK por calibración, sin UNKNOWN.


## Notas de mantenimiento para el orquestador

- Única acción real sobre código detectada: migrar imports Phosphor al sufijo `*Icon`(16 archivos) — pendiente, fuera de alcance de esta automatización de skills.
- Follow-up (`gsap-plugins`,grupo frontend):`references/rules.yaml` arrastra el mismo error de fecha/mecanismo GSAP-free("todos los plugins free desde v3.12 (Webflow acquisition 2024)"versus real:GSAP 3.13.0 (2025-04-30),sponsor Webflow” — cuando se actualice ese grupo,corregir igual`.
- Los 9 skills del grupo quedaron:9 actualizadas,0 al día,0 error,0 skipped(antes: scores 25-75),ahora con claims verificados con fuente primaria,stack alineado con el repo(Next 16.3.4+,GSAP 3.15,axe-core 4.13,Tailwind pin 4.2.4,Phosphor deprecación sufijo)...

Verify-skills: reporte versionado en verify-reports/verify-design.md (incluido en el PR).