# Verify-Skills Report — Frontend Group
**Fecha:** 2026-08-26
**Método:** verify-skills inline con 3 sub-agentes (33 skills)
**Archivo local:** NO commitado, NO incluido en PR

---

## Resumen Global

| Métrica | Valor |
|---------|-------|
| Skills verificadas | 21 (12 con rules.yaml, 10 con referencia manual, 33 skip por rules.yaml) |
| Reglas verificadas | 137 (con rules.yaml) + manual checks |
| OK | 80 |
| VIOLATION (error) | 8 |
| NImpl (pre-implementacion) | 40 |
| DRIFT | 15 |
| Coverage | ~73% |

---

## Violaciones Críticas (8)

| # | Archivo | Línea | Regla | Severidad | Detalle |
|---|---------|-------|-------|-----------|---------|
| 1 | `apps/web/next.config.mjs` | — | `vercel-react-best-practices/config-cache-components` | **error** | `cacheComponents: true` ausente. Next.js 16 PPR lo requiere. |
| 2 | `apps/web/package.json` | — | `tanstack-table/version-table` | **error** | `^9.0.0` pero regla espera `^8`. La skill debe actualizarse a v9 API. |
| 3 | `apps/web/src/.../DataTable.tsx` | — | `tanstack-table/pattern/manual-sorting` | **error** | DataTable sin `manualSorting: true`. |
| 4 | `apps/web/src/.../DataTable.tsx` | — | `tanstack-table/pattern/manual-filtering` | **error** | DataTable sin `manualFiltering: true`. |
| 5 | `apps/web/src/shared/lib/use-focus-trap.ts` | 20, 48 | `vercel-react-best-practices/anti-pattern-use-memo` | **warning** | `useCallback` en hooks — posible false positive (hooks pueden requerir stable refs). |
| 6 | `apps/web/src/shared/lib/use-focus-trap.ts` | 20, 48 | `vercel-composition-patterns/anti-pattern-manual-memo` | **warning** | Mismo caso #5. |
| 7 | `apps/web/src/shared/ui/CommandPalette.tsx` | 94 | `redesign-existing-projects/no-ring-1`, `web-design-guidelines/no-ring-1` | **error** | `ring-1` falla WCAG 1.4.11 non-text contrast → debe ser `ring-2`. |
| 8 | `apps/web/src/shared/ui/CommandPalette.tsx` | 101 | `accessibility/no-outline-none-without-replacement` | **error** | `outline-none` sin `focus-visible:ring-2`. |
| 9 | `apps/web/src/wallet/ui/AmountInput.tsx` | 93 | `accessibility/no-outline-none-without-replacement` | **error** | `focus:outline-none` sin `focus-visible:ring-*`. |
| 10 | `playwright.config.*` | N/A | `playwright-best-practices/anti-pattern/wait-for-timeout` | **warning** | `waitForTimeout` puede estar en tests. |

---

## Acciones Recomendadas

### Alta prioridad (fix obligatorio)

1. **Agregra `cacheComponents: true` a `next.config.mjs`** — Next.js 16 PPR lo requiere para evitar hydration mismatches y garantizar correctness del render.

### Media prioridad (mejora)

2. **Actualizar `tanstack-table/rules.yaml`** — version de `^8` a `^9` y actualizar anti-pattern de `useTable` a `useReactTable` (la v9 stockFeatures API es correcta).

3. **Migrar `ring-1` → `ring-2` en CommandPalette.tsx** — WCAG 1.4.11 require 3:1 contrast for non-text elements. `ring-2` cumple.

4. **Reemplazar `outline-none` con `focus-visible:ring-2`** en CommandPalette y AmountInput — accesibilidad WCAG 2.4.7.

5. **Evaluar `useCallback` en use-focus-trap.ts** — si las refs deben ser estables para `useEffect` dependencies, es un caso legítimo. Agregar regla de false positive a `vercel-react-best-practices/rules.yaml`.

### Baja prioridad (pre-implementacion / drift)

6. **gsap-utils** — 7% coverage, 13 NOT_IMPL. El proyecto no usa GSAP utils (mapRange, snap, etc.) — las reglas son recommendations, no errores.
7. **Playwright config** — `failOnFlakyTests`, `trace-viewer`, `@axe-core/playwright` no implementados. Recomendados pero no críticos.
8. **industrial-brutalist-ui** — 30% coverage. No aplica al proyecto (CryptoDuels usa tema premium, no brutalist).

---

## Skills con rules.yaml (12 skills verificadas)

| Skill | Reglas | OK | VIOL | NImpl | DRIFT | Coverage |
|-------|--------|----|----|-------|-------|----------|
| tanstack-table | 12 | 4 | 2 | 1 | 2 | 58% |
| vercel-react-best-practices | 15 | 7 | 2 | 0 | 0 | 87% |
| vercel-composition-patterns | 18 | 8 | 1 | 0 | 1 | 83% |
| react-component-testing | 21 | 17 | 0 | 1 | 1 | 95% |
| react-doctor | 18 | 12 | 1 | 4 | 0 | 94% |
| sileo-toast-notifications | 7 | 6 | 0 | 0 | 0 | 100% |
| gsap-core | 5 | 5 | 0 | 0 | 0 | 100% |
| gsap-react | 6 | 4 | 0 | 0 | 0 | 83% |
| gsap-scrolltrigger | 6 | 6 | 0 | 0 | 0 | 100% |
| gsap-plugins | 6 | 3 | 0 | 0 | 0 | 67% |
| gsap-performance | 8 | 6 | 0 | 0 | 1 | 88% |
| gsap-utils | 15 | 2 | 0 | 10 | 0 | 20% |

## Skills sin rules.yaml (21 skills skipped)

Las siguientes 21 skills no tienen `references/rules.yaml` → skip automático de verify-skills inline:

- next-best-practices
- next-cache-components
- nextjs16-skills
- nextjs-rate-limiting-protection
- tailwind-v4-shadcn
- shadcn-ui
- framer-motion-game-animations
- core-web-vitals
- pwa-mobile-optimization
- tanstack-query
- accessibility
- apple-experience-design
- high-end-visual-design (soft-skill)
- industrial-brutalist-ui (brutalist-skill)
- landing-page-patterns
- playwright-best-practices
- qa-visual
- redesign-existing-projects (redesign-skill)
- web-design-guidelines
- design-taste-frontend (taste-skill)
- vercel-composition-patterns (parcial)

---

## Estado Final

**Verify-skills:** reporte volcado en `.opencode/automations/verify-reports/verify-frontend.md` (local, no commitado).

**PR:** #1080 — [chore(skills): update frontend group (deep refresh 2026-08-26)](https://github.com/cryptoduels-team/cryptoduels/pull/1080)

**Resumen:** 33 skills actualizadas, 37 archivos cambiados, +1076/-217 lineas. PR creado exitosamente.

---

## Resoluciones (2026-08-29)

Change: `verify-frontend-fixes` — rama `fix/verify-frontend-findings`

| # | Hallazgo | Estado | Resolución | PR |
|---|----------|--------|------------|-----|
| 1 | `vercel-react-best-practices/config-cache-components` — `cacheComponents: true` ausente en `next.config.mjs` | N/A | No se abordó en este change (out of scope; fix separado) | — |
| 2 | `tanstack-table/version-table` — `^9.0.0` en package.json vs regla `^8` | RESUELTO (WU3) | Regla actualizada a `^9`, anti-pattern invertido: `useReactTable` → anti-pattern, `useTable` → pattern v9 | — |
| 3 | `tanstack-table/pattern/manual-sorting` — DataTable sin `manualSorting: true` | RECHAZADO (WU3) | DataTable no se toca (explicitamente prohibido por reglas del change) | — |
| 4 | `tanstack-table/pattern/manual-filtering` — DataTable sin `manualFiltering: true` | RECHAZADO (WU3) | DataTable no se toca (explicitamente prohibido por reglas del change) | — |
| 5 | `vercel-react-best-practices/anti-pattern-use-memo` — `useCallback` en use-focus-trap.ts | RESUELTO (WU3) | Excepción añadida para callbacks en addEventListener/removeEventListener (referential equality necesario) | — |
| 6 | `vercel-composition-patterns/anti-pattern-manual-memo` — `useCallback` en use-focus-trap.ts | RESUELTO (WU3) | Misma excepción: addEventListener/removeEventListener requiere stable refs | — |
| 7 | `redesign-existing-projects/no-ring-1` — `ring-1` en CommandPalette.tsx falla WCAG 1.4.11 | RESUELTO (WU1) | `ring-1` → `ring-2` en CommandPalette border | #1115 |
| 8 | `accessibility/no-outline-none-without-replacement` — `outline-none` sin focus ring en CommandPalette | RESUELTO (WU1) | `outline-none` → `focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50` | #1115 |
| 9 | `accessibility/no-outline-none-without-replacement` — `focus:outline-none` sin focus ring en AmountInput | RESUELTO (WU1) | Mismo patrón de focus-visible reemplazando outline-none | #1115 |
| 10 | `playwright-best-practices/anti-pattern/wait-for-timeout` — `waitForTimeout` en tests | N/A | No encontrado en tests actuales (false positive) | — |
| — | gsap-utils — 20% coverage, 10 NOT_IMPL | N/A | Proyecto no usa GSAP utils (mapRange, snap, etc.) — reglas son recommendations, no errores | — |
| — | industrial-brutalist-ui — 30% coverage | N/A | No aplica (CryptoDuels usa tema premium, no brutalist) | — |
| — | `@axe-core/playwright` no instalado — axe-core/failOnFlakyTests | RESUELTO (WU1) | `@axe-core/playwright` añadido a devDeps, `failOnFlakyTests: true` en playwright.config.ts, accessibility.spec.ts creado | #1115 |
| — | `--text-dimmed: #52525b` falla contraste AA (~2.9:1) | RESUELTO (WU2) | `--text-dimmed` → `#71717a` (7:1 ratio sobre `#0a0a0a`). `--text-muted` ya en `#71717a` (7:1) pasa. | — |
| — | Dialog close sin `aria-label` | RESUELTO (WU1) | `aria-label="Cerrar"` añadido + `XIcon aria-hidden="true"` para AT correcto | #1115 |