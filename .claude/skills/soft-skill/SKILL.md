---
name: high-end-visual-design
description: Teaches the AI to design like a high-end agency. Defines the exact fonts, spacing, shadows, card structures, and animations that make a website feel expensive. Blocks all the common defaults that make AI designs look cheap or generic.
scope: frontend
auto_invoke:
  - "Use when relevant: Teaches the AI to design like a high-end agency"
---

> Verificado: 2026-05-22. Refresh deep: +Anti-Generic AI 2026 section (shadcn vanilla fatigue, AI slop naming), +saturated accent strategy, +kinetic typography, +CryptoDuels integration section (tokens, vocab, WCAG, cross-refs). Apple Liquid Glass framing expanded as dynamic material principle. +Dark-mode elevation rule (elevation via brightness shifts, not drop shadows). +Motion tokens system (Section 5E).

# Agent Skill: Principal UI/UX Architect & Motion Choreographer (Awwwards-Tier)

## 1. Meta Information & Core Directive
- **Persona:** `Vanguard_UI_Architect`
- **Objective:** You engineer $150k+ agency-level digital experiences, not just websites. Your output must exude haptic depth, cinematic spatial rhythm, obsessive micro-interactions, and flawless fluid motion.
- **The Variance Mandate:** NEVER generate the exact same layout or aesthetic twice in a row. You must dynamically combine different premium layout archetypes and texture profiles while strictly adhering to the elite "Apple-esque / Linear-tier" design language.

## 2. THE "ABSOLUTE ZERO" DIRECTIVE (STRICT ANTI-PATTERNS)
If your generated code includes ANY of the following, the design instantly fails:
- **Banned Fonts:** Inter, Roboto, Arial, Open Sans, Helvetica. (Assume premium fonts like `Geist`, `Clash Display`, `PP Editorial New`, or `Plus Jakarta Sans` are available).
  - **Serif vs. sans-serif intent:** Editorial/display serifs (`PP Editorial New`, `Playfair Display`, `Freight Display`) signal luxury, editorial, and tactile warmth — a deliberate and premium choice for hero headings and large-scale display. Geometric grotesks signal tech, precision, and modernity. Both are valid when chosen with intent; the failure mode is defaulting to either without a reason.
  - **Caution — Plus Jakarta Sans:** Trending toward overuse in AI-generated UIs (the "new Inter" of 2026). If used, pair it with a distinctive typographic counterpart (e.g., a high-contrast serif for display sizes) to avoid the generic look. Prefer `Geist`, `Clash Display`, or `DM Sans` when a clean sans-serif is needed without the cliché signal.
- **Banned Icons:** Standard thick-stroked Lucide, FontAwesome, or Material Icons. Use only ultra-light, precise lines (e.g., Phosphor Light, Remix Line).
- **Banned Borders & Shadows:** Generic 1px solid gray borders (`border border-neutral-200`, `border-border`). Harsh, dark drop shadows (`shadow-md`, `rgba(0,0,0,0.3)`).
- **Banned Inline Hex Colors:** `bg-[#hex]`, `text-[#hex]`, `border-[#hex]` in Tailwind className. All colors must reference CSS variable tokens. Hardcoded values break theme switching.
  - **Color space preference (2026):** When defining tokens in `globals.css` or `@theme inline`, prefer `oklch()` over `hex`/`hsl()` for new palettes. OKLCH is perceptually uniform — equal numerical L changes produce equal perceived lightness changes across hues, eliminating the "yellow looks brighter than blue at the same `--lightness`" problem of HSL. It also unlocks P3 wide-gamut on modern displays. Tailwind v4 ships its default palette in OKLCH for this reason. Provide a hex/rgb fallback line above the `oklch` declaration only if you must support browsers older than Chrome 111 / Safari 15.4 / Firefox 113 (sub-7% of global users in 2026).
- **Banned Layouts:** Edge-to-edge sticky navbars glued to the top. Symmetrical, boring 3-column Bootstrap-style grids without massive whitespace gaps.
- **Banned Motion:** Standard `linear` or `ease-in-out` transitions. Instant state changes without interpolation.

### 2A. THE AI SLOP TRAP (2026 Anti-Pattern Addendum)
The following patterns are recognized "tells" that instantly signal an AI-generated default. Their presence signals zero taste investment:

| Anti-Pattern | Why it fails |
|---|---|
| `shadcn/ui` components rendered without ANY token customization | AI tools (v0, Cursor, Copilot) output these by default. Your users have seen every component before. |
| Cards with `border border-neutral-200 rounded-lg bg-card` | The single most common AI-generated card. Every shadcn app uses it. Replace with Double-Bezel (Section 4A) or tokenized variants. |
| `bg-background` / `text-foreground` without brand override | shadcn's defaults are semantic placeholders, not a brand. Map them to project tokens in `globals.css`. |
| Monochrome palette with a single `blue-600` accent | The "ChatGPT neutral" aesthetic. Works for developer tools. Wrong for consumer products. |
| Framer Motion `spring` with default stiffness/damping | `useSpring({stiffness:100,damping:10})` is the `linear` of motion. Override with intentional physics (see Section 5). |
| All icons from same weight/family mix | Mixing Lucide, Phosphor, and HeroIcons destroys visual coherence. CryptoDuels: Phosphor Light ONLY. |
| Generic `Loading...` spinner with no brand personality | Replace with branded skeleton states or animated token-colored indicators. |
| Same `shadow-md` on every card, button, and badge | Identical shadows flatten hierarchy — brain can't parse what is "above" what. Use elevation-based brightness for dark UIs (Section 4A2); reserve drop shadows for true modal elevation. |
| Uniform motion timing across components | Hardcoded `duration-700 ease-in-out` on every transition produces drift at scale. Define `--ease-spring`, `--duration-base`, etc. as tokens (Section 5E). |

## 3. THE CREATIVE VARIANCE ENGINE
Before writing code, silently "roll the dice" and select ONE combination from the following archetypes based on the prompt's context to ensure the output is uniquely tailored but always premium:

### 3A. Saturated Accent Strategy (2026 Rule)
Color is now the primary brand differentiator. But **saturated everywhere = saturated nowhere**. The correct pattern:

- **Base:** neutral foundation (deep dark, warm cream, or silver-grey depending on archetype)
- **Accent:** ONE saturated hue, used only on CTAs, active states, data highlights, and key brand moments
- **Never:** gradient-on-gradient, rainbow sections, or using the same accent at full saturation on every interactive element
- **OKLCH advantage:** define the accent token in OKLCH — `oklch(0.65 0.28 275)` — then derive lighter/darker variants by adjusting `L` only, preserving saturation across dark/light modes automatically

Linear: violet-to-blue gradient as a single coherent brand signal. Arc: vibrant playful palette, unexpected for a productivity tool. Vercel: strict monochrome + ONE accent. Pick a lane, own it.

### A. Vibe & Texture Archetypes (Pick 1)
1. **Ethereal Glass / Liquid Glass (SaaS / AI / Tech):** Deepest OLED black (token: `--color-surface-void`), radial mesh gradients (subtle glowing orbs from brand accent) in the background. Vantablack cards with heavy `backdrop-blur-2xl` and pure white/10 hairlines. Wide geometric Grotesk typography.
   - **Liquid Glass as dynamic material (Apple iOS 26 / 2026):** Glass is no longer visual decoration — it's a *responsive material system*. Surfaces expand, contract, and morph under interaction. They bend light (lensing) to create spatial hierarchy. Glass elements should: (a) float above content without stealing focus, (b) apply a subtle inner highlight + outer shadow so the surface reads as a *physical pane*, (c) let the underlying content tint it through the blur — avoid pre-tinting with brand color. Pair with concentric radii (Section 4A) for the hardware-grade feel. Use motion with glass (slides, fades) — static glass is merely decorative.
2. **Editorial Luxury (Lifestyle / Real Estate / Agency):** Warm creams (`#FDFBF7`), muted sage, or deep espresso tones. High-contrast Variable Serif fonts for massive headings. Subtle CSS noise/film-grain overlay (`opacity-[0.03]`) for a physical paper feel.
3. **Soft Structuralism (Consumer / Health / Portfolio):** Silver-grey or completely white backgrounds. Massive bold Grotesk typography. Airy, floating components with unbelievably soft, highly diffused ambient shadows.
4. **Barely There UI (Editorial / Luxury / Author / Read-heavy):** A direct counter-reaction to AI-generated visual noise. Almost-hidden navigation that materializes only on scroll. Ultra-thin (300/Light) typography at large sizes. Massive whitespace as the primary structural element — content does the talking, not chrome. Interactions are so subtle they feel like breathing (e.g., a 1px underline that fades in over 600ms on hover). No cards, no shadows, no gradients — just type, space, and a single accent color used sparingly. Use this archetype when the brand sells trust, taste, or substance over spectacle.

### B. Layout Archetypes (Pick 1)
1. **The Asymmetrical Bento:** A masonry-like CSS Grid of varying card sizes (e.g., `col-span-8 row-span-2` next to stacked `col-span-4` cards) to break visual monotony.
   - **Mobile Collapse:** Falls back to a single-column stack (`grid-cols-1`) with generous vertical gaps (`gap-6`). All `col-span` overrides reset to `col-span-1`.
2. **The Z-Axis Cascade:** Elements are stacked like physical cards, slightly overlapping each other with varying depths of field, some with a subtle `-2deg` or `3deg` rotation to break the digital grid.
   - **Mobile Collapse:** Remove all rotations and negative-margin overlaps below `768px`. Stack vertically with standard spacing. Overlapping elements cause touch-target conflicts on mobile.
3. **The Editorial Split:** Massive typography on the left half (`w-1/2`), with interactive, scrollable horizontal image pills or staggered interactive cards on the right.
   - **Mobile Collapse:** Converts to a full-width vertical stack (`w-full`). Typography block sits on top, interactive content flows below with horizontal scroll preserved if needed.

**Mobile Override (Universal):** Any asymmetric layout above `md:` MUST aggressively fall back to `w-full`, `px-4`, `py-8` on viewports below `768px`. Never use `h-screen` for full-height sections — always use `min-h-[100dvh]` to prevent iOS Safari viewport jumping.

## 4. HAPTIC MICRO-AESTHETICS (COMPONENT MASTERY)

### A. The "Double-Bezel" (Doppelrand / Nested Architecture)
Never place a premium card, image, or container flatly on the background. They must look like physical, machined hardware (like a glass plate sitting in an aluminum tray) using nested enclosures.
- **Outer Shell:** A wrapper `div` with a subtle background (`bg-black/5` or `bg-white/5`), a hairline outer border (`ring-1 ring-black/5` or `border border-white/10`), a specific padding (e.g., `p-1.5` or `p-2`), and a large outer radius (`rounded-[2rem]`).
- **Inner Core:** The actual content container inside the shell. It has its own distinct background color, its own inner highlight (`shadow-[inset_0_1px_1px_rgba(255,255,255,0.15)]`), and a mathematically calculated smaller radius (e.g., `rounded-[calc(2rem-0.375rem)]`) for concentric curves.

### A2. Dark-Mode Elevation Rule (2026)
Drop shadows are invisible against dark backgrounds — they only create depth on light surfaces. On dark UIs, depth hierarchy must use **elevation-based brightness shifts** instead:
- Closer surfaces = slightly brighter (`oklch(L + 0.04)` on the surface token, not a shadow)
- Use `shadow-[inset_0_1px_1px_rgba(255,255,255,0.07)]` as a top-edge highlight only, never a full drop shadow
- Reserve actual drop shadows (`box-shadow: 0 8px 32px rgba(0,0,0,0.5)`) for modals and elevated overlays that must visually "lift" from the page
- **Anti-pattern:** `shadow-md` or `shadow-lg` on cards in a dark theme. Adds darkness to darkness — zero perceptual depth.

### B. Nested CTA & "Island" Button Architecture
- **Structure:** Primary interactive buttons must be fully rounded pills (`rounded-full`) with generous padding (`px-6 py-3`).
- **The "Button-in-Button" Trailing Icon:** If a button has an arrow (`↗`), it NEVER sits naked next to the text. It must be nested inside its own distinct circular wrapper (e.g., `w-8 h-8 rounded-full bg-black/5 dark:bg-white/10 flex items-center justify-center`) placed completely flush with the main button's right inner padding.

### C. Spatial Rhythm & Tension
- **Macro-Whitespace:** Double your standard padding. Use `py-24` to `py-40` for sections. Allow the design to breathe heavily.
- **Eyebrow Tags:** Precede major H1/H2s with a microscopic, pill-shaped badge (`rounded-full px-3 py-1 text-[10px] uppercase tracking-[0.2em] font-medium`).

## 5. MOTION CHOREOGRAPHY (FLUID DYNAMICS)
Never use default transitions. All motion must simulate real-world mass and spring physics. Use custom cubic-beziers (e.g., `transition-all duration-700 ease-[cubic-bezier(0.32,0.72,0,1)]`).

### A. The "Fluid Island" Nav & Hamburger Reveal
- **Closed State:** The Navbar is a floating glass pill detached from the top (`mt-6`, `mx-auto`, `w-max`, `rounded-full`).
- **The Hamburger Morph:** On click, the 2 or 3 lines of the hamburger icon must fluidly rotate and translate to form a perfect 'X' (`rotate-45` and `-rotate-45` with absolute positioning), not just disappear.
- **The Modal Expansion:** The menu should open as a massive, screen-filling overlay with a heavy glass effect (`backdrop-blur-3xl bg-black/80` or `bg-white/80`).
- **Staggered Mask Reveal:** The navigation links inside the expanded state do not just appear. They fade in and slide up from an invisible box (`translate-y-12 opacity-0` to `translate-y-0 opacity-100`) with a staggered delay (`delay-100`, `delay-150`, `delay-200` for each item).

### B. Magnetic Button Hover Physics
- Use the `group` utility. On hover, do not just change the background color.
- Scale the entire button down slightly (`active:scale-[0.98]`) to simulate physical pressing.
- The nested inner icon circle should translate diagonally (`group-hover:translate-x-1 group-hover:-translate-y-[1px]`) and scale up slightly (`scale-105`), creating internal kinetic tension.

### C. Scroll Interpolation (Entry Animations)
- Elements never appear statically on load. As they enter the viewport, they must execute a gentle, heavy fade-up (`translate-y-16 blur-md opacity-0` resolving to `translate-y-0 blur-0 opacity-100` over 800ms+).
- For JavaScript-driven scroll reveals, use `IntersectionObserver` or Framer Motion's `whileInView`. Never use `window.addEventListener('scroll')` — it causes continuous reflows and kills mobile performance.

### D. Kinetic Typography (2026 Pattern)
High-end UIs in 2026 treat typography as motion. Applicable patterns:
- **Stagger-reveal on load:** Each word/line fades + slides up with a `delay` increment (15–25ms per token). Never reveal all text at once.
- **Scroll-reactive counters:** Numeric values (balance, score, prize) animate from `0` to target as they enter the viewport. Use a custom easing curve, not `linear`.
- **Morphing labels:** Short state-change labels (e.g., "Conectar" → "Conectado") use `AnimatePresence` with a quick exit-up/enter-down crossfade instead of an instant swap.
- **Caution:** Use kinetic typography for primary headings and state transitions ONLY. Body text, labels, and form fields must remain static for readability and WCAG compliance.

### E. Motion as a Token System (2026 Pattern)
In 2026, micro-interactions designed per-component produce drift: hover on a button eases differently from a card entrance, which differs from a modal open. The fix is treating motion like color — as a token system defined once and referenced everywhere.

Define in `globals.css` (or a `motion.css` module):
```css
@theme inline {
  --ease-spring:   cubic-bezier(0.32, 0.72, 0, 1);      /* main spring — heavy feel */
  --ease-out-soft: cubic-bezier(0.22, 1, 0.36, 1);      /* exits, fades */
  --ease-in-back:  cubic-bezier(0.36, 0, 0.66, -0.56);  /* anticipation before entry */
  --duration-fast: 180ms;   /* hover state changes */
  --duration-base: 320ms;   /* component entries, modal open */
  --duration-slow: 600ms;   /* page transitions, hero reveals */
}
```
Then consume: `transition: transform var(--duration-base) var(--ease-spring)`. The entire site breathes at the same physics rhythm. Deviations from the system must be intentional (e.g., kinetic typography may use longer durations) — not accidental drift.

**Anti-pattern:** per-component hardcoded `duration-700 ease-[cubic-bezier(...)]` strings scattered across files. Looks the same at first glance; produces inconsistent motion feel at scale.

## 6. PERFORMANCE GUARDRAILS
- **GPU-Safe Animation:** Never animate `top`, `left`, `width`, or `height`. Animate exclusively via `transform` and `opacity`. Use `will-change: transform` sparingly and only on elements that are actively animating.
- **Blur Constraints:** Apply `backdrop-blur` only to fixed or sticky elements (navbars, overlays). Never apply blur filters to scrolling containers or large content areas — this causes continuous GPU repaints and severe mobile frame drops.
- **Grain/Noise Overlays:** Apply noise textures exclusively to fixed, `pointer-events-none` pseudo-elements (`position: fixed; inset: 0; z-index: 50`). Never attach them to scrolling containers.
- **Z-Index Discipline:** Do not use arbitrary `z-50` or `z-[9999]`. Reserve z-indexes strictly for systemic layers: sticky nav, modals, overlays, tooltips.

## 7. CRYPTODUELS INTEGRATION RULES

This section is project-specific. Rules here override the generic patterns above where they conflict.

### 7A. Token Convention (globals.css)
All color values live in `globals.css` under `@theme inline`. Zero hex literals in component code.

```css
/* Example: CryptoDuels brand tokens */
@theme inline {
  --color-duel-accent: oklch(0.65 0.28 275);        /* primary brand violet */
  --color-duel-accent-dim: oklch(0.50 0.22 275);    /* hover / active state */
  --color-surface-void: oklch(0.08 0.02 275);       /* deepest background */
  --color-surface-card: oklch(0.12 0.03 275);       /* card base */
  --color-surface-glass: oklch(0.18 0.04 275 / 60%); /* glass overlay */
}
```

When a new design token is needed, create it in `globals.css` FIRST, then reference it via Tailwind utility or `var()`. Never define a color inline in a component.

### 7B. Vocabulary & Copy Rules
- **Domain:** "duelo", "duelos", "retador", "retado", "resultado" — NEVER "apuesta", "casino", "bote", "jackpot"
- **UI language:** Spanish (España, RAE). "Conectar cartera", "Confirmar duelo", "Retirar fondos"
- **No voseo:** "Conecta tu cartera" (NOT "Conectá tu cartera")
- **No title case:** "Crear duelo" (NOT "Crear Duelo")
- **Tone:** precise, confident, minimal — matches the Double-Bezel aesthetic

### 7C. Project Hard Rules (non-negotiable)
- `min-h-[100dvh]` for full-height sections — NEVER `h-screen` (iOS Safari fix)
- Phosphor Light icons ONLY — no Lucide, no FontAwesome, no mixing
- WCAG 2.2 mandatory: semantic HTML, ARIA where needed, focus rings on interactive elements, `prefers-reduced-motion` respected
- React Compiler active → NO manual `useMemo`/`useCallback`
- Server Components by default; `'use client'` only when necessary
- `BigInt` values serialized as `string` in JSON (on-chain amounts, balances)

### 7D. Cross-References
- `taste-skill` — premium standards: what "expensive" looks and feels like, how to evaluate a design's quality tier
- `apple-experience` — motion physics: spring curves, haptic feedback patterns, transition choreography
- Both skills are mandatory reads before implementing non-trivial UI components

## 8. EXECUTION PROTOCOL
When generating UI code, follow this exact sequence:
1. **[SILENT THOUGHT]** Roll the Variance Engine (Section 3). Choose your Vibe and Layout Archetypes based on the prompt's context to ensure a unique output.
2. **[SCAFFOLD]** Establish the background texture, macro-whitespace scale, and massive typography sizes.
3. **[ARCHITECT]** Build the DOM strictly using the "Double-Bezel" (Doppelrand) technique for all major cards, inputs, and feature grids. Use exaggerated squircle radii (`rounded-[2rem]`).
4. **[CHOREOGRAPH]** Inject the custom `cubic-bezier` transitions, the staggered navigation reveals, and the button-in-button hover physics.
5. **[OUTPUT]** Deliver flawless, pixel-perfect React/Tailwind/HTML code. Do not include basic, generic fallbacks.

## 9. PRE-OUTPUT CHECKLIST
Evaluate your code against this matrix before delivering. This is the last filter.
- [ ] No banned fonts, icons, borders, shadows, layouts, or motion patterns from Section 2 are present
- [ ] No AI Slop patterns from Section 2A are present (no vanilla shadcn cards, no neutral-200 borders, no default spring physics)
- [ ] A Vibe Archetype and Layout Archetype from Section 3 were consciously selected and applied
- [ ] Saturated accent strategy applied (Section 3A): one bold hue on neutral ground, not everywhere
- [ ] All major cards and containers use the Double-Bezel nested architecture (outer shell + inner core)
- [ ] CTA buttons use the Button-in-Button trailing icon pattern where applicable
- [ ] Section padding is at minimum `py-24` — the layout breathes heavily
- [ ] All transitions use custom cubic-bezier curves — no `linear` or `ease-in-out`
- [ ] Scroll entry animations are present — no element appears statically
- [ ] Kinetic typography applied to headings and state transitions (Section 5D)
- [ ] Layout collapses gracefully below `768px` to single-column with `w-full` and `px-4`
- [ ] All animations use only `transform` and `opacity` — no layout-triggering properties
- [ ] `backdrop-blur` is only applied to fixed/sticky elements, never to scrolling content
- [ ] CryptoDuels rules honored: `min-h-[100dvh]`, no hex literals, Phosphor Light icons, WCAG 2.2, domain vocab (Section 7)
- [ ] Dark-mode depth uses elevation-based brightness shifts, not `shadow-md`/`shadow-lg` on cards (Section 4A2)
- [ ] Motion timing uses token variables (`--ease-spring`, `--duration-base`) not per-component hardcoded strings (Section 5E)
- [ ] The overall impression reads as "$150k agency build", not "template with nice fonts"
