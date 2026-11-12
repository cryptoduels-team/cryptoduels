# Modern Web Guidance — survey (209 guías)

Estado: borrador de evaluación, 2026-11-11. Fuente: GoogleChrome/modern-web-guidance.
Leído por subagente `gentle-ai-explore`; **no verificado línea a línea por el orquestador**.

## Candidatas de valor real (tras descartar lo ya cubierto)

| Guide | Qué aporta | Skill destino | Esfuerzo |
|---|---|---|---|
| `security/sanitize-untrusted-html` | `Element.setHTML()` + `Sanitizer` como sustituto de `innerHTML` | security-hardening-app | S |
| `security/secure-external-subresources` | SRI (`integrity`) + `crossorigin` + `referrerpolicy` en CDN | security-hardening-app | S |
| `forms/validate-input-after-interaction` | `:user-invalid` / `:user-valid`: validar tras interacción, no al cargar | accessibility, usdc-erc20-approval-flows | M |
| `css/design-token-reactivity` | `@container style(--token: value)` para tematizar por token | tailwind-v4-shadcn | S |
| `visual-design/visually-stable-font-fallbacks` | `font-size-adjust: from-font` elimina CLS por intercambio de fuente | tailwind-v4-shadcn | S |
| `accessibility/respect-os-text-scale` | `<meta name="text-scale">` + unidades relativas, sin override en `:root` | accessibility | S |
| `ui-atoms/scroll-*` | `@container scroll-state(...)` sustituye listeners de scroll para header que se encoge, progreso, affordances | gsap-scrolltrigger (landing) | S c/u |
| `user-experience/form-factor-adaptation` | 24×24 mínimo (44×44 táctil), `safe-area-inset`, `text-wrap: balance` | frontend-web3, accessibility | S |

## Afirmaciones del subagente que NO se sostienen

- `trusted-types` como "lo más valioso y ausente": **ya está** en
  `security-hardening-app` (sección "Trusted Types (DOM XSS — Baseline 2026)").
- `validate-origins` con `Origin.from()` / `isSameOrigin()`: **esa API no existe**
  en la plataforma web. La validación de origen es comparación de cadenas contra
  una allow-list (lo que ya hace el worker). No adoptar sin verificar la guía.
- Soporte de navegador sin comprobar en: `@container scroll-state()`,
  `interpolate-size`/`calc-size()`, `<meta name="text-scale">`, `overlay`.
  Todas son Chrome-first; el producto sirve usuarios reales en Safari.

## Descartadas (resumen)

built-in-ai, webmcp, wasm, chrome-extensions, web-components/html (React-first),
passkeys (usamos SIWE), autofill tradicional (wallet), `ui-components/*` y
`ui-behaviors/*` restantes (cubiertos por shadcn/ui y las guías adoptadas),
la mayoría de `performance/*` (cubiertos por la skill core-web-vitals y Next PPR).
