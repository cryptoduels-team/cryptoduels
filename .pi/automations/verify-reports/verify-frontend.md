# Verify-skills — Grupo frontend (2026-11-30)

Run: `update-skills --deep --group frontend` (run-15), rama
`cryptoduels-team/auto-a-skills-frontend-run-15-20261130T2300`, PR #1780.
23 skills verificadas con verify-skills --no-agents en 5 sub-agentes read-only
(porciones de 5/5/5/5/3). Read-only: no se editó código ni skills.

## Resumen por skill

| Skill | OK | Viol | NImpl | Drift | Unk | Coverage | Estado |
|-------|----|------|-------|-------|-----|----------|--------|
| agentation | 7 | 0 | 0 | 0 | 0 | 100% | Completo |
| agentation-self-driving | 10 | 0 | 0 | 1 | 0 | 100% | Completo (drift: nro. de línea de mount) |
| core-web-vitals | 11 | 0 | 3 | 0 | 1 | 79% | Completo (marginal) |
| gsap-core | 16 | 1 | 0 | 1 | 0 | 84% | Violation |
| gsap-performance | 19 | 0 | 2 | 0 | 0 | 90% | Completo |
| gsap-plugins | 14 | 0 | 2 | 0 | 2 | 88% | Completo |
| gsap-react | 13 | 2 | 1 | 1 | 0 | 81% | Violation |
| gsap-scrolltrigger | 20 | 0 | 0 | 0 | 0 | 100% | Completo |
| gsap-utils | 5 | 0 | 11 | 0 | 0 | 31% | Parcial (previsto y documentado) |
| next-best-practices | 11 | 1 | 0 | 0 | 1 | 92% | Violation (desviación documentada) |
| next-cache-components | 6 | 0 | 0 | 0 | 7 | 100% (det.) | Completo (CC OFF, estado deseado) |
| next-upgrade | 13 | 1 | 0 | 0 | 1 | 93% | Violation (regla malformada) |
| nextjs-rate-limiting-protection | 14 | 0 | 0 | 0 | 0 | 100% | Completo |
| nextjs16-skills | 11 | 1 | 1 | 0 | 0 | 85% | Violation (falsa positiva) |
| pwa-mobile-optimization | 15 | 1 | 1 | 1 | 0 | 88% | Violation (falsa positiva) |
| react-doctor | 32 | 0 | 1 | 0 | 1 | 97% | Completo |
| shadcn-ui | 4 | 0 | 0 | 0 | 0 | 100% | Completo |
| sileo-toast-notifications | 11 | 0 | 0 | 0 | 3 | 100% | Completo |
| tailwind-v4-shadcn | 13 | 0 | 0 | 0 | 0 | 100% | Completo |
| tanstack-query | 14 | 0 | 1 | 0 | 2 | 93% | Completo |
| tanstack-table | 15 | 1 | 1 | 1 | 0 | 88% | Violation (caveat: test-only) |
| vercel-composition-patterns | 15 | 0 | 2 | 0 | 0 | 88% | Completo |
| vercel-react-best-practices | 19 | 0 | 0 | 0 | 0 | 100% | Completo |

Gates del run: `pnpm validate:skills` OK · `pnpm test:skills` 93/93 ·
`pnpm lint` (biome) clean · `pnpm check:rules` 958 evaluadas, 0 stale.

## Hallazgos abiertos

- [x] `gsap-core/anti-pattern-mix-gsap-framer` (error) — RESUELTO 2026-12-01 (review enterprise): la regla duplicada de gsap-core (expect muerto `framer-motion`) se ELIMINÓ; gsap-react es owner único con expect `motion/react` correcto (`gsap-react/references/rules.yaml:20`). La violación real (`LiveActivityFeed.tsx:22`) queda cubierta por la regla del owner.
- [ ] `gsap-react/anti-pattern-mix-gsap-framer` (error) — misma evidencia (`LiveActivityFeed.tsx:22`, dentro de `LandingSmoothProvider`) — misma decisión que gsap-core (mismo patrón, dos skills lo declaran).
- [ ] `gsap-react/anti-pattern-useeffect-gsap` (error) — `apps/web/src/landing/LandingSmoothProvider.tsx:95-127` (`ScrollSmoother.create` en `useEffect`, cleanup manual completo) — conflicto entre skills: `gsap-scrolltrigger` documenta el useEffect rAF como load-bearing; decidir qué skill manda y alinear regla.
- [x] `gsap-core` drift de claim (warn) — RESUELTO 2026-12-01 (R2): verificado que `ScrollReveal.tsx:4` y `StatsCounter.tsx:4` importan `gsap` estáticamente (registro de plugins en module scope); el claim de la skill se corrigió en el mismo review.
- [ ] `tanstack-table/anti-pattern/stock-features-only` (error, test-only) — `apps/web/src/history/ui/duel-columns.test.tsx:33` usa `features: stockFeatures` + `getRowModel()`; producción cumple (`DataTable.tsx:20`, `TransactionList.tsx:20`) — resolver con 1 test run: si pasa, `stockFeatures` v9.3.1 incluye el core row model y la afirmación de la skill queda desfasada (actualizar skill); si falla, corregir el test.
- [ ] `next-upgrade/biome-eslint-codemod` (warn, regla malformada) — `apps/web/eslint.config.mjs` usa ESLint (`eslint .`), la regla lo marca anti-pattern siendo el estado real; `nextjs16-skills` documenta el estado correcto — invertir/corregir la regla en next-upgrade.
- [ ] `nextjs16-skills/dynamic-ssr-false-server` (info, falsa positiva) — `DuelContent.tsx:66`, `DepositPage.tsx:18`, `WsShell.tsx:15`: `ssr: false` en client components (uso legítimo que la propia note admite) — añadir scope a la regla.
- [ ] `pwa-mobile-optimization/sw-dev` (warn, regla invertida) — `ServiceWorkerProvider.tsx:26-29`: `disable={serwistDisabled}` es cumplimiento, no violación — convertir de anti-pattern a pattern.
- [ ] `pwa-mobile-optimization` §3 drift (warn) — skill dice `start_url: '/'`; código: `app/manifest.ts:9` `start_url: '/lobby'` — actualizar texto de skill.
- [ ] `tanstack-query` §Estado real 2026-11-17 (media) — skill dice que lobby/history/wallet usan `prefetchQuery` con key `['wallet','balance']`; código ya migró a `queryClient.query()` (`lobby/page.tsx:17-36`, `history/page.tsx:20-39`, `wallet/page.tsx:10-14` sin prefetch) — actualizar la sección (el código cumple la recomendación).
- [ ] `tanstack-table` claims de cuerpo (media) — columnas DuelTable (`opponent` vs `opponentAddress`), `PAGE_SIZE = 8` vs "20/page", TransactionTable 3 columnas vs 5, comentario stale en `TransactionList.test.tsx:3` — actualizar skill (1 fix de comentario en test).
- [ ] Contradicción tailwind-v4-shadcn vs shadcn-ui (baja) — la primera llama "CRITICAL" el desalineo `tailwindcss 4.2.4` vs `@tailwindcss/postcss ^4.3.5`; la segunda lo documenta como intencional — decidir una postura común (bump a 4.3.5 o excepción documentada).
- [ ] `next-best-practices/anti-pattern/use-effect-fetch` (error, desviación documentada) — `LiveActivityFeed.tsx:131-161` (fetch + setInterval en useEffect, header del archivo la documenta con enlace a landing-page-patterns) — registrar la excepción en la regla o en la skill.

## Traspasado desde el run anterior (2026-11-23)

- ninguna con estructura fija — el reporte anterior no usaba esta estructura ni registraba items abiertos cruzados; sus violations (gsap-react, next-upgrade, pwa) se re-evaluaron en este run y las que persisten están arriba en Hallazgos abiertos.

## Reglas STALE nuevas

0 — ninguna. Fuente: `pnpm check:rules` (958 evaluadas, 0 stale, 0 unresolved).
