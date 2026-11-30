## Freshness Score: gsap-utils — 2026-11-17

| Criterio | Resultado |
|----------|-----------|
| Version match (3.15.1 == latest estable) | [PASS] — frontmatter `version: 3.15.1`, lockfile `gsap@3.15.1`, registry latest 3.15.1 (publicado 2026-11-04) |
| No breaking changes sin mencionar | [FAIL] — corregido en esta pasada: `import { ... } from "gsap/helpers"` no resuelve |
| No features nuevas relevantes sin mencionar | [PASS] — los 17 utils oficiales están documentados |
| Recent update | [PASS] — `verified: 2026-11-17` |
| **Score total** | **80/100** |

### Correcciones aplicadas

1. **`gsap/helpers` no existe** (breaking, runtime). El tarball de gsap 3.15.1 tiene 179 archivos y ningún
   `helpers.js`: https://data.jsdelivr.com/v1/packages/npm/gsap@3.15.1 . Los helper functions son snippets
   copiables de https://gsap.com/docs/v3/HelperFunctions/ , con el código fuente mostrado en cada página
   (p. ej. https://gsap.com/docs/v3/HelperFunctions/helpers/callAfterResize ). El import se sustituyó por el
   procedimiento de copia a un módulo propio.
2. **`easeToLinear` existe** — la nota "no verificado" del snapshot anterior era errónea; la página responde.
3. **`easeBy` NO existe** (404). El gap que proponía el snapshot 2026-09-28 se descarta: nunca se añadió.
4. Los 27 helpers de la tabla resuelven (comprobados uno a uno); no queda ningún 404 en la tabla.
5. `rules.yaml`: `expect` pasa a `gsap@^3.15.1` (coincide con `apps/web/package.json`); se añade
   `anti-pattern-helper-import` (severity error) y `pattern-quickTo` — el código ya citaba ese rule id en
   `apps/web/src/landing/gsap-config.ts` sin que la regla existiera.
6. `CryptoDuels Patterns` marca los ejemplos como previstos: hoy solo `toArray` está en código
   (`StatsCounter.tsx:30`, `ScrollReveal.tsx:38`).

### Fuera de alcance (pertenece a otras skills GSAP)

- `ScrollTrigger.refresh()` anclado a `document.fonts.ready` → gsap-scrolltrigger / gsap-performance.
- `4.0.0-beta.5` pre-release (era beta.4 el 2026-11-17): no migrar, sin fecha estable publicada.
