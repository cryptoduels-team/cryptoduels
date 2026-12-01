---
name: high-end-visual-design
description: Teaches the AI to design like a high-end agency. Defines the exact fonts, spacing, shadows, card structures, and animations that make a website feel expensive. Blocks all the common defaults that make AI designs look cheap or generic.
scope: frontend
auto_invoke:
  - "Use when relevant: Teaches the AI to design like a high-end agency"
---

> verified: 2026-11-17. Refresh (2026-11-17): **Corrección de drift de versiones del proyecto** — este doc afirmaba `proyecto permanece en motion ^13.1.0` y `latest 14.10.0`; el repo declara `motion ^14.8.0` (línea 14 ya instalada) y npm latest es 14.14.0 (2026-11-13). Nuevo en la línea 14: `pinch`/rotate multitouch (14.11.0–14.11.1), `spring` `visualDuration`/`bounce` respetan `velocity` (14.12.0), `layout` preserva spring velocity + `mass: "auto"` (14.13.0), fix del blink de hidratación async en `LazyMotion` (14.14.0) (fuente: https://github.com/motiondivision/motion/blob/main/CHANGELOG.md). +Tailwind 4.3.5 (2026-11-06; v4.3.4 del 2026-11-02 añadió `@tailwindcss/turbopack`, v4.3.0 del 2026-05-08 añadió `scrollbar-*`, `@container-size`, `zoom-*`, `tab-*`, `@variant` apilados y `--default()`; el repo sigue pinneado en 4.2.4 y no se toca — fuente: https://github.com/tailwindlabs/tailwindcss/blob/main/CHANGELOG.md). +Next.js 16.4.6 (npm latest 2026-11-09; repo instalado 16.4.5; corregido el "latest LTS 16.4.2 / instalado 16.3.8" de este doc — fuente: https://registry.npmjs.org/next). +TanStack Query 5.107.1 en repo (fuente: https://registry.npmjs.org/@tanstack/react-query). +`@phosphor-icons/react` 2.1.10 sin releases desde 2025-05-22 (fuente: https://registry.npmjs.org/@phosphor-icons/react). +Vercel Web Interface Guidelines incorporadas como lista viva (Sección 6.1). +Evidencia reparada: retirado el enlace al CHANGELOG de Tailwind usado como "fuente" de la regla local de `globals.css`, retirado `queryClient.query()` (no existe en TanStack v5) y retirada la cifra "~40%" de UXCam que no tenía fuente primaria. Refresh (2026-11-06): +Motion 14.10.0 (latest — press gesture with count/hold/repeat for multi-press interactions; drag getProps for headless gesture tracking; Reorder keyboard navigation improved; source: https://motion.dev/changelog); 14.x no new breaking changes since 14.0.0 (source: https://motion.dev/changelog). Refresh (2026-10-20): +Motion 14.4.0 (latest — drag gesture, stagger from:"edges"/"random", animateLayout promoted to core, scaleZ; BREAKING: 14.x removed internal APIs, proyecto permanece en ^13.1.0 — https://motion.dev/changelog); +Next.js 16.4.2 LTS (latest stable — 16.3.x is end-of-line; project remains on 16.3.8 per lockfile — https://github.com/vercel/next.js/releases/tag/v16.4.2); +Next.js 16.5.0 canary: Partial Prefetching, Cached Navigation (not yet stable — https://github.com/vercel/next.js/releases/tag/v16.5.0-canary.19); +shadcn 4.22.0: Zod 4 export breaking; +shadcn 4.22.1: Fix --all and component picker. Refresh (2026-10-07): +Next.js 16.3.8 (latest — patches 7 advisories incl. GHSA-cjq9-62q9-8jv4 SSRF in image optimizer; project already on 16.3.8). Refresh (2026-09-29): +Next.js 16.3.7 (later superseded by 16.3.8); +Motion 13.4.6 (último de la línea 13.4.x — 13.4.4: AnimatePresence reentry fix, scroll 44% smaller, ScrollTimeline JS callbacks removed; 13.4.3: Suspense memoized replay; 13.4.2: easing names no longer throw); +Motion npm latest 14.0.0 (2026-10-02; proyecto permanece en 13.4.x — https://registry.npmjs.org/motion/latest); +TanStack Query 5.104.0 (latest); +web-vitals 6.2.2 (latest). Refresh (2026-09-08): +shadcn 4.20.0 `npx shadcn migrate cn` replaces clsx + tailwind-merge + cnfast with `cn` package for Tailwind v4 (repo still uses clsx + tailwind-merge — migration available, not applied); +shadcn 4.20.1 preserves leading comments in `migrate cn`; +shadcn 4.21.0 (latest) `init` generates `export { cn } from "cn"` in lib/utils, registry components import `cn` from `cn` package, twMerge internal from `cn`. Refresh (2026-09-01): +shadcn 4.19.1 (cosmetic patch) and @shadcn/react 0.3.1 MessageScroller `data-pending-scroll` (duel feed SSR flash); +Next.js 16.3.4 re-enables AVIF in Image Optimization (installed build is 16.3.3 — not available yet); +GSAP 3.15.0 `easeReverse` (installed — `yoyoEase` deprecated); +Motion+ 2.12.0 curtains/useCurtains (paid, `motion-plus` NOT installed); +Motion UI 0.0.2 Toast stack; +Next `<Link transitionTypes>` + React `<ViewTransition>` for native route transitions; +Phosphor no-suffix exports deprecated since v2.1.8 (installed 2.1.10 — in effect now); +CWV thresholds clarified (Google: LCP 2.5s / INP 200ms / CLS 0.1 — unchanged). Refresh (2026-08-26): +Web3 gaming design trends 2026 (AAA studios entering, mobile-first, gamification UX, trust layer) with sources; +Account abstraction UX patterns (embedded wallets, gasless onboarding, progressive disclosure) adapted for CryptoDuels game UI; +AI-slop design claim updated with verifiable source (UXCam 2025 study, not unverified "Second Talent"); +shadcn v4 Base UI default confirmed (ui.shadcn.com/docs/migration). +Motion 13.1.0 (latest, Aug 5 2026) — BREAKING: `@emotion/is-prop-valid` removed as optional dependency, now requires explicit `<MotionConfig isValidProp={isPropValid}>` in all projects using custom props on motion components; +Motion 13.1.1 AnimatePresence React 19 strict mode compatibility improved; +Motion 13.1.0 new features: multidimensional reorder, auto-axis-detection, RTL in Reorder; +project at motion ^13.1.0 (was 12.43.0); +Tailwind 4.2.4 (project version, pinned — no upgrade); +shadcn 4.19.0: private repository support + `npx shadcn migrate base-color`. Family delta (2026-09-22): +Next.js 16.3.5 (patch, installs AVIF natively — `images.formats: ["avif"]` is now live in Image Optimization); +React 19.3.0 (minor — React Compiler stable, no breaking changes from 19.2); +TanStack Query 5.103.1 (major — `queryClient.query()` for prefetching, `queryClient.ensureQueryData()` stabilized, `useQuery` `placeholderData` improvements); +Next.js deprecations removed: `experimental.useCache` → `cacheComponents` (stable directive), `dynamicIO` and `edgeRuntime` metadata fields removed from `next.config`; +Turbopack cache is default; +React Compiler stable (no opt-in flag needed).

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
  - **Phosphor `*Icon` suffix (in effect now):** no-suffix exports are deprecated since v2.1.8 and the installed lockfile resolves to 2.1.10 — `import { User }` still compiles but is on the removal path; the supported form is `import { UserIcon }` (fuente: [v2.1.8 release notes](https://github.com/phosphor-icons/react/releases/tag/v2.1.8)). Existing CryptoDuels code imports bare names (`ArrowLeft`, `Crown`, `CoinVertical`, …): match the file's current style when editing it, use `*Icon` suffixes in brand-new files, and only bulk-migrate as a planned pass. Never mix both styles within one file.
- **Banned Borders & Shadows:** Generic 1px solid gray borders (`border border-neutral-200`, `border-border`). Harsh, dark drop shadows (`shadow-md`, `rgba(0,0,0,0.3)`).
- **Banned Inline Hex Colors:** `bg-[#hex]`, `text-[#hex]`, `border-[#hex]` in Tailwind className. All colors must reference CSS variable tokens. Hardcoded values break theme switching.
  - **Color space preference (2026):** When defining tokens in `globals.css` or `@theme inline`, prefer `oklch()` over `hex`/`hsl()` for new palettes. OKLCH is perceptually uniform — equal numerical L changes produce equal perceived lightness changes across hues, eliminating the "yellow looks brighter than blue at the same `--lightness`" problem of HSL. It also unlocks P3 wide-gamut on modern displays. Tailwind v4 ships its default palette in OKLCH for this reason. Provide a hex/rgb fallback line above the `oklch` declaration only if you must support browsers older than Chrome 111 / Safari 15.4 / Firefox 113 (sub-7% of global users in 2026).
  - **Deprecated `start-*`/`end-*` utilities (v4.2.0):** Tailwind v4.2.0 deprecated `start-*` and `end-*` in favor of logical property utilities `inset-s-*` and `inset-e-*`. When writing new code, use the `inset-s-*`/`inset-e-*` variants. Old `start-*`/`end-*` still work via auto-migration but will be removed in a future major version. Source: [PR #19613](https://github.com/tailwindlabs/tailwindcss/pull/19613).
- **Banned Layouts:** Edge-to-edge sticky navbars glued to the top. Symmetrical, boring 3-column Bootstrap-style grids without massive whitespace gaps.
- **Banned Motion:** Standard `linear` or `ease-in-out` transitions. Instant state changes without interpolation.
- **Banned AI Slop Visuals (2026):** Purple-to-blue gradient backgrounds, mesh gradients as default backgrounds, 3D floating blobs/shapes, "dark retro with neon glow" aesthetics, cyan accent text on black backgrounds. These are the new generic defaults — the AI slop of 2026. Every AI-generated UI in March 2026 had this exact combination.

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
| Purple-to-blue gradient backgrounds or mesh gradients as default | The 2026 equivalent of "blue background with white text". |
| 3D floating blobs, spheres, or abstract shapes | Default DALL-E/Canva output. Signals zero brand thinking. |
| "Dark retro with neon glow" aesthetic | Cyan text on black, neon green accents — the new Inter + purple gradient. Recognized as AI slop by the community. |
| Conversational dark patterns in AI-generated microcopy | AI writing nudges users toward profitable actions without explicit consent. Treat AI behavior as part of the interface. |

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
2. **Editorial Luxury (Lifestyle / Real Estate / Agency):** Warm cream backgrounds (token: `--color-warm-cream`), muted sage, or deep espresso tones. High-contrast Variable Serif fonts for massive headings. Subtle CSS noise/film-grain overlay (`opacity-[0.03]`) for a physical paper feel. Never hardcode hex color values — use tokens (see Section 7A).
3. **Soft Structuralism (Consumer / Health / Portfolio):** Silver-grey or completely white backgrounds. Massive bold Grotesk typography. Airy, floating components with unbelievably soft, highly diffused ambient shadows.
4. **Barely There UI (Editorial / Luxury / Author / Read-heavy):** A direct counter-reaction to AI-generated visual noise. Almost-hidden navigation that materializes only on scroll. Ultra-thin (300/Light) typography at large sizes. Massive whitespace as the primary structural element — content does the talking, not chrome. Interactions are so subtle they feel like breathing (e.g., a 1px underline that fades in over 600ms on hover). No cards, no shadows, no gradients — just type, space, and a single accent color used sparingly. Use this archetype when the brand sells trust, taste, or substance over spectacle.
5. **Tactile Maximalism (Creative / Fashion / Cultural):** Dense, energetic layouts packed with rich content in structured grids. Bold colors, retrofuturist textures, and dark-mode-by-default palettes. The opposite of minimalism — every pixel earns its place through visual density, not emptiness. Paired with kinetic typography and scroll-reactive interactions. Use when the brand has a lot of personality and content to showcase.
6. **Nature Distilled (Wellness / Sustainable / Lifestyle):** Muted earthy tones celebrating skin, wood, and soil. Warm, subtle sophistication replacing cold tech aesthetics. Organic color palettes with handcrafted texture overlays. Paired with anti-grid layouts and organic shapes. Use when sustainability, warmth, or human-centered values are core to the brand.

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

### B. Nested CTA & "Island" Button Architecture
- **Structure:** Primary interactive buttons must be fully rounded pills (`rounded-full`) with generous padding (`px-6 py-3`).
- **The "Button-in-Button" Trailing Icon:** If a button has an arrow (`↗`), it NEVER sits naked next to the text. It must be nested inside its own distinct circular wrapper (e.g., `w-8 h-8 rounded-full bg-black/5 dark:bg-white/10 flex items-center justify-center`) placed completely flush with the main button's right inner padding.

### C. Spatial Rhythm & Tension
- **Macro-Whitespace:** Double your standard padding. Use `py-24` to `py-40` for sections. Allow the design to breathe heavily.
- **Eyebrow Tags — banned in this repo (2026-11-29 design audit):** never place a kicker, eyebrow pill, reset-label or micro-caps tag above an H1/H2. The heading carries hierarchy on its own, through size and weight; a decorative label above it adds chrome without meaning. Delete it on touch (unslop-ui U1 kicker ban; impeccable craft-floor) — except a real link with state at that slot, e.g. the hero live link in apps/web/src/landing/HeroSection.tsx (external href pinned by HeroSection.test.tsx HS.1), which stays. The 11px size floor is enforced mechanically (`scripts/check-text-floor.mjs`, pre-push, on any `text-[Npx|Nrem]` under 11px in `apps/web/src`); the ban itself is delete-on-touch, not gate-enforced.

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
- **Asymmetric hover easing (GSAP 3.15, landing only):** `easeReverse` applies a *different* ease to the reverse playhead instead of mirroring the forward ease — the correct tool for hover-in/hover-out asymmetry (snap in, slow settle out). `yoyoEase` is deprecated in favor of it. Installed build has `gsap@3.15.0`, so this is available now — but CryptoDuels restricts GSAP to `apps/web/src/landing/` (HeroReveal, ScrollReveal, StatsCounter); in-game hover physics stay on `motion/react` `whileHover`. (fuente: [GSAP 3.15.0 release](https://github.com/greensock/GSAP/releases/tag/3.15.0), [GSAP 3.15 blog post](https://gsap.com/blog/3-15))

### C. Scroll Interpolation (Entry Animations)
- Elements never appear statically on load. As they enter the viewport, they must execute a gentle, heavy fade-up (`translate-y-16 blur-md opacity-0` resolving to `translate-y-0 blur-0 opacity-100` over 800ms+).
- For JavaScript-driven scroll reveals, use `IntersectionObserver` or Framer Motion's `whileInView`. Never use `window.addEventListener('scroll')` — it causes continuous reflows and kills mobile performance.

### D. Kinetic Typography (2026 Pattern)
High-end UIs in 2026 treat typography as motion. Applicable patterns:
- **Stagger-reveal on load:** Each word/line fades + slides up with a `delay` increment (15–25ms per token). Never reveal all text at once.
- **Scroll-reactive counters:** Numeric values (balance, score, prize, tournament entry fee, tier amount) animate from `0` to target as they enter the viewport. Use a custom easing curve, not `linear`.
- **Morphing labels:** Short state-change labels (e.g., "Conectar" → "Conectado", "VS" → result icons) use `AnimatePresence` with a quick exit-up/enter-down crossfade instead of an instant swap. **Motion 13.1.1** improved AnimatePresence compatibility with React 19 strict mode — no extra work needed for double-mount edge cases. Último de la línea 13.4.x: 13.4.6 (13.4.4 fixed AnimatePresence children no longer sticking during reentry — directly relevant to CryptoDuels game result transitions; 13.4.2: unrecognized easing names no longer throw). (fuente: [Motion 13.1.1 changelog](https://motion.dev/changelog), [Motion 13.4.x changelog](https://motion.dev/changelog))
- **Caution:** Use kinetic typography for primary headings and state transitions ONLY. Body text, labels, and form fields must remain static for readability and WCAG compliance.

### E. Scroll-Triggered & Gesture Animations (motion/react 2026)
- **Import from `motion/react` (React hooks) vs `motion` (standalone utilities):** The canonical import path for React hooks (`useAnimate`, `useScroll`, `useTransform`, `useMotionValue`, `useSpring`) in 2026 is `motion/react`. `framer-motion` still works but `motion/react` is the maintained entry point for React 19 projects (npm latest: 14.14.0; el repo declara `motion ^14.8.0`, ya en la línea 14 — el "permanece en ^13.1.0" de versiones anteriores de este doc era drift — https://github.com/motiondivision/motion/blob/main/CHANGELOG.md). Note: `animateView` (VTA utility, Section E.1) lives on the root `motion` package, NOT `motion/react`. Import: `import { animateView } from "motion"`.

- **BREAKING — `@emotion/is-prop-valid` removed (Motion 13.0):** Motion 13.0 removed `@emotion/is-prop-valid` as an optional dependency. Projects using custom props on `motion` components must now wrap the app with `<MotionConfig isValidProp={isPropValid}>` to restore custom prop validation. If you do not use custom props on motion components, you may ignore this. CryptoDuels: if you use motion components with custom props (e.g. `motion.div data-phase="..."`), add the provider. Source: [Motion 13.0 changelog](https://motion.dev/changelog).
- **`useAnimate` + `useInView` combo:** For scroll-triggered animations scoped to a container, combine `useAnimate` with `useInView` to trigger animations only when the scoped element enters the viewport. No `window.addEventListener('scroll')`.
- **`useScroll` + `useTransform`:** For parallax effects, scroll-linked opacity, and scroll-driven transforms. Chain multiple `useTransform` calls for compound scroll effects. **Motion 14.7.0+** returns `scrollXLength` and `scrollYLength` from `useScroll` — useful for scroll progress indicators (e.g., tournament countdown progress bar). **Motion 14.7.0+** also fixes horizontal container tracking. (fuente: [Motion 14.7.0 changelog](https://motion.dev/changelog))
- **Gesture animations:** Use `whileHover`, `whileTap`, `whileFocus` on motion components for haptic feedback. `whileTap={{ scale: 0.95, rotate: 2 }}` simulates physical pressing with a slight rotation for organic feel.
- **Spring physics with `useSpring`:** Attach motion values via `useSpring(motionValue)` for elastic follow effects. Use `type: "spring", bounce: 0.2` for subtle bounce. Override defaults — never use the out-of-the-box `stiffness: 100, damping: 10`. **Motion 13.5.0+** supports negative bounce (0 to -1) for overdamped springs that snap to target without oscillation — useful for crisp, snappy UI feedback where bounce is undesirable. (fuente: [Motion 13.5.0 changelog](https://motion.dev/changelog))
- **`press` gesture (Motion 14.10.0):** Generic press gesture with `count`, `hold`, and `repeat` props for multi-press interactions (double/triple click, long press). Import: `import { Press } from "motion/react"`. Highly relevant for game UI — long-press to confirm high-stakes duels, tap combos for quick actions. (fuente: [Motion 14.10.0 changelog](https://motion.dev/changelog))
- **`drag` with `getProps` (Motion 14.10.0):** New `getProps`/`x`/`y` props for headless gesture tracking — track drag position without applying it. Useful for custom landing page interactions (e.g., dragging a coin to simulate flipping). (fuente: [Motion 14.10.0 changelog](https://motion.dev/changelog))
- **`pinch` gesture — multitouch pinch + rotate (Motion 14.11.0):** First-class pinch/rotate gesture. 14.11.1 makes rotation snap points velocity-predicted and lets you choose the transform origin (element-relative vs pointer centre). CryptoDuels: this is the mobile gesture for zooming a card or fanning a hand of reveal cards on touch — do not hand-roll `onTouchMove` math for it. (fuente: https://github.com/motiondivision/motion/blob/main/CHANGELOG.md)
- **Spring `visualDuration` + `bounce` respect `velocity` (Motion 14.12.0):** When a spring is re-targeted mid-flight, `visualDuration`/`bounce` now account for the incoming velocity instead of restarting from rest. Relevant to duel result reveals that get interrupted (cancel → result, or a second notification landing during the reveal). (fuente: https://github.com/motiondivision/motion/blob/main/CHANGELOG.md)
- **`layout` preserves spring velocity + `mass: "auto"` (Motion 14.13.0):** Layout animations no longer drop the inherited spring velocity, and `mass: "auto"` derives spring mass from element size so a full-width duel card and a small tier chip feel physically consistent under the same transition. (fuente: https://github.com/motiondivision/motion/blob/main/CHANGELOG.md)
- **`LazyMotion` async-hydration blink fixed (Motion 14.14.0):** Async hydration no longer flashes the un-animated tree. Rationale for the version floor: any `LazyMotion` usage in the landing bundle should be on >= 14.14.0. (fuente: https://github.com/motiondivision/motion/blob/main/CHANGELOG.md)
- **`transition.out` (Motion 14.7.0):** Differentiate exit transition from entry transition with a separate `out` object. Useful when you want a snappy reveal but a gentle fade-out. (fuente: [Motion 14.7.0 changelog](https://motion.dev/changelog))
- **`Reorder` keyboard navigation (Motion 14.9.0):** Improved keyboard accessibility for Reorder — arrow keys navigate relative to on-screen presentation. Relevant for game selection grids that support keyboard navigation. (fuente: [Motion 14.9.0 changelog](https://motion.dev/changelog))
- **`transition` mixer (Motion 14.8.0):** Custom mixer functions for transitions. Use when you need non-standard interpolation behavior between states. (fuente: [Motion 14.8.0 changelog](https://motion.dev/changelog))
- **`scopeMotion`/`useScopeMotion` (Motion 14.5.0):** Scope animations, gestures, and default transitions to a specific container. Useful in CryptoDuels for isolating game animations to prevent cross-component interference when multiple game screens are mounted. (fuente: [Motion 14.5.0 changelog](https://motion.dev/changelog))
- **`layout` prop for reordering:** When items reorder (e.g., tabs, filtered lists), use `layout` on `motion.div` with Radix components via `asChild` to animate layout changes smoothly. **Motion 13.1+** adds multidimensional reorder, auto-axis-detection, and RTL support — no manual axis config needed for simple cases. (fuente: [Motion 13.1 changelog](https://motion.dev/changelog))

### E.1. View Transitions API — `animateView` (Core, Jun 30 2026)
`animateView` moved from Motion+ early access to the core `motion` package root. No subscription required. Import: `import { animateView } from "motion"`. (fuente: https://motion.dev/docs/animate-view)

- **Default for route changes:** Prefer View Transitions API over hand-rolled FLIP libraries for page transitions. Duration 200–400ms, name fewer than 20 elements. (fuente: https://motion.dev/docs/animate-view)
- **`animateView().add(".selector")`:** Group elements by CSS class for coordinated transitions. For CryptoDuels duel card → duel detail morph, use `animateView().add(".duel-card")` instead of manual FLIP. (fuente: https://motion.dev/docs/animate-view)
- **`animateView().enter()` / `.exit()`:** Animate elements that appear/disappear with keyframes and options — no CSS pseudo-elements needed. Useful for duel result overlays, toast entrances, modal reveals. (fuente: https://motion.dev/docs/animate-view)
- **Auto-grouping, cropping, layer naming:** Resolves 6 VTA pain points: names, pseudo-elements, interruption queuing, aspect ratio, grouping, stagger. (fuente: https://motion.dev/magazine/a-view-transitions-api-for-the-rest-of-us)
- **CSS `@property` support:** Custom properties registered via `CSS.RegisterProperty` can be animated inside `animateView`. (fuente: https://motion.dev/docs/animate-view)
- **Interruption queuing:** If a transition is interrupted mid-way, the new transition is queued and plays sequentially — no jarring jumps.
- **Native-first alternative — `<Link transitionTypes>` + React `<ViewTransition>`:** Since Next.js v16.2.0 (installed 16.3.5), `<Link transitionTypes={['slide-in']}>` combined with React's `<ViewTransition>` component choreographs route transitions with named types via the browser View Transitions API — no library call needed. Prefer this for core route morphs (lobby → duel, duel → result); reach for `animateView()` only when you need grouping, stagger, or `@property` animation on top. (fuente: [Next.js `<Link>` API reference](https://nextjs.org/docs/app/api-reference/components/link))

### E.2. Collision Detection for Hover (2026)
Motion+ now uses a slab-method collision detection for hover, fixing tunnelling on fast pointer movements. Elements are no longer skipped on rapid mouse movements. (fuente: https://motion.dev/magazine/collision-detection-in-hover-detection)

- **Relevance for CryptoDuels:** Critical for game selection grids, tier cards, and any interactive grid where fast mouse movements could skip hover states. Use `whileHover` on grid items — motion/react now handles edge cases that previously required manual `onPointerMove` tracking.

### E.3. Motion+ Carousel & Ticker (Early Access — Paid)
- **Motion+ Carousel** (Nov 25, 2025): Premium React carousel with infinite loops, smart pagination, page redistribution, and `wheelSwipe` gesture. +6kb bundle. Use for infinite data streams, leaderboard carousels, or game history scrolls. (fuente: https://motion.dev/magazine/introducing-the-motion-carousel)
- **Motion+ Ticker** (Jun 5, 2025): Infinite scroll component with its own ticker engine — no item cloning. Use for live price feeds, duel feed, or real-time scoreboards. (fuente: https://motion.dev/magazine/building-the-ultimate-ticker)
- **`wheelSwipe` gesture:** The 2026 pattern for carousel data streams. Combines scroll-wheel input with swipe-like inertia. (fuente: https://motion.dev/magazine/introducing-the-motion-carousel)
- **Motion+ curtains / `useCurtains`** (Motion+ 2.12.0, Jun 9 2026): curtain-style reveal/coverage transitions for pages and elements. This is the 2026 answer to section- and route-level "reveal" choreography on a landing page — but it ships in **Motion+** (`motion-plus`), which is paid and **NOT installed** in CryptoDuels. Knowledge only: reproduce the effect with core `motion/react` clip-path keyframes or CSS, never by importing `motion-plus`. (fuente: https://motion.dev/changelog)
- **IMPORTANT:** Motion+ Carousel/Ticker are **paid subscription** early-access features, NOT in the core `motion` package. They require a Motion+ subscription and are accessed via `motion-plus/react`. Do NOT import them from `motion/react` or `motion`. If the subscription is not available, use a lightweight alternative like `embla-carousel-react` or a simple CSS scroll-snap horizontal container.

### E.4. Motion UI — Performance-Graded Animated Sections (Jul 23 2026)
Motion UI is a library of production-ready animated sections and components for React, performance-graded with MotionScore. (fuente: https://motion.dev/magazine/introducing-motion-ui)

- **MotionScore grading:** S-F grading methodology for animation render cost. Compositor-only = S, paint-triggering = C. Nothing ships at D or F. Check every component with [MotionScore for Agents](https://score.motion.dev/methodology).
- **Shadcn token architecture:** All sections authored against shadcn semantic tokens (`bg-background`, `text-muted-foreground`, `--primary`). No hardcoded hex, no parallel token system. Installs via `npx shadcn@latest add @motion/hero-parallax-layers`.
- **`motion.theme.ts`:** Five named transitions by purpose — `snap` (instant feedback), `ui` (menus/reveals), `gentle` (large surfaces), `lively` (celebratory), `ambient` (background motion). Edit one file, every section retunes. Set `reducedMotion: "calm"` for accessible fallback (transforms disappear, opacity fades remain).
- **AI Kit / MCP integration:** Use Motion AI Kit for agent-sourced code, or Adapt with AI button for one-click prompt generation targeting your existing design system.
- **Toast stack** (Motion UI 0.0.2, Aug 13 2026): notifications collapse into a stepped stack driven by a shared spring — the current reference implementation of "discreet social-proof toasts" from Section 6.5D. Installs via the shadcn registry as `@motion/*` components. CryptoDuels: sileo-toast-notifications remains the standard toast library (spring + gooey morphing); borrow the stacked-collapse *pattern* for duel-result and "player X just won Y" toasts, but never install a second toast system alongside sileo. (fuente: https://motion.dev/changelog)
- **Relevance for CryptoDuels:** Use for landing page sections (hero parallax, feature grids, tournament countdowns) where MotionScore >= B is required. Never use D/F scored components in production.

### E.5. Reorder — Keyboard & Grab-and-Move (2026)
- **Reorder with grab-and-move (Motion 14.6.0):** Full keyboard-driven reordering — arrow keys reposition items, drag-to-reorder with grab-and-move semantics. Import: `import { Reorder } from "motion/react"`. (fuente: [Motion 14.6.0 changelog](https://motion.dev/changelog))
- **Reorder keyboard navigation improved (Motion 14.9.0):** Arrow keys now navigate relative to on-screen presentation order, not DOM order. Critical for games where visual layout differs from DOM order. (fuente: [Motion 14.9.0 changelog](https://motion.dev/changelog))
- **Reorder Home/End (Motion 14.10.0):** Home/End keys move the focused item to the beginning or end of the list. (fuente: [Motion 14.10.0 changelog](https://motion.dev/changelog))

**CryptoDuels application:** The game selection grid and tier ranking UI benefit from full keyboard navigation. Use `Reorder.Group` with arrow-key support — ensure focus-visible styles are clear for keyboard users.

## 5.5. MX ARCHITECTURE (MACHINE EXPERIENCE — 2026)
High-end UIs in 2026 serve a dual audience: humans AND AI agents. Interfaces must be structured for LLM interpretation without compromising the human experience.

- **Semantic HTML as primary design constraint:** Proper heading hierarchy (H1→H6), logical sectioning (`<article>`, `<section>`, `<nav>`), accurate ARIA labeling. This is not optional — it's an architectural mandate ensuring AI assistants can correctly summarize content before users even visit the interface.
- **Design for LLM citation:** Content sections should be self-contained, well-structured blocks that make it easy for AI tools to extract and cite accurate information.
- **Human-first, machine-readable:** These principles enhance both UX and discoverability. They don't conflict with premium aesthetics — the best award-winning sites in 2026 have impeccable semantic structure.

## 6. PERFORMANCE GUARDRAILS

- **Performance as design constraint (2026):** Award-winning sites treat performance from day one, not as an optimization pass before launch. Design decisions (blur, gradients, animations) must be evaluated against their runtime cost. If a visual effect causes mobile frame drops, it must be redesigned — not deferred.
- **Performance-graded animations (MotionScore 2026):** When using Motion UI or custom animations, check the MotionScore grade — nothing ships at D or F. Prefer compositor-only (S-grade) animations for touch-critical game UI. Source: [score.motion.dev](https://score.motion.dev/methodology).
- **GPU-Safe Animation:** Never animate `top`, `left`, `width`, or `height`. Animate exclusively via `transform` and `opacity`. Use `will-change: transform` sparingly and only on elements that are actively animating.
- **Blur Constraints:** Apply `backdrop-blur` only to fixed or sticky elements (navbars, overlays). Never apply blur filters to scrolling containers or large content areas — this causes continuous GPU repaints and severe mobile frame drops.
- **Grain/Noise Overlays:** Apply noise textures exclusively to fixed, `pointer-events-none` pseudo-elements (`position: fixed; inset: 0; z-index: 50`). Never attach them to scrolling containers.
- **Z-Index Discipline:** Do not use arbitrary `z-50` or `z-[9999]`. Reserve z-indexes strictly for systemic layers: sticky nav, modals, overlays, tooltips.
- **Forced Color Adjust (2026):** Respect Windows High Contrast Mode with `forced-color-adjust: none` on components that should preserve their custom colors. Use Tailwind's `forced-color-adjust` utility. Source: [tailwindcss.com/docs/forced-color-adjust](https://tailwindcss.com/docs/forced-color-adjust).
- **CSS Performance Features (2026):** Use `content-visibility: auto` for off-screen content (`content-deferred` class), `contain: layout style paint` for isolated components, and `accent-color` for native form theming. These are zero-JS performance wins. Source: [MDN content-visibility](https://developer.mozilla.org/en-US/docs/Web/CSS/content-visibility), [MDN CSS Containment](https://developer.mozilla.org/en-US/docs/Web/CSS/contain).
- **CWV thresholds — what is Google vs. what is internal:** Google's "good" thresholds remain LCP ≤ 2.5s / INP ≤ 200ms / CLS ≤ 0.1 (unchanged since the 2024-10-31 update). Any stricter number in this repo's docs (e.g. "LCP < 2.0s" on the landing hero) is a **project-internal target**, not a Google threshold — label it as such, never cite it as Google guidance. Conversion/abandonment deltas quoted without a primary source are heuristics, not data; do not present them as facts. (fuente: [web.dev/vitals](https://web.dev/articles/vitals))
- **AVIF on Next.js Image Optimization:** Next.js v16.3.4 re-enabled AVIF in Image Optimization (#97949), 16.3.6 fixed a critical RCE in `next/og` ImageResponse (GHSA-vcvr-r3jv-pc5j) and 16.3.8 patched 7 advisories incl. GHSA-cjq9-62q9-8jv4 SSRF in the image optimizer. AVIF is **live now**. The repo installs `next 16.4.5`; npm latest is **16.4.6** (2026-11-09) — patch-only gap, no API change. Add `avif` to `images.formats` in `next.config` for the landing hero (`apps/web/src/landing/`) to serve AVIF for LCP. (fuente: [Next.js v16.3.4 release](https://github.com/vercel/next.js/releases/tag/v16.3.4), [v16.3.6](https://github.com/vercel/next.js/releases/tag/v16.3.6), [v16.3.8](https://github.com/vercel/next.js/releases/tag/v16.3.8), [npm registry](https://registry.npmjs.org/next))

- **Next.js metadata directive deprecations (16.3.x stable):**
  - `experimental.useCache` → `cacheComponents` (stable): the `cacheComponents` directive replaces the experimental flag. It is now a stable, top-level compiler directive — no `experimental` prefix needed.
  - `dynamicIO` and `edgeRuntime` metadata fields **removed** from `next.config`. Do not use `next.config.{js,ts}` `experimental?: { dynamicIO, edgeRuntime }` — these were deprecated and are now fully removed. Use `export const dynamic = 'force-static' | 'force-dynamic' | 'error' | 'auto'` in route files instead. (fuente: [Next.js 16.3 deprecations guide](https://nextjs.org/docs/app/building-your-application/upgrading/version-16))
  - **Turbopack cache is default:** Turbopack now uses incremental caching by default, significantly improving rebuild times for HMR. No configuration needed — it is the standard dev server path. (fuente: [Next.js Turbopack docs](https://nextjs.org/docs/app/building-your-application/optimizing/turbopack))

- **React 19.3.0 (minor, installed):** React Compiler is now stable — no opt-in flag needed. Automatic memoization via the compiler replaces manual `useMemo`/`useCallback` (already enforced in Section 7C). No breaking changes from 19.2. The compiler's automatic memoization handles component re-render optimization based on input dependencies, reducing boilerplate while preserving correctness. (fuente: [React 19.3.0 release](https://react.dev/blog), [React Compiler docs](https://react.dev/reference/react/compiler))

- **TanStack Query 5.107.1 best practices (installed):**
  - **Prefetching:** Use `queryClient.prefetchQuery()` / `queryClient.fetchQuery()` for server-side prefetching and `queryClient.ensureQueryData()` to guarantee cache population before navigation. **There is no `queryClient.query()` in v5** — earlier revisions of this doc named it; it does not exist. In Next.js App Router, prefetch in a server component, dehydrate, then hydrate on the client.
  - **`placeholderData` improvements:** `useQuery`'s `placeholderData` now supports function forms for dynamic placeholder resolution, reducing flicker during initial data fetch.
  - **Stabilized `ensureQueryData()`:** Use this when you need to guarantee data is in the cache before a transition (e.g., navigating to a detail route) — it returns the cached value if present, otherwise triggers a fetch and returns the result.
  - Project is at `@tanstack/react-query ^5.107.1` — use the stable v5 API surface. (fuente: [TanStack Query v5 docs](https://tanstack.com/query/v5/docs/react/reference/queryClient), [npm registry](https://registry.npmjs.org/@tanstack/react-query))

### 6.1 VERCEL WEB INTERFACE GUIDELINES — the living checklist

A living document, not a versioned library: there is no changelog to diff, so re-read it rather than trusting this summary. Everything below is a design-craft rule, and each row is checked against a real CryptoDuels surface. (fuente: [vercel.com/design/guidelines](https://vercel.com/design/guidelines))

| WIG rule | CryptoDuels application | Estado en repo |
|---|---|---|
| Hit target ≥ 44px on mobile (24px floor on desktop) | Duel action buttons, tier chips, icon-only controls in lobby/duel screens | Regla obligatoria — auditar al tocar cada pantalla |
| `<input>` font-size ≥ 16px on mobile | Deposit / withdraw / duel-amount inputs — 15px triggers iOS Safari auto-zoom on focus | Regla obligatoria — ningún input por debajo de 16px en móvil |
| `font-variant-numeric: tabular-nums` for any compared number | Prize pools, duel amounts, balances, leaderboard columns — proportional digits make `1` narrower than `8`, so columns jitter and comparisons misread. Tailwind: `tabular-nums` | Ya usado (`PrizeDisplay`, `PlayerDuelPanel`, `CancelledState`) — extiéndelo a todo importe alineado |
| `touch-action: manipulation` | Global on interactive surfaces — removes the 300ms double-tap-zoom delay on tap-to-play | Presente en `globals.css` |
| Safe-area insets (`env(safe-area-inset-bottom)`) | Any sticky bottom bar in the thumb zone (duel accept/confirm) — without it the CTA sits under the iPhone home indicator | **Gap real: cero usos de `safe-area` en `apps/web`.** Al añadir la barra sticky de 6.5B, incluye el inset |
| `overscroll-behavior: contain` | Modals, drawers and overlays must not chain-scroll the page behind them | Presente en `globals.css` |
| `color-scheme` on `<html>` | Dark theme so native scrollbars/form controls render with correct contrast | Presente (`globals.css`, `color-scheme: dark`) |
| `content-visibility: auto` | Off-screen duel-history rows and long lobby lists — skip layout/paint until near viewport, zero JS | Preferido sobre virtualización para listas cortas |
| Respect `prefers-reduced-motion` | Kill rule vs. game animations — see 7C for the project carve-out | Implementado en `globals.css` |

Rule of thumb: if a premium visual effect breaks one of these rows, the effect is wrong — not the guideline. Mobile correctness is part of "expensive", not a compromise on it.

## 6.5. WEB3 GAMING UX PATTERNS (2026)

CryptoDuels operates in a competitive Web3 gaming space where traditional Web2 gaming studios (Activision, Ubisoft, Riot) are entering. The design must signal quality that competes with AAA landing pages while remaining accessible to Web3 newcomers.

### 6.5A. Trust Layer — The "Proof of Quality" Design Strategy

Web3 gaming has a trust problem. The landing page and UI must overcome this visually before a single word of copy is read:

- **Live data as design element, not an afterthought:** On-chain state (duel feed, active players, TVL, tournament prizes) should be woven into the visual hierarchy, not hidden behind "connect wallet" walls. Leaderboards, recent duels, and live tournament data should appear in the hero or immediately below — this is what distinguishes a real platform from a vaporware landing page.
- **Progressive disclosure of Web3 complexity:** Never show gas fees, nonce numbers, or blockchain confirmations in the primary UX. The wallet connection should feel like an OAuth login, not a crypto onboarding form. Use progressive disclosure: the user never needs to see wallet complexity unless they explicitly interact with advanced settings.
- **Visual proof > claims:** A premium Web3 landing page in 2026 leads with verifiable data (total duels played, volume, active players), not marketing promises. Every number should feel auditable, every claim should be on-chain-verifiable.

### 6.5B. Mobile-First for Web3 Gaming

> **Critical:** Web3 gaming is mobile-first. The majority of onboarding and duel participation happens on mobile. Desktop is the secondary experience.

- **Thumb zone priority:** All CTAs (duel accept, confirm, connect) must be within the thumb zone on mobile (bottom 30% of viewport). Use sticky bottom bars for primary actions on duel screens — and add `pb-[env(safe-area-inset-bottom)]` so the bar clears the iOS home indicator (Section 6.1).
- **Touch targets:** Minimum 44px touch targets (WCAG 2.2.5 / pointer size). Game result animations must use Framer Motion `whileTap` for haptic feedback on touch.
- **Mobile-first game UI:** Game selection, duel creation, and result screens must render correctly on 320px width (iPhone SE). Never assume tablet/desktop.
- **Progressive enhancement for mobile:** The core game loop (create → wait → play → result) must work without JS animations on low-end devices. Use CSS-only animations as fallback with `prefers-reduced-motion` and `@media (hover: none)`.

### 6.5C. Account Abstraction UX (No Seed Phrases)

The 2026 Web3 UX standard is account abstraction. Seed phrases are dead for consumer products.

- **Embedded wallet flow (Ronin Stash / Waypoint → Stash):** The wallet should materialize on first interaction — no "create a wallet" screen upfront. The wallet appears organically when the user tries their first action. Source: Ronin Stash (Privy) integration pattern.
- **Gasless or gas-sponsored onboarding:** The platform should cover the first transaction gas. The user never sees a "buy RON" screen during onboarding. Show gas sponsorship as a feature, not a barrier.
- **Social login first:** Email, Google, or Apple login should precede wallet connection. The wallet is a secondary credential, not the primary identity.
- **No "backup your seed phrase" screens:** With account abstraction, the wallet is custodied by the authentication provider (Privy). Show wallet status as a settings detail, not an onboarding step.

### 6.5D. Gamification UX — Beyond Badges and Progress Bars

The 2026 standard for gamification in Web3 gaming UI:

- **State-driven micro-animations:** Every interaction state (pending, confirming, confirmed, failed) has a unique visual language — not just a spinner. Use Framer Motion variants per state with physics-based transitions.
- **Narrative result reveals:** Game results should feel like a story beat, not a data dump. The VRF result → interpretation → reveal → winner/loser feedback flow should take 3–5 seconds with purposeful pacing, not 200ms instant display.
- **Social proof in-game:** Live "player X just won Y" notifications (discreet toast, not interrupting) reinforce platform activity without being annoying.

### 6.5E. Visual Trends — Web3 Gaming 2026

- **Minimalism over clutter:** The Web3 trend of 2026 is restraint. AAA gaming landing pages (Elden Ring, Spider-Man 2) use massive whitespace, single hero image, minimal text. The opposite of the "crypto landing page" template (3 gradient sections, tokenomics chart, roadmap timeline).
- **Interactive over static:** Every hero section should have at least one interactive element (scroll-triggered animation, hover state, draggable element). Static hero images are the new "blue background white text".
- **Transparency as design:** On-chain data visible in the UI is a feature. Live duel feeds, real-time leaderboards, transparent prize pools — these should be designed as core visual elements, not tucked away.

## 7. CRYPTODUELS INTEGRATION RULES

This section is project-specific. Rules here override the generic patterns above where they conflict.

### 7A. Token Convention (globals.css + base.css + theme.css)
All color values live in `apps/web/app/tokens/base.css` (hex source of truth) and `apps/web/app/tokens/theme.css` (`@theme inline` Tailwind mapping). Zero hex literals in component code.

- **Tailwind v4.2.4 actual version (installed):**
  - **Built-in neutral palettes (v4.2):** `mauve`, `olive`, `mist`, and `taupe` palettes as premium neutral alternatives to `gray`, `zinc`, `neutral`, `stone`, and `slate`. These are OKLCH-based and perceptually uniform. Source: [PR #19627](https://github.com/tailwindlabs/tailwindcss/pull/19627).
  - **Logical property utilities:** `pbs-*`, `pbe-*`, `mbs-*`, `mbe-*`, `inline-*`, `block-*`, `inset-s-*`, `inset-e-*`, `inset-bs-*`, `inset-be-*` for padding/margin/inset that respects RTL/LTR direction. Source: [PRs #19601, #19612, #19613](https://github.com/tailwindlabs/tailwindcss/pull/19601).
  - **OpenType features:** `font-features-*` utilities (v4.2.0+) for advanced typography (ligatures, swashes, stylistic sets) without custom CSS. Source: [PR #19623](https://github.com/tailwindlabs/tailwindcss/pull/19623).
  - **`forced-color-adjust` (v4.2):** Controls `forced-color-adjust` for Windows High Contrast Mode. Source: [docs](https://tailwindcss.com/docs/forced-color-adjust).
- **shadcn radius tokens:** Use `radius-sm` (`0.375rem`), `radius-md` (`0.75rem`), `radius-lg` (`1rem`), `radius-xl` (`1.5rem`), `radius-2xl` (`2rem`) as defined in `base.css`. Never hardcode radius values.
- **shadcn 4.19.0:** Added private repository support and `npx shadcn migrate base-color` for migrating from preset base colors. (fuente: [shadcn 4.19.0 release](https://github.com/shadcn-ui/ui/releases/tag/shadcn%404.19.0))
- **shadcn 4.19.1 (Aug 31 2026):** cosmetic patch — no API or registry changes; nothing to migrate. (fuente: [shadcn 4.19.1 release](https://github.com/shadcn-ui/ui/releases/tag/shadcn%404.19.1))
- **shadcn 4.20.0 (Sep 2 2026) — `cn` package migration:** `npx shadcn migrate cn` replaces `clsx` + `tailwind-merge` + `cnfast` with the new `cn` package for Tailwind CSS v4 projects. CryptoDuels currently uses the old pattern (`clsx` + `tailwind-merge` in `lib/utils`). The migration is available but **not applied yet** — Tailwind is pinned at 4.2.4. To migrate: `npx shadcn@4.20.0 migrate cn` (preserves leading comments per 4.20.1). After migration, `lib/utils` re-exports `cn` from the `cn` package and all shadcn registry components import `cn` from `cn` directly. (fuente: [shadcn 4.20.0 release](https://github.com/shadcn-ui/ui/releases/tag/shadcn%404.20.0), [PR #11728](https://github.com/shadcn-ui/ui/pull/11728))
- **shadcn 4.21.0 (Sep 4 2026):** `init` now generates `export { cn } from "cn"` in `lib/utils` and installs the `cn` package. Registry components import `cn` from `cn` instead of from `lib/utils`. Internal `twMerge` comes from `cn` instead of `tailwind-merge`. (fuente: [shadcn 4.21.0 release](https://github.com/shadcn-ui/ui/releases/tag/shadcn%404.21.0), [PR #11758](https://github.com/shadcn-ui/ui/pull/11758))
- **shadcn 4.22.0:** Breaking change — Zod 4 export breaking. (fuente: [shadcn 4.22.0 release](https://github.com/shadcn-ui/ui/releases/tag/shadcn%404.22.0))
- **shadcn 4.22.1:** Fix --all and component picker. (fuente: [shadcn 4.22.1 release](https://github.com/shadcn-ui/ui/releases/tag/shadcn%404.22.1))
- **@shadcn/react 0.3.1 — MessageScroller `data-pending-scroll`:** MessageScroller now marks `data-pending-scroll` until it applies its `defaultScrollPosition`, preventing the scroll-position flash on server-rendered transcripts. Directly applicable to the CryptoDuels duel feed: keep the feed anchored to the newest event without a hydration jump. Style the pending state so the anchored position is the only one the user ever sees. (fuente: [@shadcn/react 0.3.1 release](https://github.com/shadcn-ui/ui/releases/tag/%40shadcn%2Freact%400.3.1))
- **Note on Tailwind v4.3.x (latest 4.3.5, 2026-11-06; the repo pins 4.2.4):** Tailwind v4.3.3 (Jul 16 2026) introduced `@container-size`, `scrollbar-*`, `zoom-*`, `tab-*`, stacked `@variant` compound stacking, `--default()` in `@utility` defs, and `@apply` + CSS mixins (v4.3.1). v4.3.4 (2026-11-02) added **`@tailwindcss/turbopack`**, a Turbopack loader for Tailwind in Next.js — the direct replacement path for the `@tailwindcss/postcss` step when the repo eventually upgrades. v4.3.5 (2026-11-06) is fixes only (color-mix fallback, Windows worker crash). Behavioral changes to know: `m-0` generates `0` (not `calc`), achromatic colors no longer shift hue in `oklch`, CJK fonts use Noto Sans CJK. No breaking changes 4.2 → 4.3. The project pins `tailwindcss` at `4.2.4` so **none of this is usable yet** — do not upgrade without an explicit decision. Source: [v4.3.5 changelog](https://github.com/tailwindlabs/tailwindcss/blob/main/CHANGELOG.md), [v4.3.4](https://github.com/tailwindlabs/tailwindcss/releases/tag/v4.3.4), [v4.3 blog post](https://tailwindcss.com/blog/tailwindcss-v4-3), [upgrade guide (no breaking changes)](https://tailwindcss.com/docs/upgrade-guide).

```css
/* Example: CryptoDuels brand tokens */
/* Source: apps/web/app/tokens/base.css (hex) → apps/web/app/tokens/theme.css (@theme inline) */
@theme inline {
  --color-duel-accent: oklch(0.65 0.28 275);        /* primary brand violet */
  --color-duel-accent-dim: oklch(0.50 0.22 275);    /* hover / active state */
  --color-surface-void: oklch(0.08 0.02 275);       /* deepest background */
  --color-surface-card: oklch(0.12 0.03 275);       /* card base */
  --color-surface-glass: oklch(0.18 0.04 275 / 60%); /* glass overlay */
}
```

When a new design token is needed, create it in `base.css` under `:root` FIRST, then add the `@theme inline` alias in `theme.css`, then reference it via Tailwind utility or `var()`. Never define a color inline in a component.

### 7B. Vocabulary & Copy Rules
- **Domain:** "duelo", "duelos", "retador", "retado", "resultado" — NEVER "apuesta", "casino", "bote", "jackpot"
- **UI language:** Spanish (España, RAE). "Conectar cartera", "Confirmar duelo", "Retirar fondos"
- **No voseo:** "Conecta tu cartera" (NOT "Conectá tu cartera")
- **No title case:** "Crear duelo" (NOT "Crear Duelo")
- **Tone:** precise, confident, minimal — matches the Double-Bezel aesthetic

### 7C. Project Hard Rules (non-negotiable)
- No kicker/eyebrow/reset-label/micro-caps tag above an H1/H2 — delete on touch, except a real link with state at that slot (hero live-link). The 11px text floor is gate-enforced; the ban is not.
- `min-h-[100dvh]` for full-height sections — NEVER `h-screen` (iOS Safari fix)
- Phosphor Light icons ONLY — no Lucide, no FontAwesome, no mixing. Installed build is 2.1.10, so the no-suffix deprecation from Section 2 is already in effect: `*Icon` suffix in new files, match existing style when editing legacy imports.
- WCAG 2.2 mandatory: semantic HTML, ARIA where needed, focus rings on interactive elements, `prefers-reduced-motion` respected
- React Compiler active → NO manual `useMemo`/`useCallback`
- Server Components by default; `'use client'` only when necessary
- `BigInt` values serialized as `string` in JSON (on-chain amounts, balances)
- **Game animation exclusion from reduced-motion:** Game animations (`[data-game-animation]`) are EXCLUDED from the `prefers-reduced-motion` kill rule — they are core gameplay. Users who need full accommodation use `data-reduce-motion="true"` on `<html>`. Fuente: regla local, `apps/web/app/globals.css` (bloque `@media (prefers-reduced-motion: reduce)` con `:not([data-game-animation])`, más el override `[data-reduce-motion="true"]` y la regla de `[data-game-animation]`). Es una decisión de producto del repo, no una guía de librería: no lleva URL externa.

### 7D. Cross-References
- `taste-skill` — premium standards: what "expensive" looks and feels like, how to evaluate a design's quality tier
- `apple-experience` — motion physics: spring curves, haptic feedback patterns, transition choreography
- `security-hardening-app` — CSP headers, security headers, WCAG: premium design must be secure design
- `vercel-react-best-practices` — React 19.3.0 performance, React Compiler stable, ViewTransition patterns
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
- [ ] No banned fonts, icons, borders, shadows, layouts, motion patterns, or AI slop visuals from Section 2 are present
- [ ] No AI Slop patterns from Section 2A are present (no vanilla shadcn cards, no neutral-200 borders, no default spring physics, no gradient backgrounds, no 3D blobs, no neon glow)
- [ ] A Vibe Archetype and Layout Archetype from Section 3 were consciously selected and applied
- [ ] Saturated accent strategy applied (Section 3A): one bold hue on neutral ground, not everywhere
- [ ] All major cards and containers use the Double-Bezel nested architecture (outer shell + inner core)
- [ ] CTA buttons use the Button-in-Button trailing icon pattern where applicable
- [ ] Section padding is at minimum `py-24` — the layout breathes heavily
- [ ] All transitions use custom cubic-bezier curves — no `linear` or `ease-in-out`
- [ ] Scroll entry animations present — no element appears statically
- [ ] Kinetic typography applied to headings and state transitions (Section 5D)
- [ ] Layout collapses gracefully below `768px` to single-column with `w-full` and `px-4`
- [ ] All animations use only `transform` and `opacity` — no layout-triggering properties
- [ ] `backdrop-blur` only on fixed/sticky elements, never on scrolling content
- [ ] Semantic HTML correct: heading hierarchy, ARIA labels, logical sectioning (MX Architecture, Section 5.5)
- [ ] Motion imports from `motion/react`, not `framer-motion` (Section 5E)
- [ ] For route/page transitions, prefer `animateView` over hand-rolled FLIP (Section E.1) — `animateView` is now core, not Motion+
- [ ] Grid hover interactions use motion/react collision detection (slab method) — no manual `onPointerMove` tracking needed (Section E.2)
- [ ] Motion UI sections have MotionScore >= B — nothing at D or F (Section E.4)
- [ ] Motion version awareness — repo declares `motion ^14.8.0` (line 14), npm latest 14.14.0; never import `framer-motion` (Section 5E)
- [ ] Motion 14.x features used where they fit: `press` count/hold/repeat, `pinch` for touch zoom (14.11), `layout` `mass: "auto"` (14.13); no use of internals that 14.x may change
- [ ] No `motion-plus` imports anywhere (curtains/Carousel/Ticker are paid and not installed) — core motion/CSS reproductions only (Section E.3)
- [ ] Phosphor imports follow the installed build (2.1.10, no release since 2025-05-22): `*Icon` suffix in new files, no mixed styles within a file (Sections 2, 7C)
- [ ] Vercel WIG rows honored (Section 6.1): 44px mobile targets, inputs ≥16px, `tabular-nums` on every compared amount, safe-area inset on sticky bottom bars, oversized motion behind `prefers-reduced-motion`
- [ ] Landing-only GSAP hover asymmetry uses `easeReverse`, never deprecated `yoyoEase`; in-game hover stays on `motion/react` (Section 5B)
- [ ] Core route transitions prefer native `<Link transitionTypes>` / `<ViewTransition>` over `animateView` (Section E.1)
- [ ] Performance targets labeled honestly: Google thresholds vs. project-internal goals (Section 6)
- [ ] No hardcoded radius values — use shadcn radius tokens (Section 7A)
- [ ] No hardcoded color values — use OKLCH tokens (Section 7A)
- [ ] CryptoDuels rules honored: `min-h-[100dvh]`, no hex literals, Phosphor Light icons, WCAG 2.2, domain vocab (Section 7)
- [ ] Performance evaluated as design constraint: no blur on scroll, no GPU-heavy effects on mobile (Section 6)
- [ ] Web3 UX: progressive disclosure of wallet complexity, live on-chain data in hero, no seed phrase screens (Section 6.5)
- [ ] No deprecated Next.js directives: `experimental.useCache` → `cacheComponents`, no `dynamicIO`/`edgeRuntime` in config (Section 6)
- [ ] TanStack Query prefetching uses `queryClient.prefetchQuery()` / `queryClient.fetchQuery()` / `queryClient.ensureQueryData()` — there is no `queryClient.query()` (Section 6)
- [ ] The overall impression reads as "$150k agency build", not "template with nice fonts"
