# Verify-skills — Grupo frontend (2026-10-05)

Run de verificación posterior al deep refresh `update-skills --deep --group frontend`
(PR `chore(skills): update frontend group (deep refresh 2026-10-05)`).
Ejecutado con verify-skills (`--no-agents`) repartido en 4 sub-agentes read-only
(23 skills del grupo `frontend` según `groups.yaml`). verify-skills es read-only:
no modifica código ni skills.

## Resumen por skill

| Skill | OK | Viol | NImpl | Drift | Unk | Coverage | Estado |
|-------|----|------|-------|-------|-----|----------|--------|
| agentation | 2 | 0 | 0 | 1 | 0 | 67% | Parcial |
| agentation-self-driving | 3 | 0 | 0 | 0 | 0 | 100% | Completo |
| core-web-vitals | 4 | 0 | 5 | 2 | 2 | 36% | Parcial |
| gsap-core | 8 | 0 | 3 | 2 | 1 | 62% | Parcial |
| gsap-performance | 2 | 0 | 7 | 0 | 1 | 22% | Parcial |
| gsap-plugins | 4 | 0 | 5 | 0 | 1 | 44% | Parcial |
| gsap-react | 10 | 0 | 3 | 0 | 0 | 71% | Parcial |
| gsap-scrolltrigger | 9 | 0 | 4 | 0 | 0 | 69% | Parcial |
| gsap-utils | 1 | 0 | 13 | 0 | 0 | 7% | Pre-impl |
| next-best-practices | 9 | 1 | 3 | 0 | 0 | 75% | Violation |
| next-cache-components | 5 | 1 | 4 | 0 | 2 | 62% | Violation |
| next-upgrade | 10 | 0 | 1 | 0 | 3 | 83% | Completo |
| nextjs-rate-limiting-protection | 2 | 0 | 6 | 1 | 1 | 18% | Parcial |
| nextjs16-skills | 6 | 0 | 2 | 1 | 1 | 75% | Parcial |
| pwa-mobile-optimization | 5 | 0 | 5 | 0 | 0 | 50% | Parcial |
| react-doctor | 8 | 0 | 3 | 3 | 5 | 61% | Parcial |
| shadcn-ui | 2 | 0 | 0 | 0 | 0 | 100% | Completo |
| sileo-toast-notifications | 7 | 0 | 3 | 1 | 3 | 63% | Parcial |
| tailwind-v4-shadcn | 10 | 0 | 1 | 0 | 0 | 91% | Completo |
| tanstack-query | 7 | 0 | 3 | 0 | 0 | 70% | Parcial |
| tanstack-table | 10 | 0 | 1 | 0 | 0 | 91% | Completo |
| vercel-composition-patterns | 8 | 2 | 1 | 0 | 0 | 73% | Violation |
| vercel-react-best-practices | 11 | 2 | 1 | 0 | 0 | 79% | Violation |

## VIOLATION (código contradice la skill)

- [ ] `next-best-practices/config-cache-components-off` — `cacheComponents: true` no presente en `apps/web/next.config.mjs` (severidad: error). Acción: habilitar Cache Components o retargetear la regla si la decisión de producto es no usarlo todavía.
- [ ] `next-cache-components/config-cache-components-off` — mismo hecho que la anterior (regla independiente de otra skill). Acción: idem.
- [ ] `vercel-react-best-practices/config-cache-components` — mismo hecho (tercera regla sobre el mismo config). Acción: idem.
- [x] `vercel-composition-patterns/anti-pattern-use-context` — `wallet/context/WalletContext.ts:30,54` usa `useContext(WalletContext)` en lugar de `use()`. Confirmado, pero el propio archivo (líneas 51-54) documenta la decisión como canónica → conflicto decisión-vs-regla, no bug. Acción: decidir si la convención del repo (GGA/AGENTS) prevalece y retargetear la regla.
- [x] `vercel-composition-patterns/anti-pattern-manual-memo` y `vercel-react-best-practices/anti-pattern-use-memo` — `games/pong/usePongProductionState.ts:112` usa `useCallback` como accessor de ref (sin listeners). Confirmado que la excepción de la regla no aplica; el React Compiler debería cubrirlo. Acción: refactor menor o retarget de la regla para accessors de ref.

## DRIFT (versión/config desalineada)

- [ ] `agentation/version-up-to-date` — `apps/web/package.json:39` pina `^3.0.1` (instalado 3.0.2), latest 3.1.2. La skill ya documenta 3.1.2; falta bump del paquete (fuera del alcance de este PR de skills; requiere `pnpm update agentation`).
- [ ] `core-web-vitals/config/cache-components` y `config/partial-prefetching` — no habilitados en `next.config.mjs` (coherente con las violaciones anteriores; misma decisión pendiente).
- [ ] `react-doctor/config-file` — `react-doctor.config.json` usa la clave `ignore`; la API actual del upstream usa el nuevo nombre del campo. Migrar config cuando se adopte.
- [ ] `nextjs16-skills/config-headers-redirect` — `skipProxyUrlNormalize` no encontrado en `proxy.ts` ni config (regla probablemente obsoleta tras el rename a proxy.ts). Revisar target de la regla.

## NOT_IMPL (patrón documentado aún sin implementar) — verificados contra código real

- [ ] `core-web-vitals`: preload/priority para LCP, `sizes` en next/image, Suspense fallback dimensionado, React `<Activity>` — sin uso en `apps/web/src/**`.
- [ ] `gsap-core` / `gsap-scrolltrigger`: `contextSafe`, `gsap.matchMedia()` para reduced-motion (se usa `window.matchMedia` directamente), `once: true`, `scrub` — los gaps reducidos están documentados en `apps/web/src/landing/gsap-config.ts:8-13`.
- [ ] `gsap-performance`: `gsap.config()`, `force3D`, `autoSleep`, `lagSmoothing`, `ticker.remove`, stagger en producción — marcados NOT_IMPL explícitamente en el propio `gsap-config.ts` (deuda consciente del equipo).
- [ ] `gsap-plugins`: cleanup de SplitText en return de useGSAP (el `split.revert()` actual está dentro del callback `onSplit` en `HeroReveal.tsx:160`), `Flip`, `ScrambleText`, `Observer`, `easeReverse` — no hay uso en producción.
- [ ] `gsap-utils`: helpers (`mapRange`, `snap`, `distribute`, etc.) sin uso — skill en estado pre-implementación; se activará con las animaciones VRF seed → rotation.
- [ ] `tanstack-query`: `queryOptions()` no usado (solo constantes en `shared/lib/query-options.ts`), invalidación de mutaciones vía `onSuccess/onSettled` no usada (deposit usa invalidación por predicado con `setTimeout` para el lag de RPC de Ronin — decisión documentada), `environmentManager` sin uso.
- [ ] `tanstack-table`: virtualización (`useVirtualizer`) no implementada aunque la dependencia está en package.json.
- [ ] `nextjs-rate-limiting-protection`: rate limiting actual es in-memory minimal (`shared/lib/rate-limit.ts`, decisión documentada en rules.yaml); Upstash, token bucket por ruta, `bodySizeLimit`, `allowedOrigins` sin implementar.
- [ ] `pwa-mobile-optimization`: viewport sin `userScalable:false`/`maximumScale:1`, SW sin gate de dev, `tag:` de notificaciones sin uso.
- [ ] `react-doctor`: `useActionState` sin uso (forms usan patrones alternativos).
- [ ] `sileo-toast-notifications`: `aria-live` del Toaster no verificable desde fuera (Sileo puede inyectarlo internamente).

## Falsos positivos descartados

- [x] `revalidateTag('landing')` en `sections.ts:32` es un comentario JSDoc, no una llamada real (regla `next-cache-components/security/ghsa-cache-confusion`).
- [x] Menciones de `framer-motion` en producción de landing: solo archivos de test (regla `gsap-core/anti-pattern-mix-gsap-framer`).
- [x] `will-change` en `DiceVisual.tsx`/`CoinVisual.tsx`: comentarios de Framer Motion, no GSAP (regla `gsap-performance/anti-pattern-overuse-will-change`).
- [x] `@theme` fuera de `globals.css`: vive en `tokens/theme.css` importado por `globals.css` — scope mismatch de la regla `tailwind-v4-shadcn/config/no-tailwind-config`, el proyecto sí usa CSS-first. Acción: ampliar el target de la regla a `apps/web/app/**/*.css`.

## Ambigüedades (Unk, requieren juicio humano)

- [ ] `nextjs-rate-limiting-protection/anti-pattern-in-memory-prod`: el rules.yaml exime explícitamente `shared/lib/rate-limit.ts` como defensa en profundidad deliberada; el verificador no puede resolver la contradicción regla-vs-nota.
- [ ] `nextjs16-skills/anti-pattern-dynamic-ssr-false-server`: `ssr: false` en 12 archivos, todos aparentemente Client Components (uso legítimo); sin trace del render tree completo.
- [ ] `sileo-toast-notifications/pattern-direct-import`: `from 'sileo'` en wrappers de infraestructura (`shared/lib/notify.ts`, `shared/lib/toast.ts`) y `layout.tsx` — la regla espera aislamiento total tras el wrapper; conflicto arquitectónico documentado.

## Estado del run

- Verificación: completada para las 23 skills del grupo frontend (4 sub-agentes, 0 fallos de sub-agente).
- Violaciones: 6 reportes sobre 3 hechos distintos (1 config x3 skills, 1 useCallback x2 skills, 1 useContext x1) — ninguna introducida por este refresh; son deudas preexistentes entre skills y código.
- Los NOT_IMPL en gsap-performance/gsap-plugins están autodocumentados como gaps conscientes en `gsap-config.ts`.
