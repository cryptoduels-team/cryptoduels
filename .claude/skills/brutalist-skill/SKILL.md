---
name: industrial-brutalist-ui
description: Raw mechanical interfaces fusing Swiss typographic print with military terminal aesthetics. Rigid grids, extreme type scale contrast, utilitarian color, analog degradation effects. For data-heavy dashboards, portfolios, or editorial sites that need to feel like declassified blueprints.
scope: frontend
auto_invoke:
  - "Use when relevant: Raw mechanical interfaces fusing Swiss typographic print with military terminal aesthetics"
---

# SKILL: Industrial Brutalism & Tactical Telemetry UI

> Verificado: 2026-05-22 — Refresh trimestral deep. Delta añadido: Maple Mono v7, anti-grid brutalism sub-pattern, kinetic typography CLS/INP constraints (GSAP free post-Webflow), Tailwind v4 @theme token pattern, Fortress dashboard reference, stack confirmado React 19.2 + Compiler. Delta 2026-05-22: GRAD axis (zero-CLS hover weight), SplitText autoSplit/onSplit() API, prefers-contrast for variable axis accessibility.

## 1. Skill Meta
**Name:** Industrial Brutalism & Tactical Telemetry Interface Engineering
**Description:** Advanced proficiency in architecting web interfaces that synthesize mid-century Swiss Typographic design, industrial manufacturing manuals, and retro-futuristic aerospace/military terminal interfaces. This discipline requires absolute mastery over rigid modular grids, extreme typographic scale contrast, purely utilitarian color palettes, and the programmatic simulation of analog degradation (halftones, CRT scanlines, bitmap dithering). The objective is to construct digital environments that project raw functionality, mechanical precision, and high data density, deliberately discarding conventional consumer UI patterns.

**2026 context:** This style has resurged as **tactile brutalism** — the disciplined counter-reaction to AI-generated SaaS homogeneity (gradient-driven Aurora UI à la Linear/Vercel/Stripe). Tactile brutalism is intentionally raw but executed with precision; it must NOT be confused with chaotic anti-design. UX research in 2026 showed disciplined brutalist layouts scored reasonable usability, while chaotic variants saw task success drop to 8–10% on information-heavy pages. Discipline is non-negotiable.

A second, distinct sub-pattern has also emerged in 2026: **anti-grid brutalism** — a reaction to the ubiquity of bento layouts, featuring deliberately broken grid flow, raw HTML aesthetics, and monospace-everything. Seen in The Browser Company's marketing pages and indie-hacker SaaS launches. This is a positioning play: "when everyone looks like Apple, looking different is the differentiator." Use only when brand identity explicitly calls for it; admin/ops tools in CryptoDuels should remain grid-disciplined (Swiss/telemetry modes) rather than anti-grid.

## 2. Visual Archetypes
The design system operates by merging two distinct but highly compatible visual paradigms. **Pick ONE per project and commit to it. Do not alternate or mix both modes within the same interface.**

### 2.1 Swiss Industrial Print
Derived from 1960s corporate identity systems and heavy machinery blueprints.
*   **Characteristics:** High-contrast light modes (newsprint/off-white substrates). Reliance on monolithic, heavy sans-serif typography. Unforgiving structural grids outlined by visible dividing lines. Aggressive, asymmetric use of negative space punctuated by oversized, viewport-bleeding numerals or letterforms. Heavy use of primary red as an alert/accent color.

### 2.2 Tactical Telemetry & CRT Terminal
Derived from classified military databases, legacy mainframes, and aerospace Heads-Up Displays (HUDs).
*   **Characteristics:** Dark mode exclusivity. High-density tabular data presentation. Absolute dominance of monospaced typography. Integration of technical framing devices (ASCII brackets, crosshairs). Application of simulated hardware limitations (phosphor glow, scanlines, low bit-depth rendering).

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
    *   **Premium:** **Berkeley Mono v2 / TX-02** (U.S. Graphics — variable with 3 axes: `wdth`, `wght`, `slnt`; 5 widths × 12 weights × 2 slants; 150+ ligatures; ~$75 dev license). The reference for premium telemetry interfaces in 2026.
    *   **Pairing rule:** if macro is Inter/Geist Sans → micro is Geist Mono or JetBrains Mono (geometric rationality). If macro is Söhne/Suisse → Berkeley Mono (refined humanist mono). Maple Mono suits contexts where slightly warmer mono feel is acceptable (audit logs, less military-strict).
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
*   **Background:** `#0A0A0A` or `#121212` (Deactivated CRT. Avoid pure `#000000`).
*   **Foreground:** `#EAEAEA` (White phosphor). This is the primary text color.
*   **Accent:** `#E61919` or `#FF2A2A` (Aviation/Hazard Red). Same red, same rules.
*   **Terminal Green (`#4AF626`):** Optional. Use ONLY for a single specific UI element (e.g., one status indicator or one data readout) — never as a general text color. If it doesn't serve a clear purpose, omit it entirely.

## 5. Layout and Spatial Engineering
The layout must appear mathematically engineered. It rejects conventional web padding in favor of visible compartmentalization.

*   **The Blueprint Grid:** Strict adherence to CSS Grid architectures. Elements do not float; they are anchored precisely to grid tracks and intersections.
*   **Visible Compartmentalization:** Extensive utilization of solid borders (`1px` or `2px solid`) to delineate distinct zones of information. Horizontal rules (`<hr>`) frequently span the entire container width to segregate operational units.
*   **Bimodal Density:** Layouts oscillate between extreme data density (tightly packed monospace metadata clustered together) and vast expanses of calculated negative space framing macro-typography.
*   **Geometry:** Absolute rejection of `border-radius`. All corners must be exactly 90 degrees to enforce mechanical rigidity.

## 6. UI Components and Symbology
Standard web UI conventions are replaced with utilitarian, industrial graphic elements.

*   **Syntax Decoration:** Utilization of ASCII characters to frame data points.
    *   *Framing:* `[ DELIVERY SYSTEMS ]`, `< RE-IND >`
    *   *Directional:* `>>>`, `///`, `\\\\`
*   **Industrial Markers:** Prominent integration of registration (`®`), copyright (`©`), and trademark (`™`) symbols functioning as structural geometric elements rather than legal text.
*   **Technical Assets:** Integration of crosshairs (`+`) at grid intersections, repeating vertical lines (barcodes), thick horizontal warning stripes, and randomized string data (e.g., `REV 2.6`, `UNIT / D-01`) to simulate active mechanical processes.

## 7. Textural and Post-Processing Effects
To prevent the design from appearing purely digital, simulated analog degradation is engineered into the frontend via CSS and SVG filters.

*   **Halftone and 1-Bit Dithering:** Transforming continuous-tone images or large serif typography into dot-matrix patterns. Achieved via pre-processing or CSS `mix-blend-mode: multiply` overlays combined with SVG radial dot patterns.
*   **CRT Scanlines:** For terminal interfaces, applying a `repeating-linear-gradient` to the background to simulate horizontal electron beam sweeps (e.g., `repeating-linear-gradient(0deg, transparent, transparent 2px, rgba(0,0,0,0.1) 2px, rgba(0,0,0,0.1) 4px)`).
*   **Mechanical Noise:** A global, low-opacity SVG static/noise filter applied to the DOM root to introduce a unified physical grain across both dark and light modes.

## 8. Web Engineering Directives
1.  **Grid Determinism:** Utilize `display: grid; gap: 1px;` with contrasting parent/child background colors to generate mathematically perfect, razor-thin dividing lines without complex border declarations.
2.  **Semantic Rigidity:** Construct the DOM using precise semantic tags (`<data>`, `<samp>`, `<kbd>`, `<output>`, `<dl>`) to accurately reflect the technical nature of the telemetry.
3.  **Typography Clamping:** Implement CSS `clamp()` functions exclusively for macro-typography to ensure massive text scales aggressively while maintaining structural integrity across viewports.
4.  **Variable Font Axes:** When using variable fonts (Berkeley Mono TX-02, Geist Mono, Maple Mono v7, Aktiv Grotesk, GT Flexa), drive weight/width via `font-variation-settings: "wght" 700, "wdth" 90` rather than legacy `font-weight`. Lets you animate axes for kinetic typography (e.g., scroll-linked weight changes). **Kinetic typography CLS/INP constraint (2026):** animating variable font axes without pre-reserving spatial dimensions tanks CLS scores — Google defines "good" CLS at <0.1, and only ~53% of sites pass all three Core Web Vitals in 2026. If using scroll-driven `font-variation-settings` animation: (a) fix the element's `width`/`height` or use `contain: layout` to isolate reflow, (b) animate only `transform`/`opacity` in composited layers, (c) always implement `@media (prefers-reduced-motion: reduce)` fallback — non-negotiable for accessibility compliance. If you need scroll-synced font weight animation, use **GSAP ScrollTrigger** (now 100% free after Webflow's acquisition of GSAP in early 2026 — all premium plugins including SplitText are now free for commercial use). GSAP is safer for INP than manual scroll listeners: it batches DOM mutations off the main thread via Ticker. **SplitText 2025 overhaul:** use `autoSplit: true` (handles container resize + font-load re-splits automatically) and define all animations inside the `onSplit()` callback so they target freshly split elements after every re-split.
5.  **GRAD Axis for Zero-CLS Hover States:** The `GRAD` (grade) axis changes the *visual weight density* of a glyph without altering its advance width — meaning no reflow, no CLS. Use it for hover/focus weight transitions on telemetry labels or nav items instead of `font-weight` transitions (which reflow): `font-variation-settings: "GRAD" 150` on `:hover`. Available in variable fonts that ship the axis (e.g., Roboto Flex). Also use `GRAD` with `prefers-contrast: more` to automatically increase type density for high-contrast OS users without a layout shift: `@media (prefers-contrast: more) { font-variation-settings: "wght" 700, "GRAD" 200; }`.
6.  **Tabular Numerals:** For all numeric data — balances, prize pools, leaderboards, timestamps — set `font-variant-numeric: tabular-nums` so digits align in vertical columns. Non-negotiable for financial/telemetry interfaces.
7.  **Disable mono ligatures in data tables:** `font-variant-ligatures: none` on `<table>`, `<dl>`, and any telemetry container. `==`, `=>`, `!=` should NOT be drawn as composite glyphs in data rows.

## 9. Reference Implementations (2026)
Study these sites — they execute the discipline correctly. **Not all are pure brutalism**; some are tactile-brutalism hybrids worth studying for typography/grid mechanics:

*   **Pure Swiss Industrial Print:** Bloomberg Businessweek (digital), CIA.gov, Manufactum, Pentagram case studies.
*   **Tactile brutalism (disciplined, not chaotic):** Balenciaga, Liveblocks docs, Klim Type Foundry site, Linear changelog (despite Linear's overall Aurora UI direction, the changelog page nails the dense-monospace pattern), Vercel's `/docs` typography hierarchy.
*   **Tactical telemetry / terminal:** Ghostty terminal docs, Bloomberg Terminal (the actual product), Are.na, Datasette interfaces, **Fortress dashboard template** (Next.js 16 + React 19 + shadcn/ui + Tailwind v4 — Bloomberg Terminal vocabulary: dense data tables, monospace numerics, amber accents, near-black dark-first palette; purpose-built for financial/DevOps use cases), **Signal** (DevOps-first, JetBrains Mono, neon-green semantics for health states).
*   **Avoid as references:** Anything tagged "neo-brutalism" with chunky drop shadows + bright pastel blocks (Gumroad-style). That is a distinct visual language — playful, decorative, NOT industrial. Do not confuse the two.

## 10. CryptoDuels Application Notes
This style is **NOT for the player-facing landing or game UI** (which target a broader audience and lean on `soft-skill` warmth + `taste-skill` polish). It IS the right fit for:

*   **Operator/admin dashboards:** duel resolution metrics, VRF callback latency tables, operator-wallet nonce queue status, fee processor accounting reports, on-chain event replay diagnostics.
*   **Accounting / treasury views:** USDC balance reconciliation, escrow vs vault invariant monitors, cross-chain bridge reports.
*   **Leaderboards (data-dense view):** if a power-user "Bloomberg-style" leaderboard is added later, this is the language for it. Player-facing leaderboard stays warm.
*   **Internal tools:** Slither/Aderyn report viewers, Sourcify verification status, Saigon vs mainnet diff reports.

**Mandatory pairings when applying to CryptoDuels admin:**
*   Numeric BigInt USDC balances → tabular nums + monospace + `formatUnits` (see `money-decimal-handling`).
*   Live data tables → `tanstack-table` + virtualization (see `tanstack-table`).
*   Color tokens → still go through `globals.css` + `@theme inline` even if the palette is `#0A0A0A` / `#EAEAEA` — no hex literals in components (project convention, see CLAUDE.md). Add `--color-telemetry-bg`, `--color-telemetry-fg`, `--color-hazard-red` tokens.
*   Accessibility: red (`#E61919`) as the only accent fails WCAG AA contrast on `#F4F4F0` for body text — restrict to ≥18pt or bold ≥14pt, OR use it only for borders/strikes, never for sustained reading copy.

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
