## Freshness Score: gsap-utils

| Criterio | Resultado |
|----------|-----------|
| Version match (3.15.0 == latest estable) | [PASS] — metadata: 3.15.0, lockfile: gsap@3.15.0, npm: latest 3.15.0 |
| No breaking changes sin mencionar | [PASS] — yoyoEase → easeReverse documented in wrapYoyo section |
| No features nuevas relevantes sin mencionar | [PARTIAL] — `easeBy` helper (standalone, gsap 3.15+) missing from helpers table |
| Recent update (ultima actualización documentada) | [FAIL] — no timestamp `last_updated` en frontmatter |
| **Score total** | **75/100** |

### Notes del escaneo

- **Structure**: 320 lines, well within 400-line cap ✅
- **references/rules.yaml**: G6/G7 patterns synced ✅ — version match, all pattern/anti-pattern rules align
- **gsap@3.15.0** confirmed in pnpm-lock.yaml (6716: `gsap@3.15.0:`) ✅
- **@gsap/react@2.1.2** confirmed in pnpm-lock.yaml ✅
- **Standalone helpers table**: 12 helpers documented from `gsap/helpers`, but missing `easeBy` (new in 3.15)
- **SplitText 3.13 note**: still valid context for legacy users, but marked as such ✅

### Gap identified: `easeBy`

GSAP 3.15 added `easeBy()` as a standalone helper: applies an ease curve to incrementally shift a value by a fixed amount. Useful for landing page elements that subtly oscillate or have ease-driven hover states.

Source: https://gsap.com/docs/v3/HelperFunctions/helpers/easeBy/