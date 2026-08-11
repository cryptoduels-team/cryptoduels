---
name: redesign-existing-projects
description: Upgrades existing websites and apps to premium quality. Audits current design, identifies generic AI patterns, and applies high-end design standards without breaking functionality. Works with any CSS framework or vanilla CSS.
scope: frontend
auto_invoke:
  - "Use when relevant: Upgrades existing websites and apps to premium quality"
---

> Verificado: 2026-08-11. shadcn 4.16.2 (Aug 6): fuzzy matching ampliado en `searchRegistries`, incluye registry item titles. `@shadcn/react@0.3.0` (Aug 5): nuevo primitive Questionnaire (multi-step questions, freeform answers, validation, keyboard nav). shadcn 4.16.0 (Jul 27): `addRegistryItems` API explicit, registries en package.json. shadcn 4.16.1 (Jul 31/30): registry search params, nested dirs build fix. PostCSS 4.3.x es paquete standalone `@tailwindcss/postcss`, no `@tailwindcss/cli` — versiones independientes.

# Redesign Skill

## Redesign vs Greenfield — Key Distinction

A greenfield project starts blank. A redesign starts with **constraints**: existing users with muscle memory, brand equity already earned, legacy code that works (even if ugly), and critical paths that generate revenue. Violating this contract destroys trust. The methodology must treat these constraints as first-class citizens, not blockers.

**The fundamental rule**: ship value continuously while making the experience progressively better. Never "pause, rebuild, launch."

---

## Redesign Methodology (Incremental)

### Phase 0 — Audit First

Before touching any code, take full inventory of what exists:

1. **Component inventory**: list every UI component, its location, and its current state (shadcn default unmodified / partially customized / fully custom). See [CryptoDuels Audit Checklist](#cryptoduels-audit-checklist) below.
2. **Critical paths map**: identify the user flows that cannot break. For CryptoDuels: `connect → deposit → duel → withdraw`. These flows need E2E coverage **before** redesign starts (see `e2e-testing-patterns`).
3. **Impact × effort matrix**: score each area by visual impact (how much better it would look) and effort (how long to implement). Start top-left: high impact, low effort.
4. **Debt markers**: note every `h-screen`, `ring-1`, `transition: all`, `border-neutral-200`, hardcoded hex, and AI Slop signal (see checklist below).

### Phase 1 — Incremental Strategy (Feature-by-Feature)

**Never do a big-bang UI swap.** Instead, migrate surface by surface in dependency order:

```
wallet UI → games lobby → duel room → shared components
```

Each surface is a separate PR. Each PR must not touch the critical path without full E2E coverage passing. This follows the **Strangler Fig pattern**: new UI coexists with old UI during migration, gradually displacing it.

For CryptoDuels specifically: if a route or component needs a major rework, prefer a **parallel route** (`/v2/duel`) or a **feature flag** keyed on wallet address (allowlist), not a direct in-place rewrite of the production path.

### Phase 2 — Rollout and Validation

Adapt ring-based deployment to the CryptoDuels context:

| Ring | Scope | Criteria to advance |
|------|-------|---------------------|
| **Ring 0** | Local dev + Saigon testnet | No broken E2E paths, visual diff approved |
| **Ring 1** | Mainnet, allowlisted wallets (internal) | No UI errors in logs, no support tickets |
| **Ring 2** | GA — all users | Stable 48h, critical path metrics unchanged |

Monitor rollout-specific signals, not just infra: `connect → deposit → duel → withdraw` completion rate must not degrade.

### Phase 3 — Rollback Plan

Every redesign PR must have a defined rollback:

- **Option A (preferred)**: feature flag. Toggle `feature.newSurfaceUI = false` to revert without a deploy. Tag the flag with owner and EOL date.
- **Option B**: route-level parallel system (`/v2/*` vs `/*`). Switch the route at Nginx/Vercel config level.
- **Option C**: git revert on a clean, squashed PR. Viable only for small, isolated changes.

Predefined stop conditions: if the `deposit` or `duel` completion rate drops > 5% after any redesign PR, roll back immediately without investigation delay.

### Phase 4 — Component Deprecation Timeline

When replacing a component:

1. Mark the old one `@deprecated` in a comment with a migration guide.
2. Set an EOL date (recommended: next quarterly refresh).
3. Keep old + new coexisting until 0 usages remain. Never hard-delete before that.
4. Track adoption: if the new component has < 5% adoption after 6 weeks, investigate docs/complexity before proceeding.

---

## CryptoDuels Audit Checklist

Run this checklist before starting any redesign surface. Each item maps to a debt signal specific to this codebase.

### shadcn/ui Defaults (unmodified components)

- [ ] Button: default gray scale, no brand accent applied
- [ ] Input: default ring and border colors, no custom focus state
- [ ] Card: default `border + shadow + white/zinc background` without elevation token
- [ ] Dialog/Modal: default backdrop, no custom blur or surface
- [ ] Badge: generic pill shape, no custom variant
- [ ] Toast missing — shadcn `@4.16+` has Toast (Base UI); `scroll-fade` and `shimmer` utilities from `@4.12` for loading states
- [ ] Questionnaire primitive missing — `@shadcn/react@0.3.0` aporta Questionnaire para multi-step forms con validation y keyboard nav; verificar si se usa para onboarding, settings wizards, o forms complejos
- [ ] Any component using `border-neutral-200` or `border-zinc-200` (Tailwind v4 equivalent: check for `border-neutral-*` without semantic token)
- [ ] Using shadcn with Base UI primitives but not checking React Aria alternatives (`@4.13.1`) for keyboard-navigated accessibility

**Fix**: replace with semantic tokens from `globals.css`. Cross-ref `taste-skill` for 4-surface dark elevation system.

### Motion Debt

- [ ] `transition: all` or `transition-all` Tailwind class — always a performance hazard (triggers layout recalculation on every property change)
- [ ] `duration-300` applied without `ease-in-out` or a semantic easing token
- [ ] CSS `@keyframes` defined inline in component instead of in `globals.css` motion tokens
- [ ] Animation using `top`, `left`, `width`, `height` instead of `transform`/`opacity`
- [ ] `framer-motion` import — should be `motion/react` (rebranded, see `apple-experience` Q2)

**Fix**: migrate to semantic motion tokens. Cross-ref `taste-skill` Q2 for the motion token system.

### Tailwind 4.3.x Debt

- [ ] `start-*` / `end-*` / `ms-*` / `me-*` / `ps-*` / `pe-*` utilities used without logical equivalent — deprecated since Tailwind v4.2.0 (PR [#19613](https://github.com/tailwindlabs/tailwindcss/pull/19613)). Replace with `inset-s-*` / `inset-e-*` / `inset-ss-*` / `inset-ee-*`, or `start-s-*` / `start-e-*` / `start-ss-*` / `start-ee-*` (RTL-aware logical properties).
- [ ] Tailwind pinned at `4.3.x` stable (latest 4.3.3) — v4.3.x utilities are fully stable. `@tailwindcss/postcss` at `4.3.x` is the standalone PostCSS processor (PostCSS 4.3.x is a separate package from CLI 4.2.x — versions are independent).
- [ ] **CLS risk**: scrollbar-* controls (`scrollbar-auto|thin|none`, `scrollbar-thumb-*`, `scrollbar-track-*`, `scrollbar-gutter-*`) are native utilities in 4.3.x stable. In 4.2.x stable, these require custom CSS. Audit overflow containers for CLS impact either way. Scrollbars can cause CLS.
- [ ] v4.3.x utilities fully available on stable (can use freely): `@container-size`, `scrollbar-auto|thin|none`, `scrollbar-thumb-*|scrollbar-track-*`, `scrollbar-gutter-*`, `zoom-*`, `tab-*`, stacked/compound `@variant`. Scrollbars can cause CLS; audit overflow containers. v4.3.x already on stable — no pin upgrade needed.
- [ ] Missing v4.2.0+ utilities (already on v4.3.x stable, should be available): `inline-*|min-inline-*|max-inline-*`, `block-*|min-block-*|max-block-*`, `pbs-*|pbe-*`, `mbs-*|mbe-*`, `scroll-pbs-*|scroll-pbe-*|scroll-mbs-*|scroll-mbe-*`, `border-bs-*|border-be-*`, `inset-s-*|inset-e-*|inset-bs-*|inset-be-*` (logical block/inline properties, [PRs #19601, #19612, #19613](https://github.com/tailwindlabs/tailwindcss/pull/19601)).
- [ ] Using `mauve`, `olive`, `mist`, `taupe` palettes without checking if they better match the brand — added v4.2.0 ([PR #19627](https://github.com/tailwindlabs/tailwindcss/pull/19627)).
- [ ] Missing `font-features-*` utilities (added v4.2.0) — typographic refinements ([PR #19623](https://github.com/tailwindlabs/tailwindcss/pull/19623)).

- [ ] `@tailwindcss/postcss` standalone — `4.3.x` is the PostCSS processor package, not a version of CLI (`4.2.x`). No mismatch possible.

**Fix**: audit for deprecated `start-*`/`end-*`/`ms-*`/`me-*` and replace with `inset-s-*`/`inset-e-*`; evaluate `scrollbar-*` for CLS mitigation; v4.3.x stable — no pin upgrade needed from any 4.2.x version.

### Layout / Viewport Debt

- [ ] `h-screen` usage → replace with `min-h-[100dvh]` (iOS Safari viewport bug, AGENTS.md convention)
- [ ] Fixed pixel widths in cards or layouts
- [ ] Missing `max-width` container on wide screens
- [ ] Sidebar-first dashboard layout where alternatives exist

### Color / Surface Debt

- [ ] Hardcoded hex literals in JSX or CSS (e.g., `bg-[#131316]`) — use tokens
- [ ] `bg-black` or `text-white` without semantic token
- [ ] Purple/blue AI gradient aesthetic
- [ ] Inconsistent gray family (mixing warm and cool grays)
- [ ] Glassmorphism via `backdrop-filter` only, without inner border/shadow — see `soft-skill` Q2 for Liquid Glass Apple iOS 26 approach

### Focus / Accessibility Debt

- [ ] `ring-1` focus indicator — **fails WCAG 1.4.11 Non-text Contrast** (requires `ring-2` minimum). Cross-ref `accessibility` Q2.
- [ ] Focus ring color not meeting 3:1 contrast against adjacent background
- [ ] Non-interactive elements in tab order, or interactive elements missing `role`/`aria-*`
- [ ] Touch targets < 24×24px (WCAG 2.2 SC 2.5.8)

**Fix**: use `ring-2` minimum across all shadcn focus styles. See `accessibility` Q2 for full shadcn WCAG 2.2 AA audit results (14 components need attention).

### Typography Debt

- [ ] Plus Jakarta Sans used as primary font — it is the new Inter-generic (AI Slop signal, Q2 2026). Replace with a font with character. See `soft-skill` Q2 for alternatives.
- [ ] Inter everywhere with no secondary face
- [ ] Title Case headers — use sentence case (AGENTS.md convention)
- [ ] Missing `tabular-nums` on USDC/score display (critical for duel amounts)

### AI Slop Signals

- [ ] Purple/blue gradient anywhere
- [ ] Plus Jakarta Sans as primary body font (as of Q2 2026, overused)
- [ ] 3-column equal-card feature row
- [ ] "Elevate", "Seamless", "Unleash", "Next-Gen" in copy
- [ ] Generic rocketship/shield metaphor icons
- [ ] `border-radius` same on every element

Cross-ref `soft-skill` Q2 for the full AI Slop Traps table.

---

## How This Works

When applied to an existing project, follow this sequence:

1. **Scan** — Read the codebase. Identify the framework, styling method (Tailwind, vanilla CSS, styled-components, etc.), and current design patterns.
2. **Diagnose** — Run through the [CryptoDuels Audit Checklist](#cryptoduels-audit-checklist) and the full [Design Audit](#design-audit) below. List every signal and debt item.
3. **Prioritize** — Apply the impact × effort matrix from Phase 0. Do not fix everything at once.
4. **Fix** — Apply targeted upgrades working with the existing stack. Do not rewrite from scratch. Improve what's there. Follow the incremental strategy from Phase 1.

## Design Audit

### Typography

Check for these problems and fix them:

- **Browser default fonts, Inter, or Plus Jakarta Sans everywhere.** Plus Jakarta Sans is the new Inter-generic as of Q2 2026 — it is an AI Slop signal. Replace with a font that has character. Good options: `Geist`, `Outfit`, `Cabinet Grotesk`, `Satoshi`. For editorial/creative projects, pair a serif header with a sans-serif body. Cross-ref `soft-skill` Q2 for the current overused font list.
- **Headlines lack presence.** Increase size for display text, tighten letter-spacing, reduce line-height. Headlines should feel heavy and intentional.
- **Body text too wide.** Limit paragraph width to roughly 65 characters. Increase line-height for readability.
- **Only Regular (400) and Bold (700) weights used.** Introduce Medium (500) and SemiBold (600) for more subtle hierarchy.
- **Numbers in proportional font.** Use a monospace font or enable tabular figures (`font-variant-numeric: tabular-nums`) for data-heavy interfaces.
- **Missing letter-spacing adjustments.** Use negative tracking for large headers, positive tracking for small caps or labels.
- **All-caps subheaders everywhere.** Try lowercase italics, sentence case, or small-caps instead.
- **Orphaned words.** Single words sitting alone on the last line. Fix with `text-wrap: balance` or `text-wrap: pretty`.

### Color and Surfaces

- **Pure `#000000` background.** Replace with off-black, dark charcoal, or tinted dark (`#0a0a0a`, `#121212`, or a dark navy).
- **Oversaturated accent colors.** Keep saturation below 80%. Desaturate accents so they blend with neutrals instead of screaming.
- **More than one accent color.** Pick one. Remove the rest. Consistency beats variety.
- **Mixing warm and cool grays.** Stick to one gray family. Tint all grays with a consistent hue (warm or cool, not both).
- **Purple/blue "AI gradient" aesthetic.** This is the most common AI design fingerprint. Replace with neutral bases and a single, considered accent.
- **Generic `box-shadow`.** Tint shadows to match the background hue. Use colored shadows (e.g., dark blue shadow on a blue background) instead of pure black at low opacity.
- **Flat design with zero texture.** Add subtle noise, grain, or micro-patterns to backgrounds. Pure flat vectors feel sterile.
- **Perfectly even gradients.** Break the uniformity with radial gradients, noise overlays, or mesh gradients instead of standard linear 45-degree fades.
- **Inconsistent lighting direction.** Audit all shadows to ensure they suggest a single, consistent light source.
- **Random dark sections in a light mode page (or vice versa).** A single dark-background section breaking an otherwise light page looks like a copy-paste accident. Either commit to a full dark mode or keep a consistent background tone throughout. If contrast is needed, use a slightly darker shade of the same palette — not a sudden jump to `#111` in the middle of a cream page.
- **Empty, flat sections with no visual depth.** Sections that are just text on a plain background feel unfinished. Add high-quality background imagery (blurred, overlaid, or masked), subtle patterns, or ambient gradients. Use reliable placeholder sources like `https://picsum.photos/seed/{name}/1920/1080` when real assets are not available. Experiment with background images behind hero sections, feature blocks, or CTAs — even a subtle full-width photo at low opacity adds presence.

### Layout

- **Everything centered and symmetrical.** Break symmetry with offset margins, mixed aspect ratios, or left-aligned headers over centered content.
- **Three equal card columns as feature row.** This is the most generic AI layout. Replace with a 2-column zig-zag, asymmetric grid, horizontal scroll, or masonry layout.
- **Using `height: 100vh` for full-screen sections.** Replace with `min-height: 100dvh` to prevent layout jumping on mobile browsers (iOS Safari viewport bug).
- **Complex flexbox percentage math.** Replace with CSS Grid for reliable multi-column structures.
- **No max-width container.** Add a container constraint (around 1200-1440px) with auto margins so content doesn't stretch edge-to-edge on wide screens.
- **Cards of equal height forced by flexbox.** Allow variable heights or use masonry when content varies in length.
- **Uniform border-radius on everything.** Vary the radius: tighter on inner elements, softer on containers.
- **No overlap or depth.** Elements sit flat next to each other. Use negative margins to create layering and visual depth.
- **Symmetrical vertical padding.** Top and bottom padding are always identical. Adjust optically — bottom padding often needs to be slightly larger.
- **Dashboard always has a left sidebar.** Try top navigation, a floating command menu, or a collapsible panel instead.
- **Missing whitespace.** Double the spacing. Let the design breathe. Dense layouts work for data dashboards, not for marketing pages.
- **Buttons not bottom-aligned in card groups.** When cards have different content lengths, CTAs end up at random heights. Pin buttons to the bottom of each card so they form a clean horizontal line regardless of content above.
- **Feature lists starting at different vertical positions.** In pricing tables or comparison cards, the list of features should start at the same Y position across all columns. Use consistent spacing above the list or fixed-height title/price blocks.
- **Inconsistent vertical rhythm in side-by-side elements.** When placing cards, columns, or panels next to each other, align shared elements (titles, descriptions, prices, buttons) across all items. Misaligned baselines make the layout look broken.
- **Mathematical alignment that looks optically wrong.** Centering by the math doesn't always look centered to the eye. Icons next to text, play buttons in circles, or text in buttons often need 1-2px optical adjustments to feel right.

### Interactivity and States

- **No hover states on buttons.** Add background shift, slight scale, or translate on hover.
- **No active/pressed feedback.** Add a subtle `scale(0.98)` or `translateY(1px)` on press to simulate a physical click.
- **Instant transitions with zero duration.** Add smooth transitions (200-300ms) to all interactive elements.
- **Missing or insufficient focus ring.** Ensure visible focus indicators for keyboard navigation. This is an accessibility requirement, not optional. **`ring-1` fails WCAG 1.4.11** — use `ring-2` minimum. Cross-ref `accessibility` Q2 for full shadcn/ui WCAG 2.2 AA findings.
- **No loading states.** Replace generic circular spinners with skeleton loaders that match the layout shape.
- **No empty states.** An empty dashboard showing nothing is a missed opportunity. Design a composed "getting started" view.
- **No error states.** Add clear, inline error messages for forms. Do not use `window.alert()`.
- **Dead links.** Buttons that link to `#`. Either link to real destinations or visually disable them.
- **No indication of current page in navigation.** Style the active nav link differently so users know where they are.
- **Scroll jumping.** Anchor clicks jump instantly. Add `scroll-behavior: smooth`.
- **Animations using `top`, `left`, `width`, `height`.** Switch to `transform` and `opacity` for GPU-accelerated, smooth animation.
- **`framer-motion` imports.** The library was rebranded to `motion/react` as of Q2 2026. Update import paths. Cross-ref `apple-experience` Q2.

### Content

- **Generic names like "John Doe" or "Jane Smith".** Use diverse, realistic-sounding names.
- **Fake round numbers like `99.99%`, `50%`, `$100.00`.** Use organic, messy data: `47.2%`, `$99.00`, `+1 (312) 847-1928`.
- **Placeholder company names like "Acme Corp", "Nexus", "SmartFlow".** Invent contextual, believable brand names.
- **AI copywriting cliches.** Never use "Elevate", "Seamless", "Unleash", "Next-Gen", "Game-changer", "Delve", "Tapestry", or "In the world of...". Write plain, specific language.
- **Exclamation marks in success messages.** Remove them. Be confident, not loud.
- **"Oops!" error messages.** Be direct: "Connection failed. Please try again."
- **Passive voice.** Use active voice: "We couldn't save your changes" instead of "Mistakes were made."
- **All blog post dates identical.** Randomize dates to appear real.
- **Same avatar image for multiple users.** Use unique assets for every distinct person.
- **Lorem Ipsum.** Never use placeholder latin text. Write real draft copy.
- **Title Case On Every Header.** Use sentence case instead.

### Component Patterns

- **Generic card look (border + shadow + white background).** Remove the border, or use only background color, or use only spacing. Cards should exist only when elevation communicates hierarchy.
- **Always one filled button + one ghost button.** Add text links or tertiary styles to reduce visual noise.
- **Pill-shaped "New" and "Beta" badges.** Try square badges, flags, or plain text labels.
- **Accordion FAQ sections.** Use a side-by-side list, searchable help, or inline progressive disclosure.
- **3-card carousel testimonials with dots.** Replace with a masonry wall, embedded social posts, or a single rotating quote.
- **Pricing table with 3 towers.** Highlight the recommended tier with color and emphasis, not just extra height.
- **Modals for everything.** Use inline editing, slide-over panels, or expandable sections instead of popups for simple actions.
- **Avatar circles exclusively.** Try squircles or rounded squares for a less generic look.
- **Light/dark toggle always a sun/moon switch.** Use a dropdown, system preference detection, or integrate it into settings.
- **Footer link farm with 4 columns.** Simplify. Focus on main navigational paths and legally required links.

### Iconography

- **Lucide or Feather icons exclusively.** These are the "default" AI icon choice. Use Phosphor, Heroicons, or a custom set for differentiation.
- **Rocketship for "Launch", shield for "Security".** Replace cliche metaphors with less obvious icons (bolt, fingerprint, spark, vault).
- **Inconsistent stroke widths across icons.** Audit all icons and standardize to one stroke weight.
- **Missing favicon.** Always include a branded favicon.
- **Stock "diverse team" photos.** Use real team photos, candid shots, or a consistent illustration style instead of uncanny stock imagery.

### Code Quality

- **Div soup.** Use semantic HTML: `<nav>`, `<main>`, `<article>`, `<aside>`, `<section>`.
- **Inline styles mixed with CSS classes.** Move all styling to the project's styling system.
- **Hardcoded pixel widths.** Use relative units (`%`, `rem`, `em`, `max-width`) for flexible layouts.
- **Missing alt text on images.** Describe image content for screen readers. Never leave `alt=""` or `alt="image"` on meaningful images.
- **Arbitrary z-index values like `9999`.** Establish a clean z-index scale in the theme/variables.
- **Commented-out dead code.** Remove all debug artifacts before shipping.
- **Import hallucinations.** Check that every import actually exists in `package.json` or the project dependencies.
- **Missing meta tags.** Add proper `<title>`, `description`, `og:image`, and social sharing meta tags.

### Strategic Omissions (What AI Typically Forgets)

- **INP not considered.** INP (Interaction to Next Paint) replaced FID as a Core Web Vital in March 2024 and is now a Google ranking signal. Threshold: 200ms. Heavy JS on click handlers, complex re-renders, and layout thrashing all hurt INP. Audit event listeners and avoid synchronous work on the main thread during user interactions.
- **No legal links.** Add privacy policy and terms of service links in the footer.
- **No "back" navigation.** Dead ends in user flows. Every page needs a way back.
- **No custom 404 page.** Design a helpful, branded "page not found" experience.
- **No form validation.** Add client-side validation for emails, required fields, and format checks.
- **No "skip to content" link.** Essential for keyboard users. Add a hidden skip-link.
- **No cookie consent.** If required by jurisdiction, add a compliant consent banner.

## Upgrade Techniques

When upgrading a project, pull from these high-impact techniques to replace generic patterns:

### Typography Upgrades
- **Variable font animation.** Interpolate weight or width on scroll or hover for text that feels alive.
- **Outlined-to-fill transitions.** Text starts as a stroke outline and fills with color on scroll entry or interaction.
- **Text mask reveals.** Large typography acting as a window to video or animated imagery behind it.

### Layout Upgrades
- **Broken grid / asymmetry.** Elements that deliberately ignore column structure — overlapping, bleeding off-screen, or offset with calculated randomness.
- **Whitespace maximization.** Aggressive use of negative space to force focus on a single element.
- **Parallax card stacks.** Sections that stick and physically stack over each other during scroll.
- **Split-screen scroll.** Two halves of the screen sliding in opposite directions.

### Motion Upgrades
- **Smooth scroll with inertia.** Decouple scrolling from browser defaults for a heavier, cinematic feel. If using Locomotive Scroll, note the major v5 rewrite (2024): it now uses a web component API (`<locomotive-scroll>`) rather than the v4 JS class instantiation (`new LocomotiveScroll(...)`). Check the version before copying examples.
- **Staggered entry.** Elements cascade in with slight delays, combining Y-axis translation with opacity fade. Never mount everything at once.
- **Spring physics.** Replace linear easing with spring-based motion for a natural, weighty feel on all interactive elements.
- **Scroll-driven reveals.** Content entering through expanding masks, wipes, or draw-on SVG paths tied to scroll progress.

### Surface Upgrades
- **True glassmorphism.** Go beyond `backdrop-filter: blur`. Add a 1px inner border and a subtle inner shadow to simulate edge refraction. For Apple iOS 26 Liquid Glass approach (multilayer specular refraction, dynamic tinting) — cross-ref `soft-skill` Q2.
- **Spotlight borders.** Card borders that illuminate dynamically under the cursor.
- **Grain and noise overlays.** A fixed, pointer-events-none overlay with subtle noise to break digital flatness.
- **Colored, tinted shadows.** Shadows that carry the hue of the background rather than using generic black.

## Fix Priority

Apply changes in this order for maximum visual impact with minimum risk:

1. **Font swap** — biggest instant improvement, lowest risk
2. **Color palette cleanup** — remove clashing or oversaturated colors
3. **Hover and active states** — makes the interface feel alive
4. **Layout and spacing** — proper grid, max-width, consistent padding
5. **Replace generic components** — swap cliche patterns for modern alternatives
6. **Add loading, empty, and error states** — makes it feel finished
7. **Polish typography scale and spacing** — the premium final touch

## References — "Premium done right" (2026)

Use these as benchmarks when calibrating "what does premium actually look like in this category". Don't copy — diagnose the patterns and apply the *principle*, not the surface.

- **Linear** (`linear.app`) — restraint as identity. One accent, one type family, surgical motion.
- **Vercel** (`vercel.com`) — geometric type, monochrome with single hue accent, generous negative space, hover micro-states everywhere.
- **Stripe** (`stripe.com`) — gradient meshes done with intent (not the AI-purple cliché), heavy customization of every "stock" pattern.
- **Arc / The Browser Company** (`arc.net`) — opinionated typography pairing, oversized display type with tight tracking, reveal-on-scroll without abuse.
- **Rauno** (`rauno.me`) — masterclass on micro-interactions, transitions, and physical feel of UI on a personal site.
- **Apple iOS 26 Liquid Glass** — multilayer specular refraction, dynamic surface tinting. Study the marketing pages. Cross-ref `soft-skill` Q2 for implementation patterns. Do not copy the aesthetic blindly — apply the principle (depth via material, not flat shadow).

When auditing, ask: *would this fit alongside Linear/Vercel, or does it fit alongside the average ChatGPT-generated landing?* If the answer is the second one, the audit checklist above tells you what to fix.

## Cross-References (Q2 2026 Sibling Skills)

These skills are authoritative on their domains. When this skill says "cross-ref X", go there:

| Skill | Authority domain |
|-------|----------------|
| `taste-skill` Q2 | 4-surface dark elevation, motion token system semántico |
| `soft-skill` Q2 | AI Slop traps tabla, Plus Jakarta Sans, Liquid Glass Apple iOS 26 |
| `apple-experience` Q2 | `motion/react` rebrand (framer-motion), premium interaction patterns |
| `accessibility` Q2 | shadcn focus ring `ring-1` → `ring-2`, WCAG 2.2 AA full audit |
| `web-design-guidelines` | Layout grid, spacing scale, responsive breakpoints |
| `e2e-testing-patterns` | E2E coverage for critical paths before redesign PRs |
| `shadcn-ui` | shadcn/ui v4.16+ (base-ui default), registry config, Questionnaire primitive, icon migration |

## Rules

- Work with the existing tech stack. Do not migrate frameworks or styling libraries.
- Do not break existing functionality. Test after every change.
- Before importing any new library, check the project's dependency file first.
- If the project uses Tailwind, check the version (4.3.x stable pinned, 4.3.3 latest). v4.3.x utilities (scroll-*, zoom-*, tab-*, @container-size, @variant stacked) are stable — use freely; only the mauve/olive/mist/taupe palettes may not be on every project's design system. Custom scrollbar styling still needed in 4.2.x stable only.
- If the project has no framework, use vanilla CSS.
- Keep changes reviewable and focused. Small, targeted improvements over big rewrites.
