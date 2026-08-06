---
name: apple-experience-design
description: Deep Apple design philosophy applied to web development. Not surface-level aesthetics — the physics, psychology, and structural principles that make Apple products feel addictive, premium, and satisfying. Covers motion physics, typography hierarchy, information density, micro-interactions, color/material, Liquid Glass, and the 7 design principles from WWDC26.
trigger: "cuando diseñes UI premium, animaciones con física o spring, micro-interacciones satisfactorias, o componentes que necesiten sentirse satisfactorios al usar"
scope: frontend
auto_invoke:
  - "diseño premium o tipo Apple"
  - "animaciones con física o spring"
  - "micro-interacciones satisfactorias"
  - "componentes que se sientan vivos"
  - "experiencia de usuario adictiva"
  - "principios de diseño Apple"
allowed-tools: Read, Edit, Write, Glob, Grep, Bash
metadata:
  author: cryptoduels
  version: 1.5.1
  sources:
    - Apple Human Interface Guidelines (2025-2027)
    - WWDC23 "Animate with Springs"
    - WWDC25 "Design foundations from idea to interface"
    - WWDC26 session 250 "Principles of great design" — 7 design principles (Purpose, Agency, Responsibility, Familiarity, Flexibility, Simplicity, Craft, Delight)
    - WWDC26 session 102 "Platforms State of the Union" — iOS 27, macOS 27, visionOS 27, Liquid Glass refinements
    - WWDC26 session 101 "Keynote" — Apple Intelligence, spatial web
    - Apple HIG Design Principles (new page added June 2026)
    - Apple Developer — Liquid Glass Technology Overview
    - Apple Music web player Liquid Glass redesign (April 2026)
    - Motion (ex Framer Motion) v12 documentation — motion.dev, `animateView()` imported from "motion" (not "motion/react")
    - Tailwind CSS v4.3.3 stable — achromatic color behavioral changes (oklch)
    - VisionOS 27 session 287 "Build next-generation experiences with visionOS 27" — Spatial Preview, foveated streaming
    - Safari 27/WebKit 27 session 204 "What's new in WebKit for Safari 27"
    - iOS 26.1 Motion Design Guide
    - WWDC26 "Make your game great with touch" session 358
    - UX psychology research on dopamine feedback loops
---

> Verificado: 2026-08-04 (delta v1.5.1: Tailwind v4.3.3 achromatic oklch behavioral changes documented; Motion v12 `animateView()` from "motion" added to sources; version bumped to 1.5.1)

## Context Economy

> **Lazy-load rule**: Do NOT read reference files upfront. Only load when the specific topic is needed:
> - `references/liquid-glass.md` — load only when implementing translucent chrome, frosted nav/toolbars, mobile bottom-nav with shrink-on-scroll, or any "glass" surface
> - `references/adaptation-cryptoduels.md` — load only when adapting these principles to CryptoDuels-specific contexts (games, USDC, matchmaking)
>
> Reading all sub-files eagerly wastes context tokens and degrades response quality.

---

# The Apple Experience: Deep Design Philosophy for Web

This skill encodes the DEEP principles that make Apple products feel addictive, premium, and satisfying — not surface-level "Apple-style" (white backgrounds, glassmorphism, rounded corners). That is AI slop.

The real Apple experience is about: physics that feel real, hierarchy that guides without effort, space that communicates respect, feedback that creates dopamine, and restraint that makes every element feel intentional.

---

## 0. THE 7 DESIGN PRINCIPLES — The Core Framework

WWDC26 introduced a formalized set of 7 design principles. These are the foundation — everything else in this skill is an instantiation of these principles.

**Source**: WWDC26 session 250 "Principles of great design" — [developer.apple.com/videos/play/wwdc2026/250](https://developer.apple.com/videos/play/wwdc2026/250/)

### 0.1 The Seven Principles

| Principle | What it means | Apple HIG | CryptoDuels application |
|-----------|---------------|-----------|------------------------|
| **Purpose** | Every feature asks for time, attention, trust. Design experiences that serve people, not the other way around. | [developer.apple.com/design/human-interface-guidelines/design-principles](https://developer.apple.com/design/human-interface-guidelines/design-principles) | Every game should have one clear winning condition. No feature bloat — each game type serves a specific play preference (instant vs skill). |
| **Agency** | People in control. Let them explore at their own pace. Forgiveness: easy undo, confirmation for destructive actions. | [developer.apple.com/design/human-interface-guidelines/design-principles#agency](https://developer.apple.com/design/human-interface-guidelines/design-principles) (`/videos/play/wwdc2026/250/?time=112`) | Players choose their own duels. Cancel before match confirmation. Never lock someone's USDC mid-decision. |
| **Responsibility** | Privacy as human right. Protect well-being. Anticipate harm. Safeguard against AI inaccuracies. Remove features when risks outweigh value. | [developer.apple.com/design/human-interface-guidelines/design-principles](https://developer.apple.com/design/human-interface-guidelines/design-principles) (`/videos/play/wwdc2026/250/?time=218`) | Never expose opponent's full wallet address before match (CWE-359). Never claim results without on-chain verification. Clear risk disclosure for entry fees. |
| **Familiarity** | Use existing knowledge. Metaphors — not too literal, not too abstract. Consistent behavior: "things that look the same should work the same." | [developer.apple.com/design/human-interface-guidelines/design-principles](https://developer.apple.com/design/human-interface-guidelines/design-principles) (`/videos/play/wwdc2026/250/?time=364`) | Reuse standard Web3 patterns (SiWE login, wallet connect, USDC approve). Don't reinvent onboarding. |
| **Flexibility** | Design for every context: device, ability, situation. Let people personalize. One size doesn't fit all. | [developer.apple.com/design/human-interface-guidelines/design-principles](https://developer.apple.com/design/human-interface-guidelines/design-principles) (`/videos/play/wwdc2026/250/?time=532`) | Responsive layouts for mobile/desktop. Reduced motion + reduced transparency. Wallet + Waypoint + hardware wallet support. |
| **Simplicity** | Frictionless. Concise language, strong visual hierarchy, clear affordances. Every element earns its place. Sometimes adding context = simpler. | [developer.apple.com/design/human-interface-guidelines/design-principles](https://developer.apple.com/design/human-interface-guidelines/design-principles) (`/videos/play/wwdc2026/250/?time=673`) | One primary action per screen in game flows. Progress indicators that show exactly where you are (approve → confirm → resolve → collect). |
| **Craft** | Uncompromising attention to detail. Beautiful typography, responsive animations, solid performance. Great design has longevity: keep evolving it. | [developer.apple.com/design/human-interface-guidelines/design-principles](https://developer.apple.com/design/human-interface-guidelines/design-principles) (`/videos/play/wwdc2026/250/?time=822`) | Spring-animated game results. Consistent border-radius relationships. Subtle but intentional micro-interactions. Iterative polish on every screen. |

### 0.2 Delight Is the Outcome

Delight is NOT confetti or sprinkles. It is "the natural result of getting everything else right" (`/videos/play/wwdc2026/250/?time=947`). It emerges from the combination of all six principles above.

For CryptoDuels: the win celebration feels delightful because the purpose (clear game), agency (player chose), responsibility (fair resolution), familiarity (known mechanics), flexibility (works everywhere), simplicity (no clutter), and craft (spring animations, well-timed reveal all come together.

---

## 1. MOTION & PHYSICS — The Core of Apple's Feel

### 1.1 Why Springs, Not Bezier Curves

Apple uses spring physics because they model how objects behave in the real world. A spring has **continuous position and velocity** — no jumps. Linear/cubic-bezier animations have sharp velocity changes at start and end, which the human eye reads as mechanical. Springs feel natural because they are literally modeled on a physical object (mass, stiffness, damping) and our eyes evolved to track physical objects.

**The rule**: Every movement on screen should feel like it has WEIGHT — not a CSS property changing from A to B, but a physical object moving through space with inertia, momentum, and friction.

### 1.2 The Three Spring Types

| Type | Physics Term | Bounce | When to Use |
|------|-------------|--------|-------------|
| **Bouncy** | Underdamped | `> 0` | Playful confirmations, celebrations, attention-grabbing |
| **Smooth** | Critically damped | `= 0` | Most UI transitions — panels, modals, navigation |
| **Flattened** | Overdamped | `< 0` | Subtle background shifts, non-interactive elements |

### 1.3 Apple's Spring Parameter Philosophy

Apple (since iOS 17/WWDC23) simplified springs to just TWO parameters: **Duration** (perceptual) and **Bounce** (-1.0 to 1.0). Key presets: `smooth` (duration: 0.5, bounce: 0), `snappy` (0.35, 0.15), `bouncy` (0.6, 0.3), `interactive` (0.15, 0).

> **Full code examples** (spring presets, Motion 12 advanced params, low-level physics model): see [references/motion-values.md](references/motion-values.md)

### 1.4 The Five Motion Principles

1. **Function, not decoration.** Every animation must answer: "what does this help the user understand?" If the answer is "nothing, it just looks cool" — remove it. Apple HIG: "Don't use animation for the sake of using animation."
2. **Preserve spatial continuity.** When an element appears, the user must understand WHERE from; when it disappears, WHERE to. No popping into existence — use shared element transitions (Framer Motion `layoutId`) to morph origin to destination.
3. **Respect physical laws.** Slides down from top → dismissible by sliding back up. Enters from right → exits to right. Violating spatial consistency disorients users.
4. **Communicate hierarchy.** Primary content animates with more weight (slower, spring); secondary faster with less bounce; background barely animates. Duration itself tells the user what matters.
5. **Interruptible always.** If a user taps mid-transition, the element redirects smoothly from its current position — never snap, never restart. Springs handle velocity continuity natively; durations don't.

### 1.5 Gesture-Driven Motion

Apple's direct manipulation principle: the UI responds to touch/click as if it is physical. The element follows the finger/cursor in real-time, with spring physics applied to the RELEASE, not the drag. Use Framer Motion's `drag` + `dragElastic` (rubber-banding at edges) + `dragTransition` (momentum on release with `power`/`timeConstant`/`bounceStiffness`/`bounceDamping`). See `references/motion-values.md` for the canonical configuration.

### 1.6 iOS 27 Background-Scale — Overlay Depth Pattern

New canonical iOS 27 principle (refined at WWDC26 June 2026): when a modal or sheet opens, the **background screen scales down slightly** (e.g. `scale: 0.96`) and darkens. This communicates that the user is now on a new layer floating above the content — the spatial depth is real, not decorative.

**CryptoDuels application**: use this for match-found modals, game result sheets, and deposit/withdraw flows. The background-scale tells the user: "you're in the flow, the lobby is still there."

**Rules**:
- Scale: `0.95-0.97` — subtle, not dramatic
- Darken with `opacity: 0.7` on the background, NOT a black overlay div
- Spring `smooth` preset — no bounce, gravity settle
- The background element must be the SAME spring, so they move together

> **See** `references/liquid-glass.md` for the full code example and the tab bar shrink pattern.

### 1.7 WWDC26: Design Principles Reintroduced as Official HIG Page

WWDC26 formalized Apple's design principles into a dedicated HIG page, accessible at [developer.apple.com/design/human-interface-guidelines/design-principles](https://developer.apple.com/design/human-interface-guidelines/design-principles). The session (250 "Principles of great design") covers these principles as first-class guidance, not just implementation details.

**Implication for web design**: These 7 principles should be the starting point for any design decision, not an afterthought. Before choosing a spring curve, ask: "does this serve purpose, agency, familiarity, or simplicity?" Before choosing a color: "does this communicate hierarchy, or is it decorative?"

### 1.8 Deceleration & Momentum

When you flick a scroll view in iOS, it doesn't stop instantly — it decelerates naturally, like a ball rolling on a surface. This deceleration follows an exponential decay curve, not a linear one. The faster you flick, the further it travels.

At boundaries, Apple uses **rubber banding** — the content stretches slightly past the edge, then springs back. This gives the user physical feedback that they've reached the limit, without a jarring hard stop.

For web: use `overscroll-behavior: contain` to prevent browser bounce, then implement custom rubber-banding with springs if needed.

### 1.9 When NOT to Animate

- State changes that the user initiated and expects: toggle ON/OFF should be near-instant (100-150ms)
- Repeated actions: if a user clicks a button 10 times, the animation should not make them wait 10 times
- Content-critical transitions: loading states should appear immediately, not fade in
- User preference: respect `prefers-reduced-motion` for DECORATIVE animations. **CryptoDuels exception**: navigational scroll ALWAYS animates 600ms easeInOutCubic.

> **Full site-wide reduced motion**: see `$MotionConfig$` `reducedMotion="user"` below, and [references/liquid-glass.md](references/liquid-glass.md) for reduced-transparency CSS patterns.

### 1.10 Site-Wide Reduced Motion via MotionConfig (Motion v12+)

`useReducedMotion()` is per-component. For a site-wide policy, wrap your app shell with `$MotionConfig$`:

```tsx
// Import from "motion/react" — NOT "framer-motion"
import { motion, MotionConfig } from "motion/react";

// In the app root (layout.tsx or provider):
function AppProvider({ children }: { children: React.ReactNode }) {
  return (
    <MotionConfig reducedMotion="user">
      {/* All child motion components auto-disable transform/layout animations
          when the user has Reduced Motion enabled on their device.
          opacity and color transitions still play. */}
      {children}
    </MotionConfig>
  );
}
```

Options for `$MotionConfig.reducedMotion$`:
- `"user"` — respect OS setting (default for most users, recommended)
- `"always"` — enforce reduced motion (useful for debugging, or accessibility-first apps)
- `"never"` — ignore reduced motion (default if not set)

When `reducedMotion="user"` is active, all `$motion$` components automatically disable transform and layout animations (scale, translate, rotate, layoutId morphing) while allowing opacity and color transitions to play. This means the interface remains functional — transitions still use fade-in/fade-out instead of slide-in/scale — avoiding the worst case of completely static UI.

**CryptoDuels application**: put `$MotionConfig$` at the app root in `apps/web/src/app/layout.tsx` or in the provider wrapper, so the entire site respects the user's motion preference by default. Keep per-component `$useReducedMotion()$` overrides only where you need bespoke behavior (e.g. the game result animations section in [references/adaptation-cryptoduels.md](references/adaptation-cryptoduels.md)).

### 1.11 Liquid Glass Refinements (WWDC26)

At WWDC 2026 (June 8, 2026), Apple announced significant refinements to Liquid Glass in response to user feedback. These are now live in iOS 27, iPadOS 27, and macOS 27 (codename unverified — "macOS 27" is the official platform identifier per [developer.apple.com/videos/play/wwdc2026/102](https://developer.apple.com/videos/play/wwdc2026/102/)).

**Key changes**:

1. **Transparency slider**: Users can now adjust Liquid Glass from fully opaque to completely clear. This is NOT an on/off toggle — it is a continuous slider. For web: respect `prefers-reduced-transparency` but also consider a "reduced-glass" mode that increases opacity (e.g. `background: color-mix(in oklab, var(--background) 85%, transparent)`) rather than stripping `backdrop-filter` entirely.

2. **Contrast boost**: Liquid Glass now diffuses "complex content" behind it to create more depth and separation. For web: increase the blur radius slightly (24px → 28px) when the background behind the glass has high-frequency content (images, patterns).

3. **macOS 27 sidebar refraction**: Sidebars now expand to the full window edge with refraction continuing beneath them. Sidebar icons retain their color. For web: this means glass chrome should never cut off text or content — the glass edge should be a visual boundary, not a clipping boundary.

4. **Uniform toolbar**: macOS apps now share a uniform toolbar with consistent corner radius. For web: horizontal toolbars (filter bars, action bars) should use the same border-radius as the parent container.

5. **Sidebar tint per item**: List and Label APIs support customizing tint per item, including accent-color sidebar icons. For web: consider accent-colored sidebar elements for key actions (e.g. green for "Play").

**Web translation for CryptoDuels**:
- Increase `backdrop-filter: blur()` from 24px to 28px when glass overlays image-heavy backgrounds
- When `prefers-reduced-transparency` fires, use the graduated approach: frostier first (85% opacity), then solid only if `prefers-contrast: more`
- Never use glass on glass — the WWDC 2026 guidance reinforces maximum two stacked glass layers
- On macOS 27, custom controls should support the `showBorders` environment value for accessibility

---

### 1.12 Motion v12: animateView() — Scroll-Driven Animations

Motion (ex Framer Motion) v12 introduced `animateView()` as a new API for scroll-driven animations. **Key detail**: `animateView` is imported from `"motion"` (NOT `"motion/react"`). This is the ESM entry point for view-based animations tied to scroll position, viewport intersection, and scrubbed timelines.

```tsx
// Import from "motion" for animateView — NOT "motion/react"
import { animateView } from "motion";

// Scroll-driven opacity + scale on viewport entry
animateView(element => {
  element.animate(
    { opacity: [0, 1], scale: [0.95, 1] },
    { duration: 0.5, easing: "spring(stiffness: 200, damping: 20)" }
  );
});
```

**CryptoDuels application**: ideal for landing-page scrolltellings (GSAP territory per project rules) and game-list reveal animations. For in-game UI, stick to Framer Motion's `useAnimate`/`AnimatePresence` — `animateView()` is for scroll-anchored sequences.

---

## 2. TYPOGRAPHY & HIERARCHY — Weight Over Color

### 2.0 Tailwind v4.3.3: Achromatic Color Behavioral Changes

Tailwind CSS v4.3.3 (stable, post-July 2026) changed how achromatic colors are handled in oklch. The key behavioral shift:

- **Achromatic colors now respect oklch lightness more strictly** — previously, `gray-50` through `gray-950` used approximate sRGB-derived values; v4.3.3 shifted to true oklch achromatic (chroma=0) which produces perceptually uniform steps.
- **Practical impact**: `bg-gray-50` is now perceptually lighter, `bg-gray-900` perceptually darker. Color contrast ratios shift slightly — verify WCAG compliance after upgrading.
- **CryptoDuels implication**: our dark-mode surface tokens (`--background-subtle`, `--card`, `--muted`) should be audited against oklch achromatic values. If any surface-to-text contrast dropped below 4.5:1 or 3:1, adjust the surface lightness by 2-3 oklch points.

**Source**: [Tailwind CSS v4.3.3 release notes](https://github.com/tailwindlabs/tailwindcss/releases/tag/v4.3.3)

### 2.1 Apple's Typography Philosophy

Apple's SF Pro uses **optical sizing** — the letterforms physically change shape at different sizes. Below 20pt, letter spacing increases and strokes thicken for legibility. Above 20pt, spacing tightens and forms become more refined for elegance.

The web equivalent: use `font-optical-sizing: auto` with variable fonts. In our stack (Outfit + Geist), this means:

- **Headlines (Outfit)**: `tracking-tighter leading-none` at large sizes — let the letterforms breathe through their natural proportions, not through loose spacing
- **Body (Geist Sans)**: `leading-relaxed max-w-[65ch]` — comfortable reading rhythm
- **Data (Geist Mono)**: `tabular-nums` — numbers align vertically for scanability

### 2.2 Hierarchy Through Weight, Not Color

Apple creates hierarchy primarily through **font weight contrast**, not color contrast. This is subtle but powerful:

```
// WRONG (the amateur approach):
Large blue bold title
Medium gray subtitle
Small light-gray body

// RIGHT (the Apple approach):
Large bold title        (weight: 700, size: 2xl)
Medium regular subtitle (weight: 400, size: lg)
Small regular body      (weight: 400, size: base)
```

The title and subtitle use the SAME color — hierarchy comes from weight and size. Color is reserved for **one thing**: the interactive accent. Everything else is a shade of the system neutral.

### 2.3 The Type Scale Relationship

Apple uses ~**1.2 minor third** ratio between adjacent sizes (34px → 28px → 22px → 20px → 17px → 16px → 15px → 13px → 12px → 11px). Weight is always the primary hierarchy signal; size reinforces. Color is last resort (only for tertiary de-emphasis).

> **See** `references/typography-scale.md` for the full Tailwind mapping and CryptoDuels tokens.

### 2.4 Negative Space Makes Text "Expensive"

The difference between a $10 template and a $150k agency build is whitespace. Apple's type never feels cramped. The padding AROUND text is what makes it feel premium:

- Section padding: minimum `py-16 md:py-24` — double what feels "enough"
- Between heading and body: `mt-4 md:mt-6` — not `mt-2`
- Between paragraphs: `space-y-4 md:space-y-6`
- Max content width: `max-w-[65ch]` for body, `max-w-[20ch]` for large headlines

The feeling of "expensive" design comes from having MORE space than necessary. Cheap designs fill every pixel. Premium designs let elements breathe.

---

## 3. INFORMATION DENSITY & BREATHING ROOM

### 3.1 One Goal Per Screen

For any screen: identify the ONE thing the user is trying to do. Everything that doesn't directly serve that goal is noise — remove it or hide it behind progressive disclosure.

**Disclosure patterns**: expandable sections (spring-animated); contextual menus for secondary actions; drill-down navigation (summary → detail); smart defaults so power users can deviate, not beginners.

### 3.2 One Primary Action Per Screen

That primary action is: **visually prominent** (larger, bolder, accent-colored), **spatially isolated** (more whitespace than anything else), **positionally consistent** (bottom-mobile, top-right-desktop). Secondary actions are text-only or ghost — they exist but don't compete.

### 3.3 Whitespace Hierarchy

Gap BETWEEN groups = 3-4x gap WITHIN groups. No lines or borders needed — whitespace creates the clustering.

```
Page margins: px-4 md:px-8 lg:px-16 | Section gaps: py-16 md:py-24 lg:py-32
Card padding: p-6 md:p-8            | Between groups: space-y-8 md:space-y-12
Related items: space-y-2 md:space-y-3  — Full rationale: references/typography-scale.md
```

---

## 4. MICRO-INTERACTIONS & FEEDBACK

### 4.1 The Physical Press

When you tap a button on iOS, it scales down slightly (to ~0.97) and bounces back with a spring. This simulates the physical sensation of pressing a button. The brain interprets this as "my action was received."

```tsx
// Motion v12+ — import from "motion/react"
import { motion } from "motion/react";

<motion.button
  whileTap={{ scale: 0.97 }}
  transition={{ type: "spring", stiffness: 400, damping: 17 }}
>
```

Rules for the press effect:
- Scale to `0.97-0.98` — subtle, not cartoonish
- Use spring, not duration — it must bounce back naturally
- The press should be INSTANT (high stiffness) — no delay between touch and visual response
- The release should be slightly slower (lower stiffness) — natural rebound

### 4.2 State Transitions That Feel Alive

| Transition | Animation | Notes |
|-----------|-----------|-------|
| Loading → Content | Fade in + slide up (y: 8→0) | 300ms spring |
| Content → Error | Shake (x: [0,-8,8,-4,4,0]) | 400ms, bounce: 0.3 |
| Empty → First item | Scale 0.95→1 + fade | 350ms spring |
| Hover enter | Shadow + background lift | 150ms spring |
| Hover exit | Return to base | 200ms spring — **slower than enter** |

**Key insight**: hover EXIT slower than ENTER. Fast push, slow settle — mirrors physical objects.

### 4.3 Direct Manipulation

UI responds AS the user interacts, not AFTER. Drag: follows 1:1, spring physics on release. Long press: feedback at 100ms, complete at 500ms. Scroll: 1:1 momentum, spring settle at boundary. Pinch/zoom: immediate, spring to final size.

### 4.4 Shadows That Create Depth

> **Full CSS** (all elevation levels, liquid glass, reduced-transparency fallbacks): see [references/liquid-glass.md](references/liquid-glass.md)

In dark mode, shadows are less visible — use **surface color elevation** (lighter surfaces = higher elevation) instead.

### 4.3 Focus and Hover States

- **Focus**: 2px ring, accent color, `focus-visible` only (not `focus`)
- **Hover**: background + shadow lift — never text color change. Feels like element LIFTING toward your finger.
- **Active/pressed**: scale 0.97 + shadow decrease (pressing INTO the surface)
- **Selected**: accent background at 10-20% opacity + accent border

---

## 5. COLOR & MATERIAL

### 5.1 Dark Mode Is Not #000000

Apple's dark mode uses LAYERED backgrounds, not flat black:

| Surface | Apple | CryptoDuels Token |
|---------|-------|-------------------|
| Base background | `#000000` (true black on OLED) | `--background` |
| Primary elevated | `#1C1C1E` | `--background-subtle` |
| Secondary elevated | `#2C2C2E` | `--card` |
| Tertiary elevated | `#3A3A3C` | `--muted` |
| Grouped background | `#1C1C1E` | `--background-subtle` |

Each elevation level is ~10-15 lightness points higher than the one below. The brain perceives lighter surfaces as "closer" — this creates a z-axis hierarchy without any shadows in dark mode.

### 5.2 One Accent, Everything Else Neutral

Apple uses a SINGLE accent color as the beacon of interactivity. In a sea of grays, the accent color means: "you can interact with this."

Rules:
- ONE accent color across the entire interface — don't change it per section
- The accent marks INTERACTIVE elements only: buttons, links, toggles, active states
- Static content NEVER uses the accent color
- Use accent at 10-20% opacity for selected/active backgrounds
- Use the full accent for primary CTAs and active toggles

### 5.3 Vibrancy and Materials — Liquid Glass

Liquid Glass is Apple's cross-platform material system. Originally announced at WWDC25, it was significantly refined at WWDC26 (June 2026) for iOS 27, iPadOS 27, and macOS 27. It is NOT glassmorphism — it is a dynamic material with translucency, refraction, real-time specular highlights, and adaptive saturation. Apple itself ships a heavily muted "frosted" version for web (see Apple Music web player redesign, April 2026) because Metal-grade refraction and specular cannot be matched in CSS.

WWDC26 refinements: transparency is now user-adjustable via a slider (opaque → clear). The system now diffuses complex content behind glass for better contrast. For web, these refinements mean: increase blur to 28px on image-heavy backgrounds, and always provide a graduated `prefers-reduced-transparency` fallback.

> **Full CSS** (liquid glass web-safe baseline, heavy variant, dark mode, graduated reduced-transparency fallback): see [references/liquid-glass.md](references/liquid-glass.md)

**Three rules that matter most**:
- **Performance**: `backdrop-filter` ONLY on `position: fixed`/`sticky` chrome. NEVER on cards inside scroll lists — it forces continuous GPU repaints.
- **Legibility + contrast**: never put body text directly on glass over busy backgrounds. WCAG 4.5:1 text/background ratio must be met even against the worst-case background (assume a colorful photo wallpaper). Text should always sit on a solid layer, never directly on glass.
- **`prefers-reduced-transparency`**: provide a graduated fallback — not just `backdrop-filter: none`, but a _frostier_ version first (higher `background` opacity, same blur), then full solid if still insufficient. Apple itself ships this graduated approach in iOS 27. See [references/liquid-glass.md](references/liquid-glass.md) for the graduated fallback CSS.
- **Concentricity**: nested rounded shapes share a corner-radius relationship — outer radius minus padding equals inner radius. Mismatched radii is the #1 tell that an interface "is not Apple."

### 5.4 Color Temperature

Apple's dark mode has a slight COOL bias — blues and purples recede, warm colors (orange, red) pop. This is intentional: it mimics nighttime color temperature where cool light feels natural and warm accents draw attention.

For CryptoDuels: our emerald accent against cool-neutral dark backgrounds follows this principle — the warm-leaning green pops against the cool dark base.

---

## 6. SPATIAL COMPUTING — Web Extensions from VisionOS

VisionOS 27 (WWDC26 session 287) introduced new concepts that translate to web design through the **spatial web** patterns in Safari.

**Source**: [developer.apple.com/videos/play/wwdc2026/287/](https://developer.apple.com/videos/play/wwdc2026/287/) · [developer.apple.com/safari/](https://developer.apple.com/safari/)

### 6.1 Layered Depth

VisionOS uses three scene types: **Window** (2D floating above space), **Volume** (3D within space), **Immersive Space** (you inside the content). For web, translate this as:
- Pages are **Windows** — 2D, flat, familiar
- Game modals are **Volumes** — layered depth with background scale (section 1.6)
- Result celebrations can feel **Immersive** — full-viewport animations that envelop the screen

### 6.2 Spatial Preview for Web

macOS 27's Spatial Preview framework allows Mac apps to stream 3D spatial content to visionOS. For web: [Web Environments](https://developer.apple.com/safari/) are now enabled by default in Safari 27 on visionOS — websites can have backgrounds, just like apps. This means web backgrounds can extend beyond the viewport into the spatial environment.

**CryptoDuels implication**: the lobby background can extend spatially when viewed on visionOS — the brand environment becomes part of the gaming experience, not just a flat background.

### 6.3 Wide-Aspect Windows on VisionOS

Safari 27 on visionOS allows windows with wider aspect ratios that naturally curve for more comfortable viewing. For web design: this reinforces that responsive design isn't just about mobile — it's about designing for ANY viewport shape and size.

### 6.4 Touch-First Design (Game Relevance)

WWDC26 session 358 "Make your game great with touch" emphasizes that touch interactions need:
- Large tap targets (minimum 44x44pt)
- Touch feedback (visual press-state)
- Spatial awareness (game elements account for hand occlusion)

**CryptoDuels application**: mobile game buttons in duel flows should be 44x44pt minimum. Touch feedback should use the spring press pattern from section 4.1.

---

## 7. THE PSYCHOLOGICAL LAYER — What Makes It Addictive

### 7.1 Dopamine Is Released on Anticipation, Not Reward

The excitement BEFORE the result hooks the user. Design accordingly:
- **Loading states**: build excitement — pulse, shimmer, accelerating indicator
- **Success states**: celebrate — checkmark springs in with bounce, color flash
- **Failure states**: soft — gentle shake, neutral colors, no red flash

Humans complete things compulsively. Use progress indicators, step trackers, and collection fills to trigger micro-completions. Make the next step feel ACHIEVABLE, not distant.

### 7.2 Anticipation → Reveal → Settle

```
Anticipation:  2-3s of tension (pulse, shimmer, narrowing possibilities)
Reveal:        200-300ms dramatic (scale up, spring bounce 0.3-0.4, glow)
Settle:        500ms gentle (return to rest, context appears)
```

The anticipation phase builds dopamine. The reveal releases it. The settle is the satisfaction. See [references/adaptation-cryptoduels.md](references/adaptation-cryptoduels.md) for CryptoDuels-specific timing (win vs. loss asymmetry).

### 7.3 Consistency Builds Trust — Novelty Creates Delight

Ratio: **95% predictable, 5% surprising**. The button always scales on press (predictable). On special duel outcomes, it might pulse with an emerald glow (novel). Never invert this ratio.

### 7.4 The "Just Right" Principle

| Animation Type | Too Fast | Just Right | Too Slow |
|---------------|----------|------------|----------|
| Button press | < 50ms | 100-150ms | > 250ms |
| Panel slide | < 150ms | 250-350ms | > 500ms |
| Page transition | < 200ms | 300-500ms | > 700ms |
| Loading shimmer | < 500ms cycle | 1-2s cycle | > 3s cycle |
| Success celebration | < 200ms | 400-600ms | > 1000ms |

---

## 8. ANTI-PATTERNS — What Apple NEVER Does

| Anti-pattern | Rule |
|---|---|
| **Gratuitous animation** | If it doesn't help the user understand something, remove it. Parallax, floating particles, auto-playing loops — all burn GPU and add nothing. |
| **Jarring transitions** | Content must NEVER jump. Skeleton placeholders reserve exact space before content loads. |
| **Cognitive overload** | > 5-7 competing elements per viewport = design failure. Reduce, group, or hide behind progressive disclosure. |
| **Generic components** | Buttons in modals ≠ buttons in toolbars. Context-specific padding, weight, and emphasis. One-size-fits-all = template. |
| **Busy layouts** | When a screen feels busy, REMOVE elements — never add dividers or borders. Whitespace creates hierarchy. |
| **`linear` transitions** | `transition: all 0.2s ease` is the mark of a non-designer. Springs for every interactive state. |
| **`prefers-reduced-motion` ignored** | Vestibular disorders are real. Every spring MUST have an opacity-only fallback. Use `useReducedMotion()` from `motion/react`. |
| **Entrance animations on repeat views** | Entrance animations orient users the first time. The second time they are annoying. Cache the seen state, skip on return. |
| **Ignoring device context** | Same UI on mobile/desktop/tablet without adaptation. Apple designs for each device's strengths (session 250: Familiarity & Flexibility). |

---

## 9. IMPLEMENTATION CHECKLIST

> **Full checklist** (20 items): see [references/liquid-glass.md](references/liquid-glass.md) and the Apple HIG checklist (250 principles + 1.6 background-scale + 7 design principles framework).

Key items: spring physics for all motion, `motion/react` imports, `$MotionConfig$` `reducedMotion="user"` at app root, `whileTap` press feedback, asymmetric hover timing, weight-based hierarchy, single accent color, `py-16` minimum padding, layered shadows, elevated dark mode surfaces, `prefers-reduced-motion` + `prefers-reduced-transparency` fallbacks, 7 design principles audit, spatial depth for overlays, 44x44pt touch targets on mobile.

---

## 10. CROSS-REFERENCES

| Skill | Relationship | When to Load |
|-------|-------------|--------------|
| `soft-skill` (high-end-visual-design) | Complementary — visual execution patterns | When implementing specific component aesthetics |
| `taste-skill` (design-taste-frontend) | Complementary — dial system for variance/motion/density | When calibrating design intensity levels |
| `web-design-guidelines` | Complementary — accessibility and compliance audit | When reviewing UI for guidelines compliance |
| `tailwind-v4-shadcn` | Implementation — design tokens and component customization | When building components with Tailwind/shadcn |
| `framer-motion-game-animations` | Implementation — game-specific animation patterns | When building game result/matchmaking animations |
| `landing-page-patterns` | Implementation — marketing page patterns | When building landing/marketing pages |

---

## 11. THE CORE INSIGHT

The difference between "a nice UI" and "an Apple-quality experience" is not visual — it is PHYSICAL. Apple's interfaces feel like they have MASS, WEIGHT, and FRICTION. Elements don't appear — they arrive. They don't disappear — they depart. They don't change state — they transform.

This physicality is achieved through springs, not timers. Through weight contrast, not color contrast. Through generous space, not cramped efficiency. Through one clear action, not a buffet of options. Through 7 principles that guide every decision.

The user should never think "that was a nice animation." They should think "this feels RIGHT." When you achieve that, you have reached Apple-quality design.