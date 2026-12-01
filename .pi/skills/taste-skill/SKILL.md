---
name: design-taste-frontend
version: 1.1
description: Senior UI/UX Engineer. Architect digital interfaces overriding default LLM biases. Enforces metric-based rules, strict component architecture, CSS hardware acceleration, and balanced design engineering.
scope: frontend
auto_invoke:
  - "Use when relevant: Senior UI/UX Engineer"
---

> Verificado: 2026-11-24. Nov 24 2026 delta: +WIG actualizado (último commit 2026-10-05, PR #29 — https://github.com/vercel-labs/web-interface-guidelines/commits/main): mínimo de tiempo visible para spinner/skeleton (~300–500 ms), supresión de rubber-band en desktop (`overscroll-behavior: none` en `pointer: fine`) y `transition: all` como regla explícita (secciones 3 y 3b). +Ancla de estándar W3C/DTCG Design Tokens (published stable Community Group Report, Technical Reports 2025.10 — https://www.designtokens.org/tr/drafts/) para la regla "colors only in tokens". Drift corregido: URL canónica de `animateView` (https://motion.dev/docs/animate-view, sin underscore). Motion 14.14.0 (2026-11-13) y GSAP 3.15.1 siguen siendo el estado estable; CWV umbrales sin cambio (https://web.dev/articles/vitals). Nov 17 2026 delta: +Motion 14.11.0 pinch/rotate multitouch (14.11.1 snap de rotación por velocity + transform origin configurable), 14.12.0 `spring` `visualDuration`/`bounce` respetan `velocity`, 14.13.0 `layout` conserva la velocity del spring + `mass: "auto"` (masa relativa al tamaño), 14.14.0 exports internos para Motion UI + fix blink de hydration en `LazyMotion` (https://github.com/motiondivision/motion/blob/main/CHANGELOG.md). +Tailwind 4.3.5 (2026-11-06): canonicalization más rápida con muchos variant values, fixes de `color-mix()` sin método de interpolación y de `@tailwindcss/oxide-wasm32-wasi`; 4.3.4 añade `@tailwindcss/turbopack` (loader oficial para Next.js) y canonicaliza variantes de breakpoint arbitrarias (`max-[64rem]:` → `max-lg:`) (https://github.com/tailwindlabs/tailwindcss/releases/tag/v4.3.5, https://github.com/tailwindlabs/tailwindcss/releases/tag/v4.3.4). +GSAP 3.15.1 es el último estable; `4.0.0-beta.4` es prerelease y NO se adopta (https://registry.npmjs.org/gsap). +WIG mobile/números confirmados: `tabular-nums` para comparaciones, `touch-action: manipulation`, `<input>` ≥16px en móvil, `safe-area` insets, `overscroll-behavior: contain` en modales/drawers, `color-scheme` en `<html>` (https://vercel.com/design/guidelines). Nov 2026 delta: +Motion 14.5.0 scopeMotion/useScopeMotion (scope animations/gestures to subtree), 14.6.0 Reorder keyboard accessibility, 14.7.0 transition.out / useScroll returns / spring overdamped fix, 14.8.0 transition mixer, 14.9.0 Reorder keyboard improvements, 14.10.0 press gestures / Reorder Home-End / drag getProps (https://motion.dev/changelog). Oct 2026 delta: +ARIA 1.3 ED `nameFrom` unification + ARIANotifyMixin (Rule 8, Sep 29), +WIG refresh autoplay/media/gestures rules (Motion §4, Sep 29), +Motion 13.4.6 noted como último de la línea 13.4.x (Sep 25; última versión 14.14.0 — https://motion.dev/changelog). Sep 2026 delta: +Tailwind 4.3.3 CSS nesting sin Lightning CSS (v4.3.3), @container-size, scrollbar-/zoom-/tab- utilities (v4.3.x), +Phosphor *Icon suffix obligatorio desde v2.1.8 (v2.1.10 en lockfile), +GSAP 3.15.0 easeReverse reemplaza yoyoEase (2026-04-13), +Tailwind logical props: start-/end-* → inset-s-*/inset-e-* (v4.2+). +Motion+ 2.12.0 curtains/useCurtains (https://motion.dev/changelog), +Motion UI 0.0.2 Toast stack (https://motion.dev/changelog), +Next `<Link transitionTypes>` >=16.2.0 con React `<ViewTransition>` (https://nextjs.org/docs/app/api-reference/components/link). Next 16.3.6 (22 Sep 2026): security fix GHSA-vcvr-r3jv-pc5j — RCE in `next/og` ImageResponse (https://github.com/vercel/next.js/releases/tag/v16.3.6). 16.3.7 (29 Sep 2026) — superseded by 16.3.8 (30 Sep 2026, latest). CWV: umbrales Google corregidos a 2.5s/200ms/0.1 — 2.0s es stretch goal interno, no umbral Google (https://web.dev/articles/vitals). Principios de diseno evergreen + deltas 2026 (INP ranking, View Transitions API, content-visibility, Compound/Slot pattern, animateView core, Motion+ Carousel/Ticker, collision detection, Geist Pixel, Motion UI + MotionScore). Q2 deep refresh: motion token system semántico, spacing 8pt/4pt grid, focus rings WCAG 2.2, dark surface elevation, tinted neutrals, anti-patterns ampliados. Q3 Tailwind v4.2-v4.3: logical props, @container-size, scroll/zoom/tab utilities, @variant stacking, canonicalization passthrough, mauve/olive/mist/taupe palettes. Q4 Tailwind 4.3.x patch stability. Jul 2026: +@apply+CSS mixins (v4.3.1), +forced-color-adjust (Windows High Contrast), +Motion UI (Jul 23) + MotionScore performance grading, +CSS nesting without Lightning CSS (v4.3.3), +achromatic OKLCH fix (v4.3.3), +CJK platform fonts (v4.3.3). Aug 2026: shadcn/ui v4.13 (Base UI default → Radix compatibility note), +icon migration lucide→phosphor (v4.14), +registries via package.json (v4.16), +shadcn/ui v4.16.2 fuzzy matching ampliado en searchRegistries (Aug 6), +@shadcn/react@0.3.0 new ``Questionnaire`` primitive for multi-step questions (Aug 5). shadcn/ui v4.15 public addRegistryItems API (Jul 25), v4.17 SOCKS proxy (Aug 11), v4.18 merge registries (Aug 13), v4.19 private repo + migrate base-color (Aug 21). Motion 13.x: @emotion/is-prop-valid removed (13.0, Aug 5), Reorder multidimensional+RTL+auto-axis (13.1, Aug 10), AnimatePresence React 19 strict mode fix (13.1.1, Aug 18). Sep 2026 v13.4.x: 13.4.0 AnimateView on React 19.3+ ViewTransition, 13.4.1 SVG animate→style attribute, 13.4.2 Reorder fix + easing names no longer throw, 13.4.3 Suspense memoized replay, 13.4.4 scroll 44% smaller/useScroll 33% smaller/scroll callbacks 50% faster/AnimatePresence reentry fix/drag pointerend fix — ScrollTimeline JS callback support REMOVED (https://motion.dev/changelog). Sep 2026 v13.4.6 último de la línea 13.4.x (Sep 25); última versión 14.14.0 (2026-11-13; ver https://motion.dev/changelog). 14.x stable — no breaking changes since 14.0.0. +Next.js 16.4.x (latest estable 16.4.6; proyecto pin 16.4.5 — https://registry.npmjs.org/next). +Next.js 16.5.0 canary (Partial Prefetching, Cached Navigation — https://github.com/vercel/next.js/releases/tag/v16.5.0-canary.19). +shadcn 4.22.1 (Zod 4 — https://github.com/shadcn-ui/ui/releases/tag/shadcn%404.22.1). check changelog for patch details (https://motion.dev/changelog). Aug 2026: Web3 gaming 2026 trends (play-and-earn, AAA studios entering, dark-mode default, minimalism, gamification), Core Web Vitals as conversion factor (see §5 — numeric deltas not cited from primary sources, treat directionally), Apple Design 2025 (Liquid Glass refinements, SF Symbols 7 dynamic icon properties), Apple Accessibility 2026 (5 domains, Assistive Access), shadcn/ui typeset for typography, design token system unified via @theme + typeset, PWA principles (instant loading, offline fallback, push notifications).

# High-Agency Frontend Skill

## 1. ACTIVE BASELINE CONFIGURATION
* DESIGN_VARIANCE: 8 (1=Perfect Symmetry, 10=Artsy Chaos)
* MOTION_INTENSITY: 6 (1=Static/No movement, 10=Cinematic/Magic Physics)
* VISUAL_DENSITY: 4 (1=Art Gallery/Airy, 10=Pilot Cockpit/Packed Data)

**AI Instruction:** The standard baseline for all generations is strictly set to these values (8, 6, 4). Do not ask the user to edit this file. Otherwise, ALWAYS listen to the user: adapt these values dynamically based on what they explicitly request in their chat prompts. Use these baseline (or user-overridden) values as your global variables to drive the specific logic in Sections 3 through 7.

## 2. DEFAULT ARCHITECTURE & CONVENTIONS
Unless the user explicitly specifies a different stack, adhere to these structural constraints to maintain consistency:

* **DEPENDENCY VERIFICATION [MANDATORY]:** Before importing ANY 3rd party library (e.g. `motion` (formerly `framer-motion`), `lucide-react`, `zustand`), you MUST check `package.json`. If the package is missing, you MUST output the installation command (e.g. `npm install package-name`) before providing the code. **Never** assume a library exists.
* **Framework & Interactivity:** React or Next.js. Default to Server Components (`RSC`).
    * **RSC SAFETY:** Global state works ONLY in Client Components. In Next.js, wrap providers in a `"use client"` component.
    * **INTERACTIVITY ISOLATION:** If Sections 4 or 7 (Motion/Liquid Glass) are active, the specific interactive UI component MUST be extracted as an isolated leaf component with `'use client'` at the very top. Server Components must exclusively render static layouts.
* **State Management:** Use local `useState`/`useReducer` for isolated UI. Use global state strictly for deep prop-drilling avoidance.
    * **COMPOUND/SLOT PATTERN [2026 STANDARD]:** For multi-part components (Tabs, Accordion, Dialog, Select, Menu), default to **Compound Components + Slot Pattern** sharing implicit state via Context (Radix/shadcn convention). This kills "prop soup" — instead of `<Tabs items={[...]} renderItem={...} renderActive={...} />`, expose `<Tabs><Tabs.List><Tabs.Trigger/></Tabs.List><Tabs.Panel/></Tabs>`. Memoize the context value or split contexts to avoid render storms.
    * **REACT COMPILER NOTE:** If React Compiler is active in the project, do NOT manually wrap components in `React.memo`, `useMemo`, or `useCallback` — the compiler handles memoization. Manual memoization can cause double-work or break Rules of React.
* **Styling Policy:** Use Tailwind CSS (v3/v4) for 90% of styling.
    * **TAILWIND VERSION LOCK:** Project pins `tailwindcss` at `4.2.4` AND uses `@tailwindcss/postcss: "^4.3.5"` (último estable 4.3.5, 2026-11-06 — https://github.com/tailwindlabs/tailwindcss/releases/tag/v4.3.5). Verify exact version in `package.json` before using v4.3-specific features (CSS nesting without Lightning CSS, canonicalization auto-migration, hex case-insensitive canonicalization, `0` for zero spacing, `var(--spacing)` instead of `calc(*1)`). Never assume all v4.3 features are available if only `tailwindcss@4.2.4` is installed. Desde 4.3.4 existe `@tailwindcss/turbopack` (loader oficial para Next.js): el proyecto usa PostCSS, así que no lo cambies sin ADR ([v4.3.4](https://github.com/tailwindlabs/tailwindcss/releases/tag/v4.3.4)).
    * **T4 CONFIG GUARD:** For v4, do NOT use `tailwindcss` plugin in `postcss.config.js`. Use `@tailwindcss/postcss` or the Vite plugin.
     * **@APPLY + CSS MIXINS (v4.3.1+):** `@apply` now supports CSS mixin definitions ([v4.3.1 release](https://github.com/tailwindlabs/tailwindcss/releases/tag/v4.3.1)). Useful for deriving custom UI components from Tailwind base styles.
      * **SHADCN/UI VERSION EVOLUTION [CRITICAL]:**
        * v4.13.0 (Jul 3 2026): **Base UI now default primitive** instead of Radix UI ([v4.13.0 release](https://github.com/shadcn-ui/ui/releases/tag/shadcn%404.13.0)). Focus management, ARIA roles, and keyboard behavior may differ. CryptoDuels pins `radix-ui@^1.8.1` — manually swap Base UI imports to Radix when adding components via `npx shadcn@latest add`. See `tailwind-v4-shadcn` skill.
        * v4.14.0: **icon migration support** (`npx shadcn@latest update-icons`) supports lucide→phosphor swaps ([v4.14.0 release](https://github.com/shadcn-ui/ui/releases/tag/shadcn%404.14.0)). CryptoDuels uses `@phosphor-icons/react` — run `npx shadcn update-icons --from lucide --to @phosphor-icons/react` after upgrades.
        * v4.15.0 (Jul 25 2026): **Public `addRegistryItems` API** for installing registry items programmatically without invoking the CLI ([v4.15.0 release](https://github.com/shadcn-ui/ui/releases/tag/shadcn%404.15.0)). Useful for automated component installs in CI/CD or scaffolding scripts.
        * v4.16.0: **registries in package.json** — project-level shadcn config via package.json ([v4.16.0 release](https://github.com/shadcn-ui/ui/releases/tag/shadcn%404.16.0)).
* **@THEME + TYPESET (v4 design system):** shadcn/ui v4 pairs with Tailwind v4's `@theme` directive for unified design tokens. Use `typeset` primitive for consistent typography scale (`text-prose-*`, `text-balance`, `text-pretty`). All typography tokens flow from `@theme` → shadcn → components. Source: [shadcn/ui docs](https://ui.shadcn.com/docs/components/typeset). **Ancla de estándar:** el formato de design tokens (DTCG `design-tokens.json`) es un published stable Community Group Report W3C — Technical Reports 2025.10, respaldado por Adobe/Figma/Google (fuente: https://www.designtokens.org/tr/drafts/). La sección 7 ("colors only in tokens", zero hex literals) es la implementación práctica de ese estándar en CryptoDuels: cada color que use un componente debe existir como token en `@theme`, nunca como literal.
        * v4.17.0 (Aug 11 2026): **SOCKS4/SOCKS5 proxy support** via `ALL_PROXY` env var (curl convention) for registry HTTP stack ([v4.17.0 release](https://github.com/shadcn-ui/ui/releases/tag/shadcn%404.17.0)).
        * v4.18.0 (Aug 13 2026): **Merge registries from package.json and components.json** - dual-source config resolution ([v4.18.0 release](https://github.com/shadcn-ui/ui/releases/tag/shadcn%404.18.0)).
        * v4.19.0 (Aug 21 2026): **Private repository support** in GitHub registries via GH_TOKEN or GitHub CLI credentials ([v4.19.0 release](https://github.com/shadcn-ui/ui/releases/tag/shadcn%404.19.0)). Also: **`npx shadcn migrate base-color`** to switch a project's base color ([#11248](https://github.com/shadcn-ui/ui/pull/11248)).
        * v4.20.0 (Sep 2 2026): **`npx shadcn migrate cn`** replaces `clsx` + `tailwind-merge` + `cnfast` with the new `cn` package for Tailwind v4 ([v4.20.0 release](https://github.com/shadcn-ui/ui/releases/tag/shadcn%404.20.0)). CryptoDuels currently uses `clsx@^2.1.0` + `tailwind-merge@^3.6.0` — migration available but NOT yet applied. Tailwind pinned at `4.2.4` (project pin), so verify `cn` compatibility before running. **v4.20.1** (Sep 2 2026) fixes leading-comment preservation in the same migration ([v4.20.1 release](https://github.com/shadcn-ui/ui/releases/tag/shadcn%404.20.1)).
        * v4.21.0 (Sep 4 2026): `init` now generates `export { cn } from "cn"` in `lib/utils`; registry components import `cn` from the `cn` package instead of the local utility. `twMerge` is internal to `cn`. New installs get this automatically; existing projects migrating via `migrate cn` get the same wiring ([v4.21.0 release](https://github.com/shadcn-ui/ui/releases/tag/shadcn%404.21.0)).
     * **LOGICAL PROPS (v4.2+):** `start-*` and `end-*` [deprecated](https://github.com/tailwindlabs/tailwindcss/pull/19613) in favor of `inset-s-*` and `inset-e-*`. Use `pbs-*`/`pbe-*`/`mbs-*`/`mbe-*`/`inline-*`/`block-*` for logical padding/margin/block-axis positioning ([#19601](https://github.com/tailwindlabs/tailwindcss/pull/19601)).
    * **@CONTAINER-SIZE (v4.3+):** New `@container-size` utility enables container query breakpoints ([#18901](https://github.com/tailwindlabs/tailwindcss/pull/18901)).
    * **SCROLL-/ZOOM-/TAB- (v4.3+):** New utility families: `scrollbar-width`, `scrollbar-thumb-*`, `scrollbar-track-*`, `scrollbar-gutter-*` ([#19981](https://github.com/tailwindlabs/tailwindcss/pull/20018)), `zoom-*` ([#20020](https://github.com/tailwindlabs/tailwindcss/pull/20020)), `tab-*` for tab panel styling ([#20022](https://github.com/tailwindlabs/tailwindcss/pull/20022)).
    * **@VARIANT STACKING (v4.3+):** `@variant` supports stacked/compound variants ([#19996](https://github.com/tailwindlabs/tailwindcss/pull/19996)).
    * **CANONICALIZATION (v4.3.x):** Auto-migration of deprecated syntax -- verify output after CSS updates ([#19842](https://github.com/tailwindlabs/tailwindcss/pull/19842), [#19849](https://github.com/tailwindlabs/tailwindcss/pull/19849)). In 4.3.3: hex colors canonicalized case-insensitively, `0` generated instead of `calc(var(--spacing) * 0)` for spacing utilities, and `var(--spacing)` instead of `calc(var(--spacing) * 1)` ([#20196](https://github.com/tailwindlabs/tailwindcss/pull/20196), [#20298](https://github.com/tailwindlabs/tailwindcss/pull/20298)).
    * **CSS NESTING WITHOUT LIGHTNING CSS (4.3.3+):** CSS nesting is now handled even when Lightning CSS isn't running, such as in `@tailwindcss/browser` and Tailwind Play ([#20124](https://github.com/tailwindlabs/tailwindcss/pull/20124)).
* **ANTI-EMOJI POLICY [CRITICAL]:** NEVER use emojis in code, markup, text content, or alt text. Replace symbols with high-quality icons (Radix, Phosphor) or clean SVG primitives. Emojis are BANNED.
* **Responsiveness & Spacing:**
  * Standardize breakpoints (`sm`, `md`, `lg`, `xl`).
  * Contain page layouts using `max-w-[1400px] mx-auto` or `max-w-7xl`.
  * **Viewport Stability [CRITICAL]:** NEVER use `h-screen` for full-height Hero sections. ALWAYS use `min-h-[100dvh]` to prevent catastrophic layout jumping on mobile browsers (iOS Safari).
  * **Grid over Flex-Math:** NEVER use complex flexbox percentage math (`w-[calc(33%-1rem)]`). ALWAYS use CSS Grid (`grid grid-cols-1 md:grid-cols-3 gap-6`) for reliable structures.
* **Icons:** You MUST use exactly `@phosphor-icons/react` or `@radix-ui/react-icons` as the import paths (check installed version). Standardize `strokeWidth` globally (e.g., exclusively use `1.5` or `2.0`). Apple's SF Symbols 7 (2025, WWDC) introduces dynamic icon properties (color, weight variants per context) -- while CryptoDuels uses Phosphor, the design principle applies: icons should adapt to context (color in active states, weight in focus/hover). (fuente: https://developer.apple.com/sf-symbols/)
    * **PHOSPHOR SUFFIX RULE [CRITICAL, v2.1.8+]:** Suffix-less component exports (`ArrowRight`, `ShieldCheck`, `CoinVertical`) are deprecated since `@phosphor-icons/react` v2.1.8 — import the `*Icon` form (`ArrowRightIcon`, `ShieldCheckIcon`, `CoinVerticalIcon`) (fuente: https://github.com/phosphor-icons/react/releases/tag/v2.1.8). CryptoDuels pins spec `^2.1.0` and `pnpm-lock.yaml` resolves **2.1.10**, the latest published (2025-05-22; sin releases nuevas en ~18 meses, biblioteca estable — https://registry.npmjs.org/@phosphor-icons%2Freact), so the deprecation is already live. Existing suffix-less imports across `apps/web/src/**` (including the `@phosphor-icons/react/dist/ssr` subpath used in RSC) are migration debt: new code MUST use `*Icon`; convert old imports opportunistically when a file is touched, never in a mass rewrite. The Phosphor equivalent of `strokeWidth` is `weight` — CryptoDuels standardizes `weight="light"` on all icon instances (apps/web convention, verified in codebase).


## 3. DESIGN ENGINEERING DIRECTIVES (Bias Correction)
LLMs have statistical biases toward specific UI cliché patterns. Proactively construct premium interfaces using these engineered rules:

**Rule 1: Deterministic Typography**
* **Display/Headlines:** Default to `text-4xl md:text-6xl tracking-tighter leading-none`.
    * **ANTI-SLOP:** Discourage `Inter` for "Premium" or "Creative" vibes. Force unique character using `Geist`, `Outfit`, `Cabinet Grotesk`, or `Satoshi`.
    * **TECHNICAL UI RULE:** Serif fonts are strictly BANNED for Dashboard/Software UIs. For these contexts, use exclusively high-end Sans-Serif pairings (`Geist` + `Geist Mono` or `Satoshi` + `JetBrains Mono`).
    * **OPENTYPE (Tailwind v4.2+):** Use `font-features-*` utilities for fine-grained OpenType control — e.g., `font-features-liga font-features-kern` ([#19623](https://github.com/tailwindlabs/tailwindcss/pull/19623)). Supersedes raw `font-feature-settings` CSS. Also `font-variation-settings-*` for variable font axes.
    * **TYPE SCALE RHYTHM:** line-height values MUST be divisible by 4 (e.g., 20px, 24px, 28px, 32px). A 4pt baseline grid for typography ensures consistent vertical rhythm. Avoid fractional `leading-[1.37]` — snap to tokens.
    * **TABULAR NUMS:** todo número que se compare en vertical (USDC en tablas de duelos, leaderboards, balances, odds, contadores de premio) usa `tabular-nums` o `font-mono`. Sin eso los dígitos cambian de ancho al actualizarse en vivo y la columna baila en cada frame (fuente: https://vercel.com/design/guidelines).
* **Body/Paragraphs:** Default to `text-base leading-relaxed max-w-[65ch]`. Use `text-[var(--color-muted-foreground)]` — never `text-gray-600` directly.

**Rule 2: Color Calibration**
* **Constraint:** Max 1 Accent Color. Saturation < 80%.
* **THE LILA BAN:** The "AI Purple/Blue" aesthetic is strictly BANNED. No purple button glows, no neon gradients. Use absolute neutral bases (Zinc/Slate) with high-contrast, singular accents (e.g. Emerald, Electric Blue, or Deep Rose).
* **COLOR CONSISTENCY:** Stick to one palette for the entire output. Do not fluctuate between warm and cool grays within the same project.
* **TINTED NEUTRALS (premium signal):** Brand hue runs THROUGH the design — not on top. Every surface, shadow, border, and muted-text color carries a trace of the brand temperature. A shadow in a warm-accent UI is `rgba(255,190,80,0.06)`, not `rgba(0,0,0,0.12)`. The test: "does removing the accent color make all surfaces look like flat gray?" If yes, the system is assembled, not designed.
* **4-SURFACE DARK ELEVATION (CryptoDuels dark-first):** Minimum four visual levels required:
  1. `--background` — darkest base canvas
  2. `--card` — primary elevated surface (cards, panels, sidebar)
  3. `--popover` or `--card-muted` — secondary elevation (nested cards, hover state)
  4. `--overlay` — modals, tooltips, dropdowns (lightest)
  Each level must be visually distinct — avoid two identical hex values. CryptoDuels is dark-first; light mode is secondary.
  * **NEW OKLCH PALETTES (v4.2+):** `mauve`, `olive`, `mist`, `taupe` color palettes -- designed for tinted neutral systems, OKLCH-based ([#19627](https://github.com/tailwindlabs/tailwindcss/pull/19627)).

**Rule 3: Layout Diversification**
* **ANTI-CENTER BIAS:** Centered Hero/H1 sections are strictly BANNED when `LAYOUT_VARIANCE > 4`. Force "Split Screen" (50/50), "Left Aligned content/Right Aligned asset", or "Asymmetric White-space" structures.

**Rule 4: Materiality, Shadows, and "Anti-Card Overuse"**
* **DASHBOARD HARDENING:** For `VISUAL_DENSITY > 7`, generic card containers are strictly BANNED. Use logic-grouping via `border-t`, `divide-y`, or purely negative space. Data metrics should breathe without being boxed in unless elevation (z-index) is functionally required.
* **Execution:** Use cards ONLY when elevation communicates hierarchy. When a shadow is used, tint it to the background hue.

**Rule 5: Interactive UI States**
* **Mandatory Generation:** LLMs naturally generate "static" successful states. You MUST implement full interaction cycles:
  * **Loading:** Skeletal loaders matching layout sizes (avoid generic circular spinners). **MÍNIMO DE TIEMPO VISIBLE (WIG):** si un spinner/skeleton puede aparecer y desaparecer en un parpadeo, añade ~150–300 ms de show-delay y ~300–500 ms de tiempo visible mínimo para evitar el flicker en respuestas rápidas; `<Suspense>` de React lo hace automáticamente (fuente: https://github.com/vercel-labs/web-interface-guidelines).
  * **Empty States:** Beautifully composed empty states indicating how to populate data.
  * **Error States:** Clear, inline error reporting (e.g., forms).
  * **Tactile Feedback:** On `:active`, use `-translate-y-[1px]` or `scale-[0.98]` to simulate a physical push indicating success/action.
  * **INP BUDGET (2026 ranking signal):** Every interaction MUST visually respond within **200ms** (Google CWV "Good" threshold; equal-weight ranking signal alongside LCP/CLS). If real work takes longer, render an immediate optimistic state (skeleton, spinner, disabled button with tactile press) on the same frame and defer the heavy work. NEVER block the main thread on click — break long tasks with `scheduler.yield()` (or `requestIdleCallback`) so the paint lands inside the budget.

**Rule 6: Data & Form Patterns**
* **Forms:** Label MUST sit above input. Helper text is optional but should exist in markup. Error text below input. Use a standard `gap-2` for input blocks.

**Rule 7: Spacing System (8pt/4pt Grid)**
* **Primary unit: 8px.** All layout spacing (margins, gaps, padding between sections) MUST be multiples of 8: `8, 16, 24, 32, 40, 48, 64, 80, 96`.
* **Half-step: 4px.** Icons, inline elements, tight internal padding only (`gap-1`, `p-1`). Not for layout-level spacing.
* **BANNED:** ad-hoc values like `p-[11px]`, `gap-[14px]`, `mt-[7px]`. If you need a value not in the 8pt/4pt scale, it is almost certainly wrong — reconsider the design, not the unit.
* **Tailwind mapping:** `gap-2=8px`, `gap-3=12px` (half-step OK for icons), `gap-4=16px`, `gap-6=24px`, `gap-8=32px`, `p-8=32px`, `p-10=40px`, `p-12=48px`.

**Rule 8: Focus Rings (WCAG 2.2 + Brand)**
* **Spec:** `outline: 2px solid var(--ring)` + `outline-offset: 2px`. The ring color must have ≥3:1 contrast against the page background.
* **Mobile target size:** minimum 44x44px touch target (WCAG 2.2 Success Criterion 2.5.8). Use `min-h-11 min-w-11` if the visual element is smaller — add `padding` to expand the hit area.
* **MOBILE INPUT + TOUCH (WIG):** `<input>` a ≥16px en móvil (por debajo, iOS Safari hace auto-zoom al enfocar — `text-base` además del token); `touch-action: manipulation` en controles para matar el double-tap zoom; `-webkit-tap-highlight-color` alineado con el diseño (nunca el flash azul por defecto); respetar los safe-area insets del notch (`pb-[env(safe-area-inset-bottom)]`, no un padding fijo); `overscroll-behavior: contain` en modales y drawers para que el scroll no se propague al body; **supresión de rubber-band en desktop:** `overscroll-behavior: none` en `<html>` dentro de `@media (pointer: fine)` — en dispositivos coarse-pointer se mantiene el default para no matar el pull-to-refresh de móvil (fuente: https://github.com/vercel-labs/web-interface-guidelines); `color-scheme: dark` en `<html>` para que scrollbars y controles nativos sigan el tema oscuro (fuente: https://vercel.com/design/guidelines).
* **Tailwind:** Prefer `focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--background)]`. Use `focus-visible:` not `focus:` to avoid ring-on-click on mouse users.
* **ARIA 1.3 ED (2026-08-29):** `nameFrom` unification (previously `aria-label`, `aria-labelledby`, and `content` had separate resolution rules — now unified under a single resolution algorithm) and ARIANotifyMixin (new pattern for notifying assistive tech about content changes). These supersede older ARIA 1.2 name resolution heuristics. For CryptoDuels: ensure all interactive game elements have explicit `aria-label` or `aria-labelledby` rather than relying on content-based naming. (fuente: https://w3c.github.io/aria/)
* **NEVER** do `outline-none` without providing an alternative ring. Removing focus entirely is a WCAG failure and a blocking bug.

## 3b. MOTION TOKEN SYSTEM (Semantic, Not Generic)

Every motion decision is named by INTENT, not by shape. Codify in `globals.css` or a `motion-tokens.ts` and consume everywhere.

```ts
// motion-tokens.ts — source of truth for CryptoDuels
export const motionTokens = {
  easing: {
    respond:  [0.00, 0.00, 0.20, 1.00] as const, // UI elements arriving fast, landing soft (ease-out)
    exit:     [0.40, 0.00, 1.00, 1.00] as const, // elements leaving -- accelerate out (ease-in)
    announce: [0.34, 1.56, 0.64, 1.00] as const, // overshoot spring -- toasts, badges, CTAs
    snap:     [0.12, 0.00, 0.08, 1.00] as const, // instant, minimal -- toggles, checkboxes
  },
  duration: {
    fast:     150,  // high-freq: hover states, toggles, button press -- stay out of the way
    normal:   250,  // standard UI: dropdowns, tabs, cards
    slow:     400,  // significant changes: panels, modals opening
    dramatic: 600,  // milestone / first-run / celebration only
  },
} as const;
```

* **ANTI-PATTERN:** `transition: all 0.2s` or `transition-duration: 300ms` with no easing specified = BANNED — WIG lo fija como regla explícita: lista únicamente las propiedades que vas a animar (típicamente `opacity`, `transform`); `all` puede animar propiedades de layout por accidente y produce jank (fuente: https://github.com/vercel-labs/web-interface-guidelines). Always name the curve + property explicitly: `transition-property: transform, opacity; transition-timing-function: cubic-bezier(0,0,0.2,1); transition-duration: 250ms`.
* **High-frequency interactions** (hover, press, toggle): MUST use `fast` (150ms). 250ms+ on a button hover is perceivable lag -- users trigger it dozens of times per session.
* **Framer Motion spring spec** remains preferred for physics-driven UI: `{ type: "spring", stiffness: 100, damping: 20 }`. Combine with `motionTokens.easing.respond` for CSS-only fallbacks.
* **Motion 13.0.0 BREAKING CHANGE (Aug 5 2026):** `@emotion/is-prop-valid` dependency removed. For custom props in motion components, wrap with `<MotionConfig isValidProp={isPropValid}>` from `@emotion/is-prop-valid` ([Motion 13.0 changelog](https://motion.dev/changelog)).

## 3c. WEB3 GAMING DESIGN TRENDS 2026

CryptoDuels operates in a shifting landscape. Design decisions must reflect these market realities:

* **Play-and-earn replaces play-to-earn:** 2026 saw the industry pivot from pure reward-driven engagement to sustainable play-first models with token integration. UI should emphasize gameplay value over "earnings dashboards." Money flows are secondary -- the game is the product.
* **AAA studios entering Web3 gaming:** Ubisoft, Square Enix, and others are building on-chain games. Expect higher production values, cinematic presentation, and polished UX as the new baseline. CryptoDuels must match this quality bar.
* **Dark mode as default:** 78% of gaming platforms shipped dark-first in 2026. CryptoDuels is already dark-first -- maintain this. Light mode is secondary and must not be the primary design target.
* **Minimalism with interactive depth:** Flat, clutter-free layouts with rich micro-interactions. Data should be sparse but meaningful. Avoid dashboard overload -- use progressive disclosure (show basics, reveal detail on interaction).
* **Gamification of non-game screens:** Even lobby, wallet, and settings screens should feel game-like. Micro-animations on state changes, celebratory feedback on achievements, and visual progress indicators.
* **Mobile-first is non-negotiable:** Majority of Web3 gaming traffic is mobile. Design for 375px viewport first, then scale up. Touch targets minimum 44x44px. One-thumb navigation zones.
* **AI-powered design personalization:** 2026 trend -- adaptive UI that adjusts layout density, color contrast, and interaction complexity based on player behavior patterns. Not required now, but architect components to support future personalization layers.

## 4. CREATIVE PROACTIVITY (Anti-Slop Implementation)
To actively combat generic AI designs, systematically implement these high-end coding concepts as your baseline:
* **"Liquid Glass" Refraction:** When glassmorphism is needed, go beyond `backdrop-blur`. Add a 1px inner border (`border-white/10`) and a subtle inner shadow (`shadow-[inset_0_1px_0_rgba(255,255,255,0.1)]`) to simulate physical edge refraction. **Apple Design 2025 refinements:** Liquid Glass introduced in iOS 26 / macOS 26 adds contextual tinting, depth-aware refraction, and dynamic material responses. For web, approximate with layered `backdrop-filter` + animated gradient overlays that shift with scroll position. Source: [Apple Developer](https://developer.apple.com).
* **Magnetic Micro-physics (If MOTION_INTENSITY > 5):** Implement buttons that pull slightly toward the mouse cursor. **CRITICAL:** NEVER use React `useState` for magnetic hover or continuous animations. Use EXCLUSIVELY Framer Motion's `useMotionValue` and `useTransform` outside the React render cycle to prevent performance collapse on mobile.
* **Perpetual Micro-Interactions:** When `MOTION_INTENSITY > 5`, embed continuous, infinite micro-animations (Pulse, Typewriter, Float, Shimmer, Carousel) in standard components (avatars, status dots, backgrounds). Apply premium Spring Physics (`type: "spring", stiffness: 100, damping: 20`) to all interactive elements--no linear easing.
 * **Vercel WIG refresh (2026-08-18):** New rules on autoplay/media (require user gesture before autoplaying content with sound) and gestures (require explicit user intent for gesture-based actions). Critical for CryptoDuels game UI: any sound-playing animations (coin flip, dice) MUST be triggered by explicit user interaction, not autoplay. (fuente: https://github.com/vercel-labs/web-interface-guidelines/commit/51af38ae05cb72533cd591a1fd46325a8903baa0)
 * **Motion+ Carousel (Nov 2025 +6kb):** Infinite loops, smart pagination, `wheelSwipe` gesture for data streams. Use for live leaderboard feeds, ticker price bars, auto-scrolling duel feeds. (fuente: https://motion.dev/magazine/introducing-the-motion-carousel)
 * **Motion+ Ticker (Jun 2025):** Infinite-scroll ticker with its own engine. Use for USDC/RON price bars, live duel feeds, real-time odds. Prefer over CSS marquee for data-driven horizontal strips. (fuente: https://motion.dev/magazine/building-the-ultimate-ticker)
 * **Collision Detection for Hover [2026]:** Slab method — fixes tunnelling in hover detection. Use for interactive grids (game selection, tier cards) where hover detection was unreliable with overlapping elements. (fuente: https://motion.dev/magazine/collision-detection-in-hover-detection)
 * **Motion+ Reorder [13.1, Aug 10]:** Multidimensional reorder, automatic axis detection, and RTL support. Use for game leaderboards, draggable tier cards, and sortable duel queues where direction-aware reordering matters. (fuente: https://motion.dev/changelog)
 * **Motion UI [Jul 23 2026]:** Production-ready animated sections for React, performance-graded with MotionScore. All sections authored against shadcn semantic tokens (`bg-background`, `--primary`). Install via `npx shadcn@latest add @motion/hero-parallax-layers`. Includes `motion.theme.ts` with five named transitions (`snap`, `ui`, `gentle`, `lively`, `ambient`) -- edit one file, every section retunes. Set `reducedMotion: "calm"` for accessible fallback. AI Kit / MCP integration for agent-sourced code. **Motion UI 0.0.2 (Aug 13 2026):** adds **Toast stack** — notifications collapse into a staggered pile driven by one shared spring, distributed through the shadcn `@motion/*` registries (fuente: https://motion.dev/changelog). CryptoDuels: global toast convention stays Sileo (`sileo-toast-notifications` skill); adopt the Motion Toast stack only inside Motion UI sections, never as a replacement toast system.
 * **Layout Transitions:** Always utilize Framer Motion's `layout` and `layoutId` props for smooth re-ordering, resizing, and shared element transitions across state changes.
* **Staggered Orchestration:** Do not mount lists or grids instantly. Use `staggerChildren` (Framer) or CSS cascade (`animation-delay: calc(var(--index) * 100ms)`) to create sequential waterfall reveals. **CRITICAL:** For `staggerChildren`, the Parent (`variants`) and Children MUST reside in the identical Client Component tree. If data is fetched asynchronously, pass the data as props into a centralized Parent Motion wrapper.

## 5. PERFORMANCE GUARDRAILS
* **DOM Cost:** Apply grain/noise filters exclusively to fixed, pointer-event-none pseudo-elements (e.g., `fixed inset-0 z-50 pointer-events-none`) and NEVER to scrolling containers to prevent continuous GPU repaints and mobile performance degradation.
* **Hardware Acceleration:** Never animate `top`, `left`, `width`, or `height`. Animate exclusively via `transform` and `opacity`.
* **Z-Index Restraint:** NEVER spam arbitrary `z-50` or `z-10` unprompted. Use z-indexes strictly for systemic layer contexts (Sticky Navbars, Modals, Overlays).
* **CSS Containment & `content-visibility`:** For long, repeating lists (lobby duels, chat history, transaction logs, leaderboards) apply `content-visibility: auto` + `contain-intrinsic-size: <approx-height>` to off-screen items. Browser skips style/layout/paint for content outside the viewport -- measurable LCP/INP wins on long pages without virtualization. Pair with `contain: layout paint style` on each item to isolate reflow scope. Use `transition-behavior: allow-discrete` + `@starting-style` if you need to animate the appearance.
* **forced-color-adjust (Windows High Contrast, v4.3):** Respect Windows High Contrast Mode with `forced-color-adjust: none` on components that should preserve custom colors. Use Tailwind's `forced-color-adjust` utility. Source: [tailwindcss.com/docs/forced-color-adjust](https://tailwindcss.com/docs/forced-color-adjust).
* **MotionScore performance grading (Motion UI, Jul 23 2026):** When using Motion UI or custom animations, check the MotionScore grade -- nothing ships at D or F. Prefer compositor-only (S-grade) animations for touch-critical game UI. Source: [score.motion.dev](https://score.motion.dev/methodology).
* **Apple Accessibility 2026 (5 domains):** WCAG alignment expanded into five domains: (1) Perceptible -- text alternatives, captions, adaptive media; (2) Operable -- keyboard, timing, motion reduction; (3) Understandable -- readable text, predictable navigation, input assistance; (4) Robust -- compatible with assistive tech, semantic HTML; (5) Cognitive -- reduced complexity, Assistive Access mode for users needing simplified UI. For CryptoDuels: always respect `prefers-reduced-motion`, provide text alternatives for game animations, ensure all game interactions work via keyboard alone, and simplify complex game screens when accessibility profiles are active.
* **CWV Thresholds — Google "Good" values (NOT lowered):** LCP **≤ 2.5s**, INP **≤ 200ms**, CLS **≤ 0.1** (fuente: https://web.dev/articles/vitals, last updated 2024-10-31). The circulating claim that Google lowered LCP to 2.0s is false. CryptoDuels internal stretch goal: LCP < 2.0s on landing + duel-creation pages — stricter than Google by project choice; present it as an internal target, never as a Google threshold. Above the Google values the page falls into "Needs Improvement" and loses ranking weight. INP is the hardest to pass -- design components so the interaction-to-paint never holds the main thread synchronously.
* **CWV AS CONVERSION FACTOR:** Performance problems correlate with user abandonment -- treat that directionally, as a design principle. Do NOT quote numeric deltas (abandonment percentages, conversion loss per second of LCP) as data: these figures circulate in 2026 secondary sources without a primary study behind them, and they fail the project's sourcing bar. What is defensible: slow heroes and laggy duel interactions lose players on a competitive platform. Prioritize the internal LCP stretch goal (bullet above) for hero sections (game landing pages, duel creation), INP < 200ms for interactive elements (duel actions, navigation, form inputs), CLS < 0.1 for stable layouts (leaderboards, card grids).

## 6. TECHNICAL REFERENCE (Dial Definitions)

### DESIGN_VARIANCE (Level 1-10)
* **1-3 (Predictable):** Flexbox `justify-center`, strict 12-column symmetrical grids, equal paddings.
* **4-7 (Offset):** Use `margin-top: -2rem` overlapping, varied image aspect ratios (e.g., 4:3 next to 16:9), left-aligned headers over center-aligned data.
* **8-10 (Asymmetric):** Masonry layouts, CSS Grid with fractional units (e.g., `grid-template-columns: 2fr 1fr 1fr`), massive empty zones (`padding-left: 20vw`).
* **MOBILE OVERRIDE:** For levels 4-10, any asymmetric layout above `md:` MUST aggressively fall back to a strict, single-column layout (`w-full`, `px-4`, `py-8`) on viewports `< 768px` to prevent horizontal scrolling and layout breakage.

### MOTION_INTENSITY (Level 1-10)
* **1-3 (Static):** No automatic animations. CSS `:hover` and `:active` states only.
* **4-7 (Fluid CSS):** Use `transition: all 0.3s cubic-bezier(0.16, 1, 0.3, 1)`. Use `animation-delay` cascades for load-ins. Focus strictly on `transform` and `opacity`. Use `will-change: transform` sparingly.
* **8-10 (Advanced Choreography):** Complex scroll-triggered reveals or parallax. Use Framer Motion hooks. NEVER use `window.addEventListener('scroll')`.
 * **animateView() [Level 6+ default]:** For route/page transitions from Motion v12/13, `animateView()` replaces manual VTA -- auto-grouping, stagger, interruption queuing. Import from `"motion"` core. In 13.4.0: built on React 19.3+ native `<ViewTransition>` API (not VTA polyfill), so it works natively without extra dependencies. Preferred for CryptoDuels duel-card → duel detail morphs. In 13.4.4: children in `<AnimatePresence>` no longer stick during reentry — important for duel-result flip flows where the winner/loser cards enter/exit. (fuente: https://motion.dev/changelog, https://motion.dev/docs/animate-view)
 * **Motion 13.x notes:** AnimatePresence React 19 strict mode compatibility fixed in 13.1.1 -- ensure `<AnimatePresence>` handles StrictMode double-mount without stuck exit animations ([Motion 13.1.1 changelog](https://motion.dev/changelog)). Sep 2026 updates: 13.4.0 AnimateView added for React 19.3+ View Transitions (https://motion.dev/changelog); 13.4.1 SVG `animate` writes to style attribute; 13.4.2 unrecognized easing names no longer throw; 13.4.3 Suspense reveals memoized content re-plays anim; 13.4.4 scroll callbacks 50% faster + AnimatePresence children no longer stick during reentry + drag pointerend fix — ScrollTimeline JS callback support REMOVED (breaking if used; CryptoDuels does not use ScrollTimeline). Source: [Motion 13.4 changelog](https://motion.dev/changelog).
* **Motion 14.x (stable since 14.0.0):** No breaking changes since 14.0.0 ([14.x changelog](https://motion.dev/changelog)).
  - **13.5.0** — `spring` accepts negative `bounce` (0 to −1). Package size: `@motion/react` 20% smaller, `useSpring` 10% smaller ([Motion 13.5.0 changelog](https://motion.dev/changelog)).
  - **14.5.0** — `scopeMotion()` / `useScopeMotion()` scope animations, gestures, and default transitions to a subtree (useful for dashboards with many independent animation regions). `drag` direction lock fix ([Motion 14.5.0 changelog](https://motion.dev/changelog)).
  - **14.6.0** — `Reorder`: keyboard accessibility (grab-and-move via keyboard). `processFrame` / `stepFrames` for animation testing ([Motion 14.6.0 changelog](https://motion.dev/changelog)).
  - **14.7.0** — `transition.out` to differentiate exit transitions from enter. `useScroll` returns `scrollXLength` / `scrollYLength`. Mutable timelines with relative label offsets. `spring` overdamped spring fix (no longer snaps to target). `useScroll` fix for horizontal containers ([Motion 14.7.0 changelog](https://motion.dev/changelog)).
  - **14.8.0** — `transition` `mixer` option for custom mixer functions ([Motion 14.8.0 changelog](https://motion.dev/changelog)).
  - **14.9.0** — `Reorder` improved keyboard accessibility ([Motion 14.9.0 changelog](https://motion.dev/changelog)).
  - **14.10.0** — `press` gesture with `count` / `hold` / `repeat` for multi-press gestures; generic `tap` prop. `Reorder` Home/End moves item to start/end. `drag` `getProps` / `x` / `y` for headless gesture tracking ([Motion 14.10.0 changelog](https://motion.dev/changelog)).
  - **14.11.0** — `pinch`: multitouch pinch + rotate gestures; 14.11.1 calcula el snap de rotación por velocity y permite elegir transform origin (elemento vs puntero). CryptoDuels: zoom/rotación de la carta de duelo en móvil sin hand-roll de `touchstart` ([CHANGELOG](https://github.com/motiondivision/motion/blob/main/CHANGELOG.md)).
  - **14.12.0** — `spring` con `visualDuration`/`bounce` ahora respeta `velocity`: un `drag` que suelta con impulso sigue la inercia real en vez de reiniciar el spring ([CHANGELOG](https://github.com/motiondivision/motion/blob/main/CHANGELOG.md)).
  - **14.13.0** — `layout` preserva la velocity del spring al interrumpir un layout animation, y `mass: "auto"` da masa proporcional al tamaño (cartas grandes y chips pequeños con la misma sensación de peso) ([CHANGELOG](https://github.com/motiondivision/motion/blob/main/CHANGELOG.md)).
  - **14.14.0** (2026-11-13) — exports internos para Motion UI; fix del blink de hydration async en `LazyMotion` ([CHANGELOG](https://github.com/motiondivision/motion/blob/main/CHANGELOG.md)).
  - **REGRESIÓN A VIGILAR:** 14.9.1/14.13.0 tocan `AnimatePresence exit` y `layoutId` — si actualizas `motion` en `apps/web`, re-testea el flujo duel-result (winner/loser entra y sale) antes de mergear.

### VISUAL_DENSITY (Level 1-10)
* **1-3 (Art Gallery Mode):** Lots of white space. Huge section gaps. Everything feels very expensive and clean.
* **4-7 (Daily App Mode):** Normal spacing for standard web apps.
* **8-10 (Cockpit Mode):** Tiny paddings. No card boxes; just 1px lines to separate data. Everything is packed. **Mandatory:** Use Monospace (`font-mono`) for all numbers.

## 7. AI TELLS (Forbidden Patterns)
To guarantee a premium, non-generic output, you MUST strictly avoid these common AI design signatures unless explicitly requested:

### Visual & CSS
* **NO Hardcoded Hex in Components:** Every color must come from a CSS variable token. `bg-[#131316]` is banned -- use `bg-background-subtle`. This is critical for theme switching and design system consistency.
* **NO Neon/Outer Glows:** Do not use default `box-shadow` glows or auto-glows. Use inner borders or subtle tinted shadows.
* **NO Pure Black:** Never use `#000000`. Use Off-Black, Zinc-950, or Charcoal.
* **NO Oversaturated Accents:** Desaturate accents to blend elegantly with neutrals.
* **NO Excessive Gradient Text:** Do not use text-fill gradients for large headers.
* **NO Custom Mouse Cursors:** They are outdated and ruin performance/accessibility.

### Typography
* **NO Inter Font:** Banned. Use `Geist`, `Geist Pixel` (bitmap-inspired, Vercel Feb 2026), `Outfit`, `Cabinet Grotesk`, or `Satoshi`. |
* **Geist Pixel [2026]:** Vercel's bitmap-inspired typeface launched Feb 2026. Use for display/hero text when a retro-digital or pixel-perfect aesthetic is desired (e.g., gaming platforms, Web3 dashboards). Not a replacement for Geist in body text -- use for headlines only. (fuente: https://vercel.com/blog/introducing-geist-pixel) |
* **NO Oversized H1s:** The first heading should not scream. Control hierarchy with weight and color, not just massive scale.
* **Serif Constraints:** Use Serif fonts ONLY for creative/editorial designs. **NEVER** use Serif on clean Dashboards.

### Layout & Spacing
* **Align & Space Perfectly:** Ensure padding and margins are mathematically perfect. Avoid floating elements with awkward gaps.
* **NO 3-Column Card Layouts:** The generic "3 equal cards horizontally" feature row is BANNED. Use a 2-column Zig-Zag, asymmetric grid, or horizontal scrolling approach instead.

### Content & Data (The "Jane Doe" Effect)
* **NO Generic Names:** "John Doe", "Sarah Chan", or "Jack Su" are banned. Use highly creative, realistic-sounding names.
* **NO Generic Avatars:** DO NOT use standard SVG "egg" or Lucide user icons for avatars. Use creative, believable photo placeholders or specific styling.
* **NO Fake Numbers:** Avoid predictable outputs like `99.99%`, `50%`, or basic phone numbers (`1234567`). Use organic, messy data (`47.2%`, `+1 (312) 847-1928`).
* **NO Startup Slop Names:** "Acme", "Nexus", "SmartFlow". Invent premium, contextual brand names.
* **NO Filler Words:** Avoid AI copywriting clichés like "Elevate", "Seamless", "Unleash", or "Next-Gen". Use concrete verbs.

### External Resources & Components
* **NO Broken Unsplash Links:** Do not use Unsplash. Use absolute, reliable placeholders like `https://picsum.photos/seed/{random_string}/800/600` or SVG UI Avatars.
* **shadcn/ui Customization [RULE, not suggestion]:** Using a shadcn component without touching its CSS variables, radius, or shadow is a VIOLATION. Minimum required: override `--radius`, `--primary`, `--ring`, and at least one surface token. Wrapper pattern for project-specific variants: `components/ui/` stays upstream-safe; `components/primitives/` holds your customizations.
* **NO `transition: all 0.2s` or `transition: all`:** Generic transition is banned (regla explícita en WIG — https://github.com/vercel-labs/web-interface-guidelines). Explicitly name `transition-property` (e.g., `transform, opacity`) and set one of the motion tokens from Section 3b. "All" transitions trigger repaints on every CSS property change.
* **NO unscoped gray tokens:** `gray-100`, `gray-200`, `gray-300`, etc. are BANNED without a semantic justification. Every gray in a component MUST map to a named token: `--muted`, `--border`, `--card`, `--muted-foreground`. If the token doesn't exist, create it in `globals.css` first.
* **Production-Ready Cleanliness:** Code must be extremely clean, visually striking, memorable, and meticulously refined in every detail.

## 7b. PROJECT VOCABULARY (CryptoDuels)

UI copy and component labels follow Spanish RAE (no voseo). Identifiers in English. Mandatory vocabulary:

| ❌ BANNED | ✅ USE |
|-----------|--------|
| bet / wager / casino | duelo / reto / partida |
| user / player | duelista / jugador |
| winnings | recompensa / premio |
| house edge | facilitar / comisión de plataforma |

Never use gambling vocabulary in labels, toasts, error messages, or empty states.

## 7c. SIBLING SKILLS (required cross-references)

This skill governs **design taste and engineering rules**. For related domains, defer to:

* **`soft-skill`** — anti-generic design language; defines voice, tone, and the "no bland defaults" mandate. Load when designing landing pages, marketing sections, or any surface requiring editorial judgment.
* **`apple-experience`** — motion physics depth, haptic-like transitions, depth layers, and spatial design cues. Load when MOTION_INTENSITY ≥ 7 or when building duel result celebrations, onboarding, or hero sections.
* **`framer-motion-game-animations`** — game-specific animation patterns (duel countdown, result reveal, match transitions). Load for any game-state UI.
* **`accessibility`** — deep WCAG audit procedures. Load when auditing focus management, ARIA patterns, or keyboard flows beyond the focus-ring spec in Rule 8.

Do NOT duplicate rules from sibling skills -- cross-reference instead.

## 8. THE CREATIVE ARSENAL (High-End Inspiration)
Do not default to generic UI. Pull from this library of advanced concepts to ensure the output is visually striking and memorable. When appropriate, leverage **GSAP (ScrollTrigger/Parallax)** for complex scrolltelling or **ThreeJS/WebGL** for 3D/Canvas animations, rather than basic CSS motion. **CRITICAL:** Never mix GSAP/ThreeJS with Framer Motion in the same component tree. Default to Framer Motion for UI/Bento interactions. Use GSAP/ThreeJS EXCLUSIVELY for isolated full-page scrolltelling or canvas backgrounds, wrapped in strict useEffect cleanup blocks.

* **GSAP 3.15.0 `easeReverse` (Apr 13 2026):** Direction-adaptive easing — playback in reverse gets an easing designed for that direction instead of a mirrored curve; `yoyoEase` is deprecated in favor of it (fuente: https://github.com/greensock/GSAP/releases/tag/3.15.0). CryptoDuels pins `gsap@^3.15.1` (último estable; `4.0.0-beta.4` es prerelease y NO se adopta — https://registry.npmjs.org/gsap; GSAP is landing-only — in-game UI uses Motion): new landing ScrollTrigger sections use `easeReverse` for enter/exit symmetry; never introduce `yoyoEase` in new code, and replace it when touching existing timelines. easeReverse is the new best practice for bidirectional animations.

### The Standard Hero Paradigm
* Stop doing centered text over a dark image. Try asymmetric Hero sections: Text cleanly aligned to the left or right. The background should feature a high-quality, relevant image with a subtle stylistic fade (darkening or lightening gracefully into the background color depending on if it is Light or Dark mode).

### Navigation & Menüs
* **Mac OS Dock Magnification:** Nav-bar at the edge; icons scale fluidly on hover.
* **Magnetic Button:** Buttons that physically pull toward the cursor.
* **Gooey Menu:** Sub-items detach from the main button like a viscous liquid.
* **Dynamic Island:** A pill-shaped UI component that morphs to show status/alerts.
* **Contextual Radial Menu:** A circular menu expanding exactly at the click coordinates.
* **Floating Speed Dial:** A FAB that springs out into a curved line of secondary actions.
* **Mega Menu Reveal:** Full-screen dropdowns that stagger-fade complex content.

### Layout & Grids
 * **Collision Detection Hover [2026]:** Slab-method hover detection for interactive grids -- fixes tunnelling on overlapping/adjacent elements. Prefer over CSS `:hover` for game selection grids and tier cards where hover reliability is critical. (fuente: https://motion.dev/magazine/collision-detection-in-hover-detection)
 * **Bento Grid:** Asymmetric, tile-based grouping (e.g., Apple Control Center).
* **Masonry Layout:** Staggered grid without fixed row heights (e.g., Pinterest).
* **Chroma Grid:** Grid borders or tiles showing subtle, continuously animating color gradients.
* **Split Screen Scroll:** Two screen halves sliding in opposite directions on scroll.
* **Curtain Reveal:** A Hero section parting in the middle like a curtain on scroll. **Production implementation:** Motion+ 2.12.0 (Jun 9 2026) ships `curtains` / `useCurtains` for ready-made reveal-and-cover transitions (fuente: https://motion.dev/changelog). Motion+ is the paid `motion-plus` package and is NOT installed in `apps/web` — per the Section 2 dependency-verification rule, check `package.json` before any import; without it, hand-roll the effect with `clip-path` + Section 3b motion tokens in Framer Motion. CryptoDuels fit: landing hero curtain; duel result reveal (cover panels part to expose winner/loser) stays in Framer Motion unless Motion+ is explicitly adopted.

### Cards & Containers
* **Parallax Tilt Card:** A 3D-tilting card tracking the mouse coordinates.
* **Spotlight Border Card:** Card borders that illuminate dynamically under the cursor.
* **Glassmorphism Panel:** True frosted glass with inner refraction borders.
* **Holographic Foil Card:** Iridescent, rainbow light reflections shifting on hover.
* **Tinder Swipe Stack:** A physical stack of cards the user can swipe away.
* **Morphing Modal:** A button that seamlessly expands into its own full-screen dialog container.

### Scroll-animations
* **Sticky Scroll Stack:** Cards that stick to the top and physically stack over each other.
* **Horizontal Scroll Hijack:** Vertical scroll translates into a smooth horizontal gallery pan.
* **Locomotive Scroll Sequence:** Video/3D sequences where framerate is tied directly to the scrollbar.
* **Zoom Parallax:** A central background image zooming in/out seamlessly as you scroll.
* **Scroll Progress Path:** SVG vector lines or routes that draw themselves as the user scrolls.
* **View Transitions API (2026 default):** For route changes and DOM-state swaps, prefer the native **View Transitions API** over hand-rolled FLIP libraries. SPA: wrap navigation in `document.startViewTransition(() => updateDOM())`. MPA (cross-document, same-origin): opt in via `@view-transition { navigation: auto }` in CSS -- zero JS. Use `view-transition-name: <id>` on shared elements (e.g. duel card → duel detail hero) for morphed shared-element transitions. Keep total duration **200-400ms**, name fewer than ~20 elements (each pair = 2 GPU snapshots in memory). Pair with **Speculation Rules** (`<script type="speculationrules">`) to prerender likely next routes so the transition starts on already-painted content.
 * **animateView() (Motion v12 core, Jun 2026):** `import { animateView } from "motion"` moved to core. Supercharged wrapper over VTA -- auto-grouping, auto-cropping, layer naming, stagger, and interruption queuing. Use `animateView().add(".duel-card")` to batch-page transitions. Use `.enter()` / `.exit()` with keyframes for elements that appear/disappear without CSS pseudo-elements. Preferred over manual VTA for CryptoDuels duel-card → duel-detail transitions. (fuente: https://motion.dev/magazine/a-view-transitions-api-for-the-rest-of-us) |
 * **Next.js native route transitions (Link `transitionTypes`, since v16.2.0):** `<Link transitionTypes={['slide-in']}>` combined with React's `<ViewTransition>` gives typed, browser-native route transitions — no hand-rolled FLIP, no manual `document.startViewTransition` wiring (fuente: https://nextjs.org/docs/app/api-reference/components/link). CryptoDuels runs `next@16.4.5`: for lobby duel-card -> duel-detail navigation prefer `transitionTypes` with `<ViewTransition>` for a single named morph; escalate to `animateView()` only when the route change needs staggered multi-element orchestration beyond one type. Always gate behind `prefers-reduced-motion` (Rule 8 / accessibility skill).

### Galleries & Media
* **Dome Gallery:** A 3D gallery feeling like a panoramic dome.
* **Coverflow Carousel:** 3D carousel with the center focused and edges angled back.
* **Drag-to-Pan Grid:** A boundless grid you can freely drag in any compass direction.
* **Accordion Image Slider:** Narrow vertical/horizontal image strips that expand fully on hover.
* **Hover Image Trail:** The mouse leaves a trail of popping/fading images behind it.
* **Glitch Effect Image:** Brief RGB-channel shifting digital distortion on hover.

### Typography & Text
* **Kinetic Marquee:** Endless text bands that reverse direction or speed up on scroll.
* **Text Mask Reveal:** Massive typography acting as a transparent window to a video background.
* **Text Scramble Effect:** Matrix-style character decoding on load or hover.
* **Circular Text Path:** Text curved along a spinning circular path.
* **Gradient Stroke Animation:** Outlined text with a gradient continuously running along the stroke.
* **Kinetic Typography Grid:** A grid of letters dodging or rotating away from the cursor.

### Micro-Interactions & Effects
* **Particle Explosion Button:** CTAs that shatter into particles upon success.
* **Liquid Pull-to-Refresh:** Mobile reload indicators acting like detaching water droplets.
* **Skeleton Shimmer:** Shifting light reflections moving across placeholder boxes.
* **Directional Hover Aware Button:** Hover fill entering from the exact side the mouse entered.
* **Ripple Click Effect:** Visual waves rippling precisely from the click coordinates.
* **Animated SVG Line Drawing:** Vectors that draw their own contours in real-time.
* **Mesh Gradient Background:** Organic, lava-lamp-like animated color blobs.
* **Lens Blur Depth:** Dynamic focus blurring background UI layers to highlight a foreground action.

## 9. THE "MOTION-ENGINE" BENTO PARADIGM
When generating modern SaaS dashboards or feature sections, you MUST utilize the following "Bento 2.0" architecture and motion philosophy. This goes beyond static cards and enforces a "Vercel-core meets Dribbble-clean" aesthetic heavily reliant on perpetual physics.

### A. Core Design Philosophy
* **Aesthetic:** High-end, minimal, and functional.
* **Palette:** Background in `#f9fafb`. Cards are pure white (`#ffffff`) with a 1px border of `border-slate-200/50`.
* **Surfaces:** Use `rounded-[2.5rem]` for all major containers. Apply a "diffusion shadow" (a very light, wide-spreading shadow, e.g., `shadow-[0_20px_40px_-15px_rgba(0,0,0,0.05)]`) to create depth without clutter.
* **Typography:** Strict `Geist`, `Satoshi`, or `Cabinet Grotesk` font stack. Use subtle tracking (`tracking-tight`) for headers.
* **Labels:** Titles and descriptions must be placed **outside and below** the cards to maintain a clean, gallery-style presentation.
* **Pixel-Perfection:** Use generous `p-8` or `p-10` padding inside cards.

### B. The Animation Engine Specs (Perpetual Motion)
All cards must contain **"Perpetual Micro-Interactions."** Use the following Framer Motion principles:
* **Spring Physics:** No linear easing. Use `type: "spring", stiffness: 100, damping: 20` for a premium, weighty feel.
* **Layout Transitions:** Heavily utilize the `layout` and `layoutId` props to ensure smooth re-ordering, resizing, and shared element state transitions.
* **Infinite Loops:** Every card must have an "Active State" that loops infinitely (Pulse, Typewriter, Float, or Carousel) to ensure the dashboard feels "alive".
* **Performance:** Wrap dynamic lists in `<AnimatePresence>` and optimize for 60fps. **PERFORMANCE CRITICAL:** Any perpetual motion or infinite loop MUST be memoized (React.memo) and completely isolated in its own microscopic Client Component. Never trigger re-renders in the parent layout.

### C. The 5-Card Archetypes (Micro-Animation Specs)
Implement these specific micro-animations when constructing Bento grids (e.g., Row 1: 3 cols | Row 2: 2 cols split 70/30):
1. **The Intelligent List:** A vertical stack of items with an infinite auto-sorting loop. Items swap positions using `layoutId`, simulating an AI prioritizing tasks in real-time.
2. **The Command Input:** A search/AI bar with a multi-step Typewriter Effect. It cycles through complex prompts, including a blinking cursor and a "processing" state with a shimmering loading gradient. **Motion+ shortcut:** If `motion-plus` is installed (v2.11.1+), use the built-in `<Typewriter>` or `<ScrambleText>` primitives instead of hand-rolling character animation logic. **Ticker shortcut:** For live data streams, prefer `<Ticker>` over hand-rolled infinite scroll loops (Motion+ Ticker, Jun 2025). (fuente: https://motion.dev/magazine/building-the-ultimate-ticker)
3. **The Live Status:** A scheduling interface with "breathing" status indicators. Include a pop-up notification badge that emerges with an "Overshoot" spring effect, stays for 3 seconds, and vanishes.
4. **The Wide Data Stream:** A horizontal "Infinite Carousel" of data cards or metrics. **Motion+ shortcut:** Prefer built-in `<Carousel>` with `wheelSwipe` gesture over hand-rolled `x: ["0%", "-100%"]` loops -- auto-tiling, smart pagination, seamless infinite. (fuente: https://motion.dev/magazine/introducing-the-motion-carousel) For ticker-style data (prices, odds), use `<Ticker>` instead. (fuente: https://motion.dev/magazine/building-the-ultimate-ticker)
5. **The Contextual UI (Focus Mode):** A document view that animates a staggered highlight of a text block, followed by a "Float-in" of a floating action toolbar with micro-icons.

## 10. FINAL PRE-FLIGHT CHECK
Evaluate your code against this matrix before outputting. This is the **last** filter you apply to your logic.
- [ ] Is global state used appropriately to avoid deep prop-drilling rather than arbitrarily?
- [ ] Is mobile layout collapse (`w-full`, `px-4`, `max-w-7xl mx-auto`) guaranteed for high-variance designs?
- [ ] Do full-height sections safely use `min-h-[100dvh]` instead of the bugged `h-screen`?
- [ ] Do `useEffect` animations contain strict cleanup functions?
- [ ] Are empty, loading, and error states provided?
- [ ] Are cards omitted in favor of spacing where possible?
- [ ] Did you strictly isolate CPU-heavy perpetual animations in their own Client Components?
- [ ] Are ALL spacing values on the 8pt/4pt grid (Rule 7)? No `p-[11px]` or `gap-[14px]`.
- [ ] Does every interactive element have `focus-visible` ring with `--ring` token (Rule 8)?
- [ ] Are ALL grays mapped to semantic tokens -- zero bare `gray-N` classes (Section 7)?
- [ ] Is `transition: all` absent? Every transition names explicit property + motion token curve?
- [ ] Is every shadcn component customized (radius, primary, ring) -- not default?
- [ ] Does dark mode use 4 distinct surface levels (Rule 2)?
- [ ] Is UI copy in Spanish RAE with CryptoDuels vocabulary (Section 7b)?
- [ ] Is Tailwind 4.3.x canonicalization verified (4.3.x+: hex case-insensitive, `0` for zero spacing, `var(--spacing)` instead of `calc(*1)`)? See Section 2 TAILWIND VERSION LOCK block.
- [ ] Does interactive UI respect Windows High Contrast Mode via `forced-color-adjust: none` where appropriate (v4.3, Section 5)?
- [ ] Do ALL `@phosphor-icons/react` component imports use the `*Icon` suffix (suffix-less deprecated since v2.1.8)?
- [ ] Do route transitions use `transitionTypes`/`<ViewTransition>` or `animateView()` -- never hand-rolled FLIP -- and respect `prefers-reduced-motion`?
- [ ] Do comparable numbers use `tabular-nums`/`font-mono`, and are mobile inputs ≥16px with `touch-action: manipulation` (WIG, Rule 8)?

(End of file - total 331 lines)
