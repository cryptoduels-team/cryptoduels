---
name: industrial-brutalist-ui
description: Raw mechanical interfaces fusing Swiss typographic print with military terminal aesthetics. Rigid grids, extreme type scale contrast, utilitarian color, analog degradation effects. For data-heavy dashboards, portfolios, or editorial sites that need to feel like declassified blueprints.
scope: frontend
version: 2026-11-24
verified: 2026-11-24
auto_invoke:
  - "Use when relevant: Raw mechanical interfaces fusing Swiss typographic print with military terminal aesthetics"
---

# SKILL: Industrial Brutalism & Tactical Telemetry UI

> Verificado: 2026-11-24. (Refresh: fuentes `[trend]` re-verificadas vivas y sin contradicción — Fireart actualizado 2026-11-16; añadida la disciplina de transiciones de WIG en §6. Sin otro delta.)
>
> **Pin vs latest (no confundir):** el repo fija `tailwindcss` en **4.2.4 exacto** (`apps/web/package.json`, sin `^`, per AGENTS.md) — ese pin es correcto y no se toca. La versión **latest** del paquete es **4.3.5** (2026-11-06). Toda feature marcada `(v4.3+)` en este documento está gated: aplicarla solo tras el upgrade del repo. Sin breaking changes entre 4.2 y 4.3. Fuentes: [v4.3.5](https://github.com/tailwindlabs/tailwindcss/releases/tag/v4.3.5), [Tailwind v4.3 blog](https://tailwindcss.com/blog/tailwindcss-v4-3), [upgrade guide](https://tailwindcss.com/docs/upgrade-guide), [`registry.npmjs.org/tailwindcss`](https://registry.npmjs.org/tailwindcss).
>
> Delta acumulado `(v4.3+)`: `@container-size`, `scrollbar-*`, `zoom-*`, `tab-*`, `stacked @variant`, `font-feature-*`, `block/inline-*`, `@apply` mixins, `--default()`, achromatic oklch, CSS nesting sin Lightning CSS, logical props deprecados (`start-/end-*` → `inset-s-*/inset-e-*`), y **`@tailwindcss/turbopack` (4.3.4)** — plugin de Tailwind para builds con Turbopack. Fuentes: [v4.3.5](https://github.com/tailwindlabs/tailwindcss/releases/tag/v4.3.5), [v4.3.4](https://github.com/tailwindlabs/tailwindcss/releases/tag/v4.3.4), [v4.3.1](https://github.com/tailwindlabs/tailwindcss/releases/tag/v4.3.1), [v4.3.0](https://github.com/tailwindlabs/tailwindcss/releases/tag/v4.3.0), [v4.2.0](https://github.com/tailwindlabs/tailwindcss/releases/tag/v4.2.0).
>
> **Provenance (leer antes de citar):** las afirmaciones marcadas `[trend]` provienen de blogs de industria (Fireart, WebToolsHub), **no de fuentes primarias** — sirven como orientación de dirección de diseño, no como hecho verificado. Todo lo demás se ancla en release tags, registries o docs oficiales.
>
> Delta 2026-09-01 (animación e iconos): corregido el mecanismo de gratuidad de GSAP (GSAP 3.13.0, 30-abr-2025, por patrocinio de Webflow — NO una adquisición); añadido `easeReverse` de GSAP 3.15.0 (proyecto pin `gsap@^3.15.0`), que sustituye a `yoyoEase` (deprecado); añadida regla de sufijo `*Icon` en `@phosphor-icons/react` (deprecated sin sufijo desde v2.1.8). Fuentes: [GSAP 3.13.0](https://github.com/greensock/GSAP/releases/tag/3.13.0), [Webflow — GSAP becomes free](https://webflow.com/blog/gsap-becomes-free), [GSAP 3.15.0](https://github.com/greensock/GSAP/releases/tag/3.15.0), [GSAP 3.15 blog](https://gsap.com/blog/3-15), [Phosphor v2.1.8](https://github.com/phosphor-icons/react/releases/tag/v2.1.8).

## 1. Skill Meta
**Name:** Industrial Brutalism & Tactical Telemetry Interface Engineering
**Description:** Advanced proficiency in architecting web interfaces that synthesize mid-century Swiss Typographic design, industrial manufacturing manuals, and retro-futuristic aerospace/military terminal interfaces. This discipline requires absolute mastery over rigid modular grids, extreme typographic scale contrast, purely utilitarian color palettes, and the programmatic simulation of analog degradation (halftones, CRT scanlines, bitmap dithering). The objective is to construct digital environments that project raw functionality, mechanical precision, and high data density, deliberately discarding conventional consumer UI patterns.

**2026 context:** This style has resurged as **tactile brutalism** — the disciplined counter-reaction to AI-generated SaaS homogeneity (gradient-driven Aurora UI à la Linear/Vercel/Stripe). Tactile brutalism is intentionally raw but executed with precision; it must NOT be confused with chaotic anti-design. UX research in 2026 showed disciplined brutalist layouts scored reasonable usability, while chaotic variants saw task success drop to 8–10% on information-heavy pages `[trend]` — source is a design-agency blog, treat the number as directional, not measured. Either way the operative rule is the same and comes from the method itself, not from the blog: discipline is non-negotiable.

Two additional sub-patterns have crystallized since mid-2026:
* **Clean Brutalism (SaaS/B2B refined):** The corporate cousin — structural honesty of brutalism paired with mathematical precision of modern minimalism. Monochromatic Zinc palettes, stark border-based elevation, structural typography. Dominant pattern for dev-tools, B2B SaaS, and operator-facing dashboards. No shadows — depth via 1px solid borders + background inversion on hover. `[trend]` Secondary source: [WebToolsHub — Clean Brutalism 2026](https://www.webtoolshub.online/blog/clean-brutalism-minimalist-saas-ui-design-2026). The mechanics below (1px borders, monochrome scale, `rounded-sm` max) stand on their own; the label is just a naming convention.
* **Anti-grid brutalism:** A reaction to bento layout ubiquity — deliberately broken grid flow, raw HTML aesthetics, monospace-everything. This is a positioning play: "when everyone looks like Apple, looking different is the differentiator." Use only when brand identity explicitly calls for it.

## 2. Visual Archetypes
Three distinct archetypes available. **Pick ONE per project/section and commit to it. Do not alternate or mix within the same interface.**

### 2.1 Swiss Industrial Print
Derived from 1960s corporate identity systems and heavy machinery blueprints.
*   **Characteristics:** High-contrast light modes (newsprint/off-white substrates). Reliance on monolithic, heavy sans-serif typography. Unforgiving structural grids outlined by visible dividing lines. Aggressive, asymmetric use of negative space punctuated by oversized, viewport-bleeding numerals or letterforms. Heavy use of primary red as an alert/accent color.

### 2.2 Tactical Telemetry & CRT Terminal
Derived from classified military databases, legacy mainframes, and aerospace Heads-Up Displays (HUDs).
*   **Characteristics:** Dark mode exclusivity. High-density tabular data presentation. Absolute dominance of monospaced typography. Integration of technical framing devices (ASCII brackets, crosshairs). Application of simulated hardware limitations (phosphor glow, scanlines, low bit-depth rendering).

### 2.3 Clean Brutalism (SaaS/B2B Refined)
Derived from 2026 dev-tools and B2B SaaS platforms (Vercel `/docs`, Linear changelog, Gumroad).
*   **Characteristics:** Monochromatic Zinc/Slate scales. 1px solid border-based elevation (zero shadows). Structural typography (massive headings, dense body). Sharp corners or slight `rounded-sm`. Single accent color (often the primary CTA). Designed for perceived reliability — an interface that looks "highly engineered" correlates with higher trust in financial/enterprise contexts. Source: [WebToolsHub — Clean Brutalism 2026](https://www.webtoolshub.online/blog/clean-brutalism-minimalist-saas-ui-design-2026).

## 3. Typographic Architecture
Typography is the primary structural and decorative infrastructure. Imagery is secondary. The system demands extreme variance in scale, weight, and spacing.

### 3.1 Macro-Typography (Structural Headers)
*   **Classification:** Neo-Grotesque / Heavy Sans-Serif.
*   **Optimal Web Fonts (2026):**
    *   **Free / Open Source:** Inter (Extra Bold/Black), Archivo Black, Roboto Flex (Heavy axis), Overused Grotesk (variable, Helvetica-inspired), Geist Sans (Vercel, variable).
    *   **Premium / Foundry:** Neue Haas Grotesk (Black), Suisse Int'l (Black, 18 styles), Söhne (Klim Type — modern Akzidenz-Grotesk), Aktiv Grotesk (Bruno Maag — Weight/Width/Italic variable axes), GT Flexa (variable-first, 112 styles), Swiss NG (132 styles + variable), Monument Extended, Helvetica Now.
    *   **Variable axes to exploit:** prefer fonts with `wght` + `wdth` axes for kinetic typography (font weight/width mapped to scroll position is a 2026 hallmark). Use `font-variation-settings` directly, not `font-weight` aliases.
*   **Implementation Parameters:**
    *   **Scale:** Deployed at massive scales using fluid typography (e.g., `clamp(4rem, 10vw, 15rem)`).
    *   **Tracking (Letter-spacing):** Extremely tight, often negative (`-0.03em` to `-0.06em`), forcing glyphs to form solid architectural blocks.
    *   **Leading (Line-height):** Highly compressed (`0.85` to `0.95`).
    *   **Casing:** Exclusively uppercase for structural impact.

### 3.2 Micro-Typography (Data & Telemetry)
*   **Classification:** Monospace / Technical Sans. **In 2026, prefer variable monospace fonts** — they cut payload and let you tweak weight/width without shipping multiple files.
*   **Optimal Web Fonts (2026):**
    *   **Free / Open Source:** **Geist Mono** (Vercel, variable weight axis, no ligatures, OFL — pairs naturally with Geist Sans), **JetBrains Mono** (variable, programming ligatures), **Maple Mono v7** (OFL — variable `wght` + custom OpenType, rounded glyphs with larger x-height; v7 completely remade with smarter ligatures; notably strong for financial numerics where `0`/`O` disambiguation is critical; disable ligatures for data tables same as other monos), IBM Plex Mono, Space Mono, VT323 (CRT/pixel), Courier Prime, Commit Mono.
    *   **Premium:** **Berkeley Mono v2 / TX-02** (U.S. Graphics — variable with 3 axes: `wdth`, `wght`, `slnt`; 5 widths x 12 weights x 2 slants; 150+ ligatures; ~$75 dev license). The reference for premium telemetry interfaces in 2026.
    *   **Pairing rule:** if macro is Inter/Geist Sans → micro is Geist Mono or JetBrains Mono (geometric rationality). If macro is Söhne/Suisse → Berkeley Mono (refined humanist mono). Maple Mono suits contexts where slightly warmer mono feel is acceptable (audit logs, less military-strict).
*   **Font Feature Settings (v4.3+):** Use Tailwind's `font-feature-*` utility to control OpenType features per-element, not just globally. For telemetry interfaces, pair `font-features-tnum` (tabular nums) with `font-features-calt` (contextual alternates) on macro headers but disable on data rows. Source: [Tailwind v4.3.0](https://github.com/tailwindlabs/tailwindcss/releases/tag/v4.3.0).
*   **Implementation Parameters:**
    *   **Scale:** Fixed and small (`10px` to `14px` / `0.7rem` to `0.875rem`).
    *   **Tracking:** Generous (`0.05em` to `0.1em`) to simulate mechanical typewriter spacing or terminal matrices.
    *   **Leading:** Standard to tight (`1.2` to `1.4`).
    *   **Casing:** Exclusively uppercase. Used for all metadata, navigation, unit IDs, and coordinates.
    *   **Ligatures:** Disable (`font-variant-ligatures: none`) for telemetry/data tables — `=>` should read as two glyphs, not a single arrow. Keep ligatures only when displaying source code blocks.

### 3.3 Textural Contrast (Artistic Disruption)
*   **Classification:** High-Contrast Serif.
*   **Optimal Web Fonts:** Playfair Display, EB Garamond, Times New Roman.
*   **Implementation Parameters:** Used exceedingly sparingly. Must be subjected to heavy post-processing (halftone filters, 1-bit dithering) to degrade vector perfection and create textural juxtaposition against the clean sans-serifs.

## 4. Color System
The color architecture is uncompromising. Gradients, soft drop shadows, and modern translucency are strictly prohibited. Colors simulate physical media or primitive emissive displays.

**CRITICAL: Choose ONE substrate palette per project and use it consistently. Never mix light and dark substrates within the same interface.**

### If Swiss Industrial Print (Light):
*   **Background:** `#F4F4F0` or `#EAE8E3` (Matte, unbleached documentation paper).
*   **Foreground:** `#050505` to `#111111` (Carbon Ink).
*   **Accent:** `#E61919` or `#FF2A2A` (Aviation/Hazard Red). This is the ONLY accent color. Used for strike-throughs, thick structural dividing lines, or vital data highlights.

### If Tactical Telemetry (Dark):
*   **Background:** `#0A0A0A` or `#121212` (Deactivated CRT).
*   **Foreground:** `#EAEAEA` (White phosphor). This is the primary text color.
*   **Accent:** `#E61919` or `#FF2A2A` (Aviation/Hazard Red). Same red, same rules.
*   **Terminal Green (`#4AF626`):** Optional. Use ONLY for a single specific UI element (e.g., one status indicator or one data readout) — never as a general text color. If it doesn't serve a clear purpose, omit it entirely.

### If Clean Brutalism (SaaS/B2B — Monochrome):
*   **Background:** `#FFFFFF` or `#FAFAFA` / `#09090B` for dark mode.
*   **Foreground:** `#18181B` (Zinc 900) / `#FAFAFA` (Zinc 50).
*   **Borders/Elevation:** `#D4D4D8` (Zinc 300) / `#27272A` (Zinc 800) — 1px solid, NO shadows.
*   **Accent:** ONE accent — typically the primary CTA color (often black or a single saturated hue). Everything else is grayscale. Source: [WebToolsHub — Clean Brutalism 2026](https://www.webtoolshub.online/blog/clean-brutalism-minimalist-saas-ui-design-2026).
### Alternative Muted Palettes (Tailwind v4.2.0+)
Nuevas palettes `mauve`, `olive`, `mist`, `taupe`, `blueberry`, `saffron`, `grape` añadidas a Tailwind v4.2.0. Útiles para brutalismo limpio sin necesitar colores saturados artificiales:
*   **Muted Olive:** `--color-olive-50: oklch(...)` — funciona como reemplazo natural del off-white `#EAE8E3` para fondos warm con carácter técnico sin parecer "designer".
*   **Dark Taupe:** `(--color-taupe-950`~`--color-taupe-900) — alternativa al `#0A0A0A` para telemetry dark mode con más profundidad cromática.
*   **Mist Blue:** `(--color-mist-50`~`--color-mist-950) — alternativa grisáxa azulada para sufixos de metadata (timestamps, hashes, checksums).
*   **Grape/Mauve/Blueberry/Saffron:** Únicas como accent secundario para estados (error, warning, success, info) sin romper la monotonía del brutalismo limpio.

## 5. Layout and Spatial Engineering
The layout must appear mathematically engineered. It rejects conventional web padding in favor of visible compartmentalization.

*   **The Blueprint Grid:** Strict adherence to CSS Grid architectures. Elements do not float; they are anchored precisely to grid tracks and intersections.
*   **Visible Compartmentalization:** Extensive utilization of solid borders (`1px` or `2px solid`) to delineate distinct zones of information. Horizontal rules (`<hr>`) frequently span the entire container width to segregate operational units.
*   **Bimodal Density:** Layouts oscillate between extreme data density (tightly packed monospace metadata clustered together) and vast expanses of calculated negative space framing macro-typography.
*   **Geometry:** Absolute rejection of `border-radius`. All corners must be exactly 90 degrees to enforce mechanical rigidity. Clean Brutalism variant allows `rounded-sm` (`2px`) only.
*   **Bento Grid Paradox (2026):** Modular block layouts (Bento/Apple-style) are heavily used for desktop but collapse to single-column on mobile, destroying narrative flow. **Solution:** use native CSS Grid Lanes (masonry) for fluid reflow — NEVER duplicate DOM for responsive variants. Source: [Fireart — Tactile Brutalism & MX](https://fireart.studio/blog/the-best-web-design-trends/).
*   **OLED Dark-First:** True black (`#000000`) draws zero power on OLED screens — up to 47% battery savings. Dark-first UIs are not just aesthetic; they are a digital sustainability mandate. Use `#000000` as the absolute base for telemetry-only interfaces. `[trend]` The 47% figure is from an agency blog, not a measurement — the defensible part is the OLED physics (black pixels are off). Source: [Fireart — Tactile Brutalism & MX](https://fireart.studio/blog/the-best-web-design-trends/).
* **CryptoDuels caveat:** `#000000` is a substrate decision for admin/telemetry surfaces only; player-facing screens stay on the `@theme` tokens defined in `apps/web` and never hardcode hex (AGENTS.md).

## 6. UI Components and Symbology
Standard web UI conventions are replaced with utilitarian, industrial graphic elements.

*   **Syntax Decoration:** Utilization of ASCII characters to frame data points.
    *   *Framing:* `[ DELIVERY SYSTEMS ]`, `< RE-IND >`
    *   *Directional:* `>>>`, `///`, `\\\\`
*   **Industrial Markers:** Prominent integration of registration (`®`), copyright (`©`), and trademark (`™`) symbols functioning as structural geometric elements rather than legal text.
*   **Technical Assets:** Integration of crosshairs (`+`) at grid intersections, repeating vertical lines (barcodes), thick horizontal warning stripes, and randomized string data (e.g., `REV 2.6`, `UNIT / D-01`) to simulate active mechanical processes.
*   **Clean Brutalism variant:** Buttons use background inversion on hover (e.g., `bg-zinc-900` → `bg-white border border-zinc-300`), NEVER shadow or scale transforms. Cards use 1px solid border + background color shift on hover. Transitions must be short, property-scoped and **never `transition: all`** — a leaky `all` transition drags layout properties into the hover and breaks the mechanical rigidity this language depends on (WIG, v2026-10-05 commit / PR #29). Source: [WebToolsHub — Clean Brutalism 2026](https://www.webtoolshub.online/blog/clean-brutalism-minimalist-saas-ui-design-2026), [vercel-labs/web-interface-guidelines](https://github.com/vercel-labs/web-interface-guidelines).

## 7. Textural and Post-Processing Effects
To prevent the design from appearing purely digital, simulated analog degradation is engineered into the frontend via CSS and SVG filters.

*   **CSS Noise & Film Grain (2026 standard):** Applying subtle SVG noise overlay or CSS `backdrop-filter` grain to solid backgrounds provides tactile quality resembling printed paper or cinematic film. **Zero WebGL.** This is the 2026 best practice: mathematically generated textures in pure CSS/SVG preserve Core Web Vitals while achieving the same physical depth feel. Source: [Fireart — Tactile Brutalism & MX](https://fireart.studio/blog/the-best-web-design-trends/).
*   **Halftone and 1-Bit Dithering:** Transforming continuous-tone images or large serif typography into dot-matrix patterns. Achieved via pre-processing or CSS `mix-blend-mode: multiply` overlays combined with SVG radial dot patterns.
*   **CRT Scanlines:** For terminal interfaces, applying a `repeating-linear-gradient` to the background to simulate horizontal electron beam sweeps (e.g., `repeating-linear-gradient(0deg, transparent, transparent 2px, rgba(0,0,0,0.1) 2px, rgba(0,0,0,0.1) 4px)`).
*   **Mechanical Noise:** A global, low-opacity SVG static/noise filter applied to the DOM root to introduce a unified physical grain across both dark and light modes.

## 8. Web Engineering Directives
1.  **Grid Determinism:** Utilize `display: grid; gap: 1px;` with contrasting parent/child background colors to generate mathematically perfect, razor-thin dividing lines without complex border declarations.
2.  **Semantic Rigidity:** Construct the DOM using precise semantic tags (`<data>`, `<samp>`, `<kbd>`, `<output>`, `<dl>`) to accurately reflect the technical nature of the telemetry.
3.  **Typography Clamping:** Implement CSS `clamp()` functions exclusively for macro-typography to ensure massive text scales aggressively while maintaining structural integrity across viewports.
4.  **Variable Font Axes:** When using variable fonts (Berkeley Mono TX-02, Geist Mono, Maple Mono v7, Aktiv Grotesk, GT Flexa), drive weight/width via `font-variation-settings: "wght" 700, "wdth" 90` rather than legacy `font-weight`. Lets you animate axes for kinetic typography (e.g., scroll-linked weight changes). **Kinetic typography CLS/INP constraint (2026):** animating variable font axes without pre-reserving spatial dimensions tanks CLS scores — Google defines "good" CLS at <0.1, and only ~53% of sites pass all three Core Web Vitals in 2026. If using scroll-driven `font-variation-settings` animation: (a) fix the element's `width`/`height` or use `contain: layout` to isolate reflow, (b) animate only `transform`/`opacity` in composited layers, (c) always implement `@media (prefers-reduced-motion: reduce)` fallback — non-negotiable for accessibility compliance. If you need scroll-synced font weight animation, use **GSAP ScrollTrigger** (GSAP core and every bonus plugin — SplitText included — became 100% free for commercial use with **GSAP 3.13.0, 2025-04-30**, "thanks to Webflow" **sponsoring** GreenSock — Webflow did NOT acquire GSAP. Sources: [GSAP 3.13.0 release](https://github.com/greensock/GSAP/releases/tag/3.13.0), [Webflow — GSAP becomes free](https://webflow.com/blog/gsap-becomes-free)). CryptoDuels pins `gsap@^3.15.1` (`apps/web/package.json`; resuelve a 3.15.1, que es el `latest` del registry): for reverse/scrub playback on scroll-driven kinetic type, use `easeReverse` (adaptive directional easing, GSAP 3.15.0) — `yoyoEase` is deprecated in its favor. **GSAP 4.0.0-beta.4 NO se adopta** (prerelease; `latest` sigue en 3.15.1). Sources: [GSAP 3.15.0 release](https://github.com/greensock/GSAP/releases/tag/3.15.0), [GSAP 3.15 blog](https://gsap.com/blog/3-15), [`registry.npmjs.org/gsap`](https://registry.npmjs.org/gsap). GSAP is safer for INP than manual scroll listeners: it batches DOM mutations off the main thread via Ticker. **CryptoDuels boundary:** GSAP runs ONLY on the landing page; brutalist admin/telemetry surfaces (this skill's scope) stay static, and in-game motion uses `motion` (`^14.8.0` en el repo; latest 14.14.0 — ver [`motion CHANGELOG`](https://github.com/motiondivision/motion/blob/main/CHANGELOG.md) y [`registry.npmjs.org/motion`](https://registry.npmjs.org/motion)) — see `AGENTS.md` and the `gsap-scrolltrigger` / `framer-motion-game-animations` skills.
5.  **Tabular Numerals:** For all numeric data — balances, prize pools, leaderboards, timestamps — set `font-variant-numeric: tabular-nums` so digits align in vertical columns. Non-negotiable for financial/telemetry interfaces.
6.  **Disable mono ligatures in data tables:** `font-variant-ligatures: none` on `<table>`, `<dl>`, and any telemetry container. `==`, `=>`, `!=` should NOT be drawn as composite glyphs in data rows.
7.  **@container-size (v4.3+):** CSS Container Size units `size()` enable true cross-axis sizing — useful for brutalist cards that scale proportionally on both width and height. Use with `@container (size >= 400px)` to pivot layouts by container area, not width alone. Source: [Tailwind v4.3.3](https://github.com/tailwindlabs/tailwindcss/releases/tag/v4.3.3).
8.  **stacked @variant (v4.3+):** Stack multiple pseudo-selectors (e.g. `[&_a]:`, `[&[data-state=in-Duel]]`:) for brutalist component state variants. Reduces need for CSS classes like `.telemetry--active`. Source: [Tailwind v4.3.3](https://github.com/tailwindlabs/tailwindcss/releases/tag/v4.3.3).
9.  **@apply → CSS mixins (v4.3.1+):** `@apply` now compiles to CSS layer-compatible mixins instead of duplicated rules — cleaner generated CSS for brutalist token-heavy projects that use many `@apply` in `globals.css`. Source: [Tailwind v4.3.1](https://github.com/tailwindlabs/tailwindcss/releases/tag/v4.3.1).
10.  **scrollbar-*, zoom-*, tab-* utilities (v4.3+):** Native utility classes for scrollbar styling (directional, track, thumb, corner), zoom cursors, and tab-focus management. Useful for telemetry interfaces with custom scroll containers. Source: [Tailwind v4.3.3](https://github.com/tailwindlabs/tailwindcss/releases/tag/v4.3.3).
11.  **Achromatic oklch (v4.3+):** oklch achromatic values no longer shift hue in `color-mix()` operations. Relevant when building grayscale palettes via CSS math — neutral grays stay neutral. Source: [Tailwind v4.3.3](https://github.com/tailwindlabs/tailwindcss/releases/tag/v4.3.3).
12.  **Machine Experience (MX) — AI Agent Readability (2026):** As users increasingly bypass traditional search for AI agents (ChatGPT, Claude, Perplexity), raw semantic code becomes critical. AI models parse HTML structure — perfect heading hierarchy (H1→H6), accurate ARIA labeling, and semantic tags are architectural mandates. LLMs cannot interpret visual design, but they can parse `<header>`, `<nav>`, `<main>`, `<section>`, `<h1>` vs `<h2>`. For brutalist UI: the aesthetic lives in CSS; the semantic structure must remain pristine and machine-readable. Source: [Fireart — Tactile Brutalism & MX](https://fireart.studio/blog/the-best-web-design-trends/).
13.  **Block/Inline sizing (v4.2.0+):** `block-*`, `min-block-*`, `max-block-*` map to `block-size`, `min-block-size`, `max-block-size`; `inline-*`, `min-inline-*`, `max-inline-*` map to `inline-size` axes. Useful for brutalist cards that must maintain aspect ratio regardless of reading direction. Source: [Tailwind v4.2.0](https://github.com/tailwindlabs/tailwindcss/releases/tag/v4.2.0).
14.  **@tailwindcss/webpack (v4.2.0+):** New package to run Tailwind as a webpack plugin. Only relevant if using webpack instead of Vite. Source: [Tailwind v4.2.0](https://github.com/tailwindlabs/tailwindcss/releases/tag/v4.2.0).
15.  **CSS nesting sin Lightning CSS (v4.3+):** Tailwind v4.3+ compila CSS nesting (`:where()`, `&:hover`, `@media` anidados) sin depender de Lightning CSS — ya no es requerido instalar `@tailwindcss/legacy` ni Lightning CSS como peer dep. Útil para componentes brutalistas anidados con pseudo-clases y media queries sin configuración extra. Source: [Tailwind v4.3.3](https://github.com/tailwindlabs/tailwindcss/releases/tag/v4.3.3).
16.  **Logical props deprecated (v4.3+):** Las clases `start-*` / `end-*` (e.g. `start-0`, `end-4`) están deprecadas. Migrar a `inset-s-*` (inline-start) / `inset-e-*` (inline-end) / `inset-block-start` / `inset-block-end`. Esto afecta layouts que usan `start-/end-` para posicionamiento o padding/margin en brutalismo — reemplazar `start-0` → `inset-s-0`, `end-4` → `inset-e-4`, etc. El mapeo es directo para `margin-start/end` y `padding-start/end`. Source: [Tailwind v4.3.3](https://github.com/tailwindlabs/tailwindcss/releases/tag/v4.3.3).

## 9. Reference Implementations (2026)
Study these sites — they execute the discipline correctly. **Not all are pure brutalism**; some are tactile-brutalism hybrids worth studying for typography/grid mechanics:

*   **Pure Swiss Industrial Print:** Bloomberg Businessweek (digital), CIA.gov, Manufactum, Pentagram case studies.
*   **Tactile brutalism (disciplined, not chaotic):** Balenciaga, Liveblocks docs, Klim Type Foundry site, Linear changelog (despite Linear's overall Aurora UI direction, the changelog page nails the dense-monospace pattern), Vercel's `/docs` typography hierarchy.
*   **Clean Brutalism (SaaS/B2B):** Vercel docs, Gumroad, Linear changelog, dev-tools with monochromatic scales. Source: [WebToolsHub — Clean Brutalism 2026](https://www.webtoolshub.online/blog/clean-brutalism-minimalist-saas-ui-design-2026).
*   **Tactical telemetry / terminal:** Ghostty terminal docs, Bloomberg Terminal (the actual product), Are.na, Datasette interfaces, **Fortress dashboard template** (Next.js 16 + React 19 + shadcn/ui + Tailwind v4 — Bloomberg Terminal vocabulary: dense data tables, monospace numerics, amber accents, near-black dark-first palette; purpose-built for financial/DevOps use cases), **Signal** (DevOps-first, JetBrains Mono, neon-green semantics for health states).
*   **Anti-design / Brutalism 2.0:** designmd.app (brutalist DESIGN.md patterns), Cargo-powered editorial portfolios. Source: [designmd — Brutalism 2.0 Anti-Design](https://designmd.app/blog/brutalism-anti-design-2026).
*   **Avoid as references:** Anything tagged "neo-brutalism" with chunky drop shadows + bright pastel blocks (Gumroad-style pre-2025). That is a distinct visual language — playful, decorative, NOT industrial. Do not confuse the two.

## 10. CryptoDuels Application Notes
This style is **NOT for the player-facing landing or game UI** (which target a broader audience and lean on `soft-skill` warmth + `taste-skill` polish). It IS the right fit for:

*   **Operator/admin dashboards:** duel resolution metrics, VRF callback latency tables, operator-wallet nonce queue status, fee processor accounting reports, on-chain event replay diagnostics.
*   **Accounting / treasury views:** USDC balance reconciliation, escrow vs vault invariant monitors, cross-chain bridge reports.
*   **Leaderboards (data-dense view):** if a power-user "Bloomberg-style" leaderboard is added later, this is the language for it. Player-facing leaderboard stays warm.
*   **Internal tools:** Slither/Aderyn report viewers, Sourcify verification status, Saigon vs mainnet diff reports.
*   **Clean Brutalism variant for SaaS-facing tools:** if building a developer-facing API docs page or public-facing tool (leaderboard, stats), use Clean Brutalism mode — Zinc palettes, structural typography, 1px border elevation.

**Mandatory pairings when applying to CryptoDuels admin:**
*   Numeric BigInt USDC balances → tabular nums + monospace + `formatUnits` (see `money-decimal-handling`).
*   Live data tables → `tanstack-table` + virtualization (see `tanstack-table`).
*   Color tokens → still go through `globals.css` + `@theme inline` even if the palette is `#0A0A0A` / `#EAEAEA` — no hex literals in components (project convention, see AGENTS.md). Add `--color-telemetry-bg`, `--color-telemetry-fg`, `--color-hazard-red` tokens (or Zinc equivalents for Clean Brutalism).
*   Icons: `@phosphor-icons/react` Light weight (project convention) — import the `*Icon`-suffixed exports (e.g., `SquaresFourIcon`); the unsuffixed aliases are deprecated since v2.1.8. Repo pin `^2.1.0` resuelve a 2.1.10 (latest). Sources: [@phosphor-icons/react v2.1.8](https://github.com/phosphor-icons/react/releases/tag/v2.1.8), [tags](https://github.com/phosphor-icons/react/tags), [`registry.npmjs.org`](https://registry.npmjs.org/@phosphor-icons/react). Snap icon sizes to the grid baseline (16/24px) so glyphs don't break the mechanical rigidity; in telemetry rows prefer icons over ASCII arrows only where semantics demand.
*   Accessibility: red (`#E61919`) as the only accent fails WCAG AA contrast on `#F4F4F0` for body text — restrict to ≥18pt or bold ≥14pt, OR use it only for borders/strikes, never for sustained reading copy. Red on `#0A0A0A` passes AA at 14pt bold (contrast ~9.6:1), so it's safe in telemetry dark mode.
*   Machine Experience (MX): ensure all pages have complete H1→H6 hierarchy regardless of brutalist visual treatment. LLMs parse semantic structure to cite brand content.

### Tailwind v4 Token Pattern for Brutalist Palettes (CryptoDuels)

Tailwind v4 uses `@theme` (not `tailwind.config.js`) for design tokens. Use `@theme inline` in `globals.css` for tokens that need to generate utility classes; use `:root` only for CSS vars that should NOT produce utility classes (e.g., internal computed values).

```css
/* globals.css — brutalist/telemetry token layer */
@theme inline {
  /* Telemetry substrate */
  --color-telemetry-bg:    #0A0A0A;
  --color-telemetry-fg:    #EAEAEA;
  --color-telemetry-muted: #666666;

  /* Swiss substrate */
  --color-swiss-bg:        #F4F4F0;
  --color-swiss-fg:        #111111;

  /* Clean Brutalism (SaaS) */
  --color-saas-bg:         #FAFAFA;
  --color-saas-surface:    #FFFFFF;
  --color-saas-fg:         #18181B;
  --color-saas-border:     #D4D4D8;

  /* Shared accent — ONE accent only */
  --color-hazard-red:      #E61919;

  /* Optional: terminal green — restricted to single semantic element */
  --color-terminal-ok:     #4AF626;

  /* Typography */
  --font-telemetry: "JetBrains Mono", "Geist Mono", ui-monospace, monospace;
  --font-macro:     "Inter", "Geist Sans", system-ui, sans-serif;

  /* Borders — no radius */
  --radius: 0px; /* override shadcn default — critical */
}
```

Runtime theme switching: override `@theme` variables at a selector level (e.g., `.theme-swiss`) and every Tailwind utility using those tokens updates automatically — no rebuild needed. This is the correct Tailwind v4 approach for admin tools that might support both Swiss and Telemetry modes.

### CSS Noise Texture (TL;DR for 2026)
Pure CSS alternative to WebGL for tactile depth:
```css
/* SVG noise filter applied via CSS — zero JS */
.bg-noise::before {
  content: "";
  position: fixed;
  inset: 0;
  z-index: -1;
  opacity: 0.035;
  pointer-events: none;
  background-image: url("data:image/svg+xml,..."); /* SVG noise filter */
}
```
Zero JavaScript, zero WebGL. Core Web Vitals preserved. Source: [Fireart — Tactile Brutalism & MX](https://fireart.studio/blog/the-best-web-design-trends/).