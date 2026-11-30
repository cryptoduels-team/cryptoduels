# Verify-skills — Grupo frontend (2026-11-23)

Run: `update-skills --deep --group frontend` en la rama
`cryptoduels-team/auto-a-skills-frontend-run-14-20261123T2300`, PR #1755.

## Resumen

- 23 skills del grupo `frontend` verificadas con `verify-skills --no-agents`,
  repartidas en 4 sub-agentes read-only.
- Resultado global: **92% coverage (240 OK / 262 reglas)**, 4 violations
  severity `error`, 5 `warn`, 1 `info`, 27 NOT_IMPL, 1 UNKNOWN.
- `pnpm validate:skills` OK (128 skills) · `pnpm test:skills` 93/93 ·
  `pnpm lint` (biome) clean.

## Tabla consolidada por skill

| Skill | OK | Viol | NImpl | Drift | Unk | Coverage | Estado |
|-------|----|------|-------|-------|-----|----------|--------|
| gsap-core | 19 | 0 | 0 | 0 | 0 | 100% | Completo |
| gsap-performance | 15 | 0 | 6 | 0 | 0 | 71% | Parcial |
| gsap-plugins | 14 | 0 | 4 | 0 | 0 | 78% | Completo |
| gsap-react | 13 | 1 err | 2 | 0 | 0 | 81% | Violation |
| gsap-scrolltrigger | 20 | 0 | 0 | 0 | 0 | 100% | Completo |
| gsap-utils | 6 | 0 | 10 | 0 | 0 | 38% | Parcial |
| next-best-practices | 9 | 1 warn | 3 | 0 | 0 | 69% | Violation (warn) |
| next-cache-components | 6 | 0 | 7 | 0 | 0 | 46% | Parcial (coherente con CC OFF) |
| next-upgrade | 10 | 1 err | 4 | 0 | 0 | 67% | Violation |
| nextjs16-skills | 12 | 0 | 1 | 0 | 0 | 92% | Completo |
| nextjs-rate-limiting-protection | 14 | 0 | 0 | 0 | 0 | 100% | Completo |
| pwa-mobile-optimization | 15 | 2 warn | 0 | 0 | 0 | 88% | Violation (warn) |
| vercel-composition-patterns | 15 | 0 | 2 | 0 | 0 | 88% | Completo |
| vercel-react-best-practices | 17 | 1 warn | 0 | 0 | 0 | 94% | Violation (warn) |
| agentation | 6 | 0 | 0 | 0 | 1 | 100% | Completo |
| agentation-self-driving | 10 | 0 | 0 | 0 | 0 | 100% | Completo |
| react-doctor | 32 | 0 | 1 | 0 | 1 | 94% | Completo |
| shadcn-ui | 4 | 0 | 0 | 0 | 0 | 100% | Completo |
| sileo-toast-notifications | 15 | 0 | 0 | 0 | 0 | 100% | Completo |
| tailwind-v4-shadcn | 11 | 2 (1 err FP) | 2 | 0 | 0 | 79% | Violation (1 err = falso positivo) |
| tanstack-query | 14 | 0 | 2 | 0 | 0 | 88% | Completo |
| tanstack-table | 16 | 1 err | 1 | 0 | 0 | 89% | Violation |

## VIOLATION severity error (4) — con evidencia

1. **gsap-react/anti-pattern-useeffect-gsap** — `apps/web/src/landing/LandingSmoothProvider.tsx:88-111`:
   ScrollSmoother creado dentro de `useEffect` (no `useGSAP`) y el cleanup
   solo cancela `raf1`, nunca `kill()` del smoother en unmount (leak real).
2. **next-upgrade/biome-eslint-codemod** — `apps/web/eslint.config.mjs:1` +
   `"lint": "eslint ."` en package.json: el repo usa ESLint 9 mientras la
   skill y AGENTS.md declaran Biome como único linter. Drift doc↔código:
   decidir cuál es la fuente de verdad antes de "arreglar" la skill.
3. **tanstack-table/anti-pattern-stock-features-only** —
   `src/history/ui/duel-columns.test.tsx:33` usa `useTable({ features:
   stockFeatures })` sin merge. Mitigado: es código de test; producción usa
   el merge canónico (`src/shared/ui/DataTable.tsx:20`). La regla debería
   excluir `*.test.tsx` o matizarse.
4. **core-web-vitals/anti-pattern-h-screen** (+ `vr-bp/config-h-screen` warn) —
   `apps/web/app/layout.tsx:146` usa `min-h-screen` (= 100vh, mismo bug iOS
   Safari que la regla evita). Resto del app usa `min-h-[100dvh]` correctamente.
   Además `cwv/anti-pattern-client-above-fold` (error, regex grosera app-wide:
   la landing es RSC; los client islands son interactividad legítima — mirada
   humana recomendada) y `cwv/anti-pattern-lighthouse` (info:
   `lighthouserc.cjs:19` mide contra `pnpm dev` en vez de build+start).

## VIOLATION warn (5)

- next-best-practices `suppress-hydration-attr` — `app/layout.tsx:68`
  (probablemente intencional por next/font).
- pwa `config/manifest-icons` — `app/manifest.ts:14` `icons: []` vacío:
  incumple instalabilidad (faltan 192×192/512×512 maskable).
- pwa `anti-pattern/sw-dev` — falso positivo por polaridad del tipo
  anti-pattern; el código cumple la descripción. Regla a retipar.
- vercel-react-best-practices `config-h-screen` — mismo match `layout.tsx:146`.
- tailwind-v4-shadcn `anti-pattern/apply-layer-base` — `globals.css:299`
  `@apply` solo con utilidades (uso legítimo; warn mecánico).

## NOT_IMPL destacadas (falsos positivos descartados)

- gsap-performance: `gsap.config({ autoSleep, force3D })` documentado como
  resuelto en el header de `gsap-config.ts:7-12` pero **no existe** en el
  código (comentario engañoso → deuda a limpiar o implementar).
- gsap-utils: 10/16 reglas sin implementar (mapRange, random, distribute,
  selector, pipe, wrap… no se usan en landing hoy).
- tanstack-query: `queryOptions()` solo en docblock de
  `src/shared/lib/query-options.ts` (patrón documentado, no adoptado).
- react-doctor/vercel: `useActionState` y `cacheSignal` sin adoptar (pre-impl).
- Defectos de regla detectados (no de código): regex obsoleto en
  `gsap-core/pattern-fonts-ready-refresh` (no casa `document.fonts?.ready`);
  `next-best-practices/config/proxy-ts` no cubre `export default async
  function proxy` (el requisito real sí se cumple, `proxy.ts:32`);
  target erróneo en `tailwind-v4-shadcn/config/no-tailwind-config` (el
  `@theme` vive en `app/tokens/theme.css`) y `components-json` (la clave
  v4 anidada vacía es correcta); `pwa/sw-dev` mal tipado como anti-pattern;
  `vercel-react-best-practices/turbopack` targetea package.json en vez de
  `next.config.mjs`.
- Drift doc↔código menor para próximo refresh: skill pwa describe
  `start_url: '/'` pero el código usa `start_url: '/lobby'`
  (`manifest.ts:9`, intencional).

## UNKNOWN (2)

- react-doctor `anti-pattern-three-period-ellipsis`: regex degenerada
  (`expect: "..."` = `.{3}`), intención semántica no verificable.
- agentation `dev-dependency-scope` (llm-eval): el gate de render se cumple
  (`app/(interactive)/layout.tsx:43,73`) pero el paquete está en
  `dependencies` y el import top-level puede llegar al bundle de producción.

## Pendiente marcado para seguimiento

- [x] LandingSmoothProvider: el LEAK (la mitad error) está resuelto en el review de skills 2026-11-30 — el cleanup ahora cancela ambos rAF y llama created.revert() (tests LS.7/LS.8, mutación verificada). La migración a useGSAP (mitad estilística) queda como deuda menor: el provider maneja un ciclo de vida no estándar (retry loop + doble rAF) que gsap.context no simplifica sin reescribir el flujo — re-evaluar si la landing migrada a useGSAP en landing/ elimina este provider.
- [ ] Decidir fuente de verdad del lint: Biome (skills/AGENTS.md) vs ESLint 9 (código) y alinear skills + docs.
- [x] layout.tsx:146 `min-h-screen` → `min-h-[100dvh]` — aplicado en el review de skills 2026-11-30 (RG del repo ya no tiene min-h-screen).
- [ ] manifest.ts `icons: []`: añadir iconos 192/512 maskable (instalabilidad PWA).
- [ ] lighthouserc.cjs: medir contra build+start, no `pnpm dev`.
- [ ] duel-columns.test.tsx: fusionar features como producción o retipar la regla para excluir tests.
- [ ] Defectos de reglas (5) y drift pwa `start_url` → próximo refresh update-skills.
