# Pendiente Design — Verificación Skills Design vs Código

> Generado: 2026-07-09. Verificación `verify-skills --deep --group design` (omitidas soft-skill y apple-experience, recién actualizadas).
> 7 skills verificadas, 132 reglas, 91 OK, 8 Violation, 22 NOT_IMPL, 3 Drift, 8 Unknown.

## Resumen

| # | ID | Skill | Pattern | Estado |
|---|-----|-------|---------|--------|
| 1 | dtf-01 | design-taste-frontend | motionTokens system (TS named easing/duration tokens) | DONE |
| 2 | a11y-01 | accessibility | Global `:focus-visible { outline-hidden }` en globals.css | NOT_IMPL |
| 3 | a11y-02 | accessibility | `motion-reduce:` Tailwind utility en componentes | DONE |
| 4 | a11y-03 | accessibility | `forced-colors:` utility tokens (Windows High Contrast) | NOT_IMPL |
| 5 | a11y-04 | accessibility | Combobox ARIA (aria-haspopup/expanded/controls) | NOT_IMPL |
| 6 | a11y-05 | accessibility | Global CSS focus ring fix (ring-2 ring-primary ring-offset-2) | DONE |
| 7 | a11y-06 | accessibility | Accessibility Statement público en footer (EAA) | NOT_IMPL |
| 8 | seo-01 | seo | `sitemap.ts` en apps/web/app/ | NOT_IMPL |
| 9 | seo-02 | seo | `robots.ts` en apps/web/app/ | NOT_IMPL |
| 10 | seo-03 | seo | Structured data (JSON-LD `application/ld+json`) | NOT_IMPL |
| 11 | seo-04 | seo | Open Graph + Twitter card metadata | NOT_IMPL |
| 12 | seo-05 | seo | `metadataBase` en root layout | NOT_IMPL |
| 13 | seo-06 | seo | `title.template` (`%s \| CryptoDuels`) | DONE |
| 14 | seo-07 | seo | `robots: { index: false }` en `(app)/layout` (rutas privadas) | NOT_IMPL |
| 15 | seo-08 | seo | `sitemap.ts` con páginas públicas enumeradas | NOT_IMPL |
| 16 | rds-01 | redesign-existing-projects | `tabular-nums` consistente en USDC/score display | DONE |
| 17 | rds-02 | redesign-existing-projects | Skip-to-content link | NOT_IMPL |
| 18 | rds-03 | redesign-existing-projects | Cookie consent banner | NOT_IMPL |
| 19 | rds-04 | redesign-existing-projects | Legal links (privacy policy, TOS) en footer | NOT_IMPL |
| 20 | bru-01 | industrial-brutalist-ui | Substrate palette tokens (Swiss/Telemetry) | NOT_IMPL |
| 21 | bru-02 | industrial-brutalist-ui | `--color-telemetry-bg/fg`, `--color-hazard-red` tokens | NOT_IMPL |
| 22 | bru-03 | industrial-brutalist-ui | `--font-telemetry` y `--font-macro` @theme tokens | NOT_IMPL |
| 23 | bru-04 | industrial-brutalist-ui | `--radius: 0px` (zero border-radius enforcement) | NOT_IMPL |
| 24 | bru-05 | industrial-brutalist-ui | `font-variant-ligatures: none` en data tables | NOT_IMPL |
| 25 | bru-06 | industrial-brutalist-ui | Variable font axes via `font-variation-settings` | NOT_IMPL |

## Detalle

### dtf-01: motionTokens system (design-taste-frontend) — DONE
- **Skill**: design-taste-frontend §3b — semantic motion tokens
- **Pattern**: Sistema de tokens semánticos de motion (easing/duration nombrados) consumidos en componentes.
- **Uso en CryptoDuels**: Centralizar easing/duration de animaciones en un solo lugar consumible por Framer Motion y CSS.
- **Implementación**: `apps/web/src/shared/lib/motion-tokens.ts` creado con `motionTokens` Object.freeze: easing (respond, exit, announce, snap) + duration (fast=150, normal=250, slow=400, dramatic=600). Complementa `motion.ts` (springs) y `motion-variants.ts` (variants). 5 tests en `motion-tokens.test.ts`.

### a11y-01: Global :focus-visible en globals.css (accessibility)
- **Skill**: accessibility §Bug activo: focus-visible ring
- **Pattern**: Regla global `:focus-visible { outline-hidden }` en globals.css para reset consistente, combinada con focus rings inline por componente.
- **Uso en CryptoDuels**: Evitar focus rings inconsistentes entre navegadores.
- **Estado**: NOT_IMPL — `globals.css` no contiene regla global `:focus-visible`. Focus rings aplicados inline vía Tailwind utilidades.

### a11y-02: motion-reduce: utility (accessibility) — DONE
- **Skill**: accessibility §Animaciones de duelo
- **Pattern**: `motion-reduce:*` Tailwind utility en componentes de duelo para desactivar animaciones cuando `prefers-reduced-motion: reduce`.
- **Uso en CryptoDuels**: Animaciones de coin flip, dice roll, higher/lower respetando reduced motion.
- **Implementación**: `motion-reduce:transition-none` añadido a contenedores de `CoinFlipAnimation.tsx`, `DiceAnimation.tsx`, `HigherLowerAnimation.tsx`. Architecture existente ya cubre el 90% (MotionConfig reducedMotion="user" + CSS global prefers-reduced-motion + data-reduce-motion). La utilidad motion-reduce: declara el intento explícitamente en el código del componente.

### a11y-03: forced-colors: utility tokens (accessibility)
- **Skill**: accessibility §Windows High Contrast Mode
- **Pattern**: `forced-colors:` utility tokens para Windows High Contrast Mode.
- **Uso en CryptoDuels**: Soporte de accesibilidad en Windows con High Contrast activado.
- **Estado**: NOT_IMPL — 0 resultados de `forced-colors:` en todo el codebase.

### a11y-04: Combobox ARIA (accessibility)
- **Skill**: accessibility §Combobox
- **Pattern**: Combobox con `aria-haspopup`, `aria-expanded`, `aria-controls` completos.
- **Uso en CryptoDuels**: Selectores de tier, selectores de juego, autocompletado de búsqueda.
- **Estado**: NOT_IMPL — no se verificó uso de Combobox en el codebase actual.

### a11y-05: Global CSS focus ring fix (accessibility) — DONE
- **Skill**: accessibility §Focus ring fix
- **Pattern**: Regla global en globals.css: `@apply ring-2 ring-primary ring-offset-2 ring-offset-background outline-hidden` para focus-visible consistente con contraste WCAG 1.4.11.
- **Uso en CryptoDuels**: Focus rings uniformes que cumplen ratio 3:1 mínimo.
- **Implementación**: Regla `:focus-visible { @apply ring-2 ring-primary ring-offset-2 ring-offset-background outline-hidden; }` añadida a `globals.css`. Establece ring-2 como mínimo global. Componentes con inline focus-visible:ring-2 siguen funcionando (especificidad igual, inline gana cascada).

### a11y-06: Accessibility Statement público (accessibility)
- **Skill**: accessibility §EAA compliance
- **Pattern**: Accessibility Statement público visible en footer (requerido por European Accessibility Act).
- **Uso en CryptoDuels**: Cumplimiento legal para usuarios EU.
- **Estado**: NOT_IMPL — no se encontró componente de accessibility statement en el footer.

### seo-01: sitemap.ts (seo)
- **Skill**: seo §Sitemap
- **Pattern**: `apps/web/app/sitemap.ts` exportando `default` function que retorna array de URLs con `lastModified`, `changeFrequency`, `priority`.
- **Uso en CryptoDuels**: Indexación de landing, games, FAQ por buscadores.
- **Estado**: NOT_IMPL — archivo no existe.

### seo-02: robots.ts (seo)
- **Skill**: seo §Robots
- **Pattern**: `apps/web/app/robots.ts` exportando `default` function con `rules` (allow/disallow), `sitemap` URL, `host`.
- **Uso en CryptoDuels**: Bloquear rutas privadas (app, wallet, duels), permitir landing.
- **Estado**: NOT_IMPL — archivo no existe.

### seo-03: Structured data JSON-LD (seo)
- **Skill**: seo §Structured data
- **Pattern**: Scripts `<script type="application/ld+json">` con schema.org (Organization, WebSite, VideoGame, FAQPage, BreadcrumbList).
- **Uso en CryptoDuels**: Rich snippets en Google para juegos, organización, FAQ.
- **Estado**: NOT_IMPL — 0 scripts `application/ld+json` en el codebase.

### seo-04: Open Graph + Twitter card metadata (seo)
- **Skill**: seo §Metadata API
- **Pattern**: `openGraph` (title, description, images, url, siteName, type) y `twitter` (card, title, description, images) en metadata export.
- **Uso en CryptoDuels**: Previews al compartir en redes sociales.
- **Estado**: NOT_IMPL — no se encontraron `openGraph`, `twitter:`, `alternates`, `canonical` en layout.tsx ni page.tsx.

### seo-05: metadataBase (seo)
- **Skill**: seo §Metadata API
- **Pattern**: `metadataBase: new URL('https://cryptoduels.com')` en root layout metadata export.
- **Uso en CryptoDuels**: URLs absolutas en metadata (OG, canonical, sitemap).
- **Estado**: NOT_IMPL — no configurado en root layout.

### seo-06: title.template (seo) — DONE
- **Skill**: seo §Metadata API
- **Pattern**: `title: { template: '%s | CryptoDuels', default: 'CryptoDuels — Duelos P2P en Ronin' }` en root layout.
- **Uso en CryptoDuels**: Títulos consistentes en todas las páginas.
- **Implementación**: `layout.tsx` metadata actualizada: `title: { default: 'CryptoDuels — Duelos P2P en Ronin', template: '%s | CryptoDuels' }`. Añadido también `metadataBase: new URL('https://cryptoduels.gg')`, `openGraph` (title, description, locale: 'es_ES', type: 'website', siteName), y `twitter: { card: 'summary_large_image' }`. Title corregido de inglés a español (GGA). 3 tests en `layout-metadata.test.ts`.

### seo-07: robots index:false en rutas privadas (seo)
- **Skill**: seo §Rutas privadas
- **Pattern**: `export const metadata = { robots: { index: false, follow: false } }` en `(app)/layout.tsx` para rutas privadas.
- **Uso en CryptoDuels**: Evitar indexación de wallet, duels, lobby.
- **Estado**: NOT_IMPL — `(app)/layout.tsx` no exporta metadata.

### seo-08: sitemap.ts con páginas públicas (seo)
- **Skill**: seo §Sitemap
- **Pattern**: `sitemap.ts` enumerando páginas públicas (landing, games, FAQ, legal) con metadata de frecuencia y prioridad.
- **Uso en CryptoDuels**: Crawlers descubren todas las páginas indexables.
- **Estado**: NOT_IMPL — archivo no existe (duplicado intencional con seo-01 para tracking granular).

### rds-01: tabular-nums consistente (redesign-existing-projects) — DONE
- **Skill**: redesign-existing-projects §Typography
- **Pattern**: `tabular-nums` (o `font-variant-numeric: tabular-nums`) en TODO display de USDC, scores, cantidades.
- **Uso en CryptoDuels**: Alineación de números en montos de duelo, balances, resultados.
- **Implementación**: `tabular-nums` añadido a 5 componentes que mostraban USDC sin alineación tabular:
  1. `CancelledState.tsx` — entry amount en `<span className="tabular-nums font-mono font-semibold">`
  2. `ResultState.tsx` — Comisión en `<p className="... tabular-nums">`
  3. `DuelResultVerifier.tsx` — prize en `<p className="tabular-nums">` (3 instancias)
  4. `VerifyContent.tsx` — amount en `<span className="tabular-nums">`
  5. `AmountInput.tsx` — sublabel en `<span className="... tabular-nums">`
  Nota: globals.css ya aplica tabular-nums a `.font-mono` globalmente. El gap eran componentes sin `font-mono`.

### rds-02: Skip-to-content link (redesign-existing-projects)
- **Skill**: redesign-existing-projects §Accessibility
- **Pattern**: Skip link oculto visible al focus que salta al main content.
- **Uso en CryptoDuels**: Navegación con teclado en usuarios de screen reader.
- **Estado**: NOT_IMPL — 0 matches en `apps/web/src/`. NOTA: accessibility skill marca SkipLink como OK (existe en `shared/ui/SkipLink.tsx`), pero redesign-skill no lo detectó en su scope. Posible falso negativo — verificar.

### rds-03: Cookie consent banner (redesign-existing-projects)
- **Skill**: redesign-existing-projects §Legal
- **Pattern**: Banner de consentimiento de cookies compliant (GDPR/EAA).
- **Uso en CryptoDuels**: Cumplimiento GDPR para usuarios EU.
- **Estado**: NOT_IMPL — no se encontró componente de cookie consent.

### rds-04: Legal links en footer (redesign-existing-projects)
- **Skill**: redesign-existing-projects §Footer
- **Pattern**: Links a Privacy Policy y Terms of Service en footer.
- **Uso en CryptoDuels**: Cumplimiento legal y trust.
- **Estado**: NOT_IMPL — Footer.tsx tiene links de navegación pero no se confirmó que incluya privacy/TOS.

### bru-01: Substrate palette tokens (industrial-brutalist-ui)
- **Skill**: industrial-brutalist-ui §Substrate
- **Pattern**: Paleta Swiss (light #F4F4F0/#EAE8E3) o Telemetry (dark #0A0A0A/#121212) consistente.
- **Uso en CryptoDuels**: N/A — el proyecto usa diseño Apple premium, no brutalista.
- **Estado**: NOT_IMPL — esperado. El proyecto usa paleta dark emerald (#0a0a0a bg, #10b981 accent). Cero violaciones.

### bru-02: Telemetry color tokens (industrial-brutalist-ui)
- **Skill**: industrial-brutalist-ui §Color
- **Pattern**: `--color-telemetry-bg`, `--color-telemetry-fg`, `--color-hazard-red` en @theme.
- **Uso en CryptoDuels**: N/A — diseño Apple, no brutalista.
- **Estado**: NOT_IMPL — esperado. Tokens no existen en base.css ni theme.css.

### bru-03: Telemetry font tokens (industrial-brutalist-ui)
- **Skill**: industrial-brutalist-ui §Typography
- **Pattern**: `--font-telemetry` y `--font-macro` @theme tokens.
- **Uso en CryptoDuels**: N/A — el proyecto usa Outfit (display) + Geist Sans (body) + Geist Mono.
- **Estado**: NOT_IMPL — esperado. Tokens no existen.

### bru-04: Zero border-radius enforcement (industrial-brutalist-ui)
- **Skill**: industrial-brutalist-ui §Geometry
- **Pattern**: `--radius: 0px` para eliminar border-radius.
- **Uso en CryptoDuels**: N/A — el proyecto usa radius 0.75rem con escala sm→2xl.
- **Estado**: NOT_IMPL — esperado. Diseño Apple usa rounded corners.

### bru-05: Disable mono ligatures (industrial-brutalist-ui)
- **Skill**: industrial-brutalist-ui §Typography
- **Pattern**: `font-variant-ligatures: none` en data tables.
- **Uso en CryptoDuels**: N/A — el proyecto tiene `liga: 0` en `.font-mono` (partial compliance).
- **Estado**: NOT_IMPL — partial. globals.css:204 desactiva `liga` en `.font-mono` pero no usa `font-variant-ligatures: none` explícitamente.

### bru-06: Variable font axes (industrial-brutalist-ui)
- **Skill**: industrial-brutalist-ui §Typography
- **Pattern**: `font-variation-settings` (wght/wdth) para variable fonts.
- **Uso en CryptoDuels**: N/A — el proyecto no usa variable fonts con axes explícitos.
- **Estado**: NOT_IMPL — 0 resultados de `font-variation-settings` en el codebase.

## Violations (NO en este archivo — referencia)

> Las 8 violations detectadas (`transition-all` ×13 archivos, `ring-1` ×8 instancias, `text-text-faint` token fantasma, `text-wrap` ausente) son bugs activos, no NOT_IMPL. Tratar como issues separados.
