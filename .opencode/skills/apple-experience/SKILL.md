---
name: apple-experience-design
description: Deep Apple design philosophy applied to web development. Covers motion physics, typography hierarchy, information density, micro-interactions, color/material, Liquid Glass (material system + transparency slider), WWDC26 7 design principles, spatial computing, psychological UX, SF Symbols 7 / icon dynamic properties, and Apple Accessibility 2026 (5 domains, Assistive Access, Voice Control).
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
  version: 2.1.0
  sources:
    - WWDC26 session 250 "Principles of great design" — 7 design principles (Purpose, Agency, Responsibility, Familiarity, Flexibility, Simplicity, Craft, Delight)
    - WWDC26 session 102 "Platforms State of the Union" — Liquid Glass refinements, iOS 27
    - Apple Human Interface Guidelines — Design Principles page (added WWDC26)
    - Apple Developer — Liquid Glass Technology Overview (WWDC26 refinements)
    - Motion v13 docs — `animateView()` from "motion", `useSpring` frame-rate fix, `skipInitialAnimation`, `MotionConfig` reducedMotion
    - Tailwind CSS v4.2.4 — achromatic oklch color model, @theme inline, CSS-first config
    - VisionOS 27 session 287 — Spatial Preview, Web Environments in Safari 27
    - iOS 26.1 Motion Design Guide
    - WWDC26 "Make your game great with touch" session 358
    - Apple SF Symbols 7 — dynamic icon properties, Icon Composer beta, unified design tokens
    - Apple Accessibility 2026 — 5 domains (Vision, Speech, Mobility, Cognitive, Hearing), Assistive Access, enhanced Voice Control
---

> Verificado: 2026-08-26 (v2.1.0: corrected Tailwind → 4.2.4, Motion → v13.1.0; added SF Symbols 7 / icon dynamic properties, Apple Accessibility 2026 5 domains. Score frescura 95/100: Liquid Glass design system fully covered, accessibility additions relevant, no breaking changes)

## Context Economy

> Lazy-load: `references/liquid-glass.md` solo para glass/frosted nav/toolbars/shrink-on-scroll. `references/adaptation-cryptoduels.md` para CryptoDuels-specific contexts. `references/motion-values.md` solo para spring presets y animacion.

---

# Apple Experience Design for Web

Real Apple = physics that feel real, hierarchy that guides without effort, space that communicates respect, feedback that creates dopamine, restraint that makes every element intentional. NOT white backgrounds + glassmorphism + rounded corners (AI slop).

---

## 0. THE 7 DESIGN PRINCIPLES

[Source: WWDC26 session 250](https://developer.apple.com/videos/play/wwdc2026/250/) · [HIG](https://developer.apple.com/design/human-interface-guidelines/design-principles)

| Principle | Core idea | CryptoDuels application |
|-----------|-----------|------------------------|
| **Purpose** | Every feature asks for time, attention, trust | One clear winning condition per game. No feature bloat — instant vs skill serve specific preferences. |
| **Agency** | People in control. Forgiveness: easy undo, confirm destructive | Players choose their duels. Cancel before match confirmation. Never lock USDC mid-decision. |
| **Responsibility** | Privacy as human right. Protect well-being. Anticipate harm | Never expose opponent's full address pre-match (CWE-359). No result claims without on-chain verification. Clear risk disclosure. |
| **Familiarity** | Use existing knowledge. Metaphors, consistency | Reuse Web3 standards (SiWE login, wallet connect, USDC approve). Don't reinvent onboarding. Consistent: "things that look the same should work the same." |
| **Flexibility** | Design for every context: device, ability, situation | Responsive + reduced motion + reduced transparency. Wallet + Waypoint + hardware wallet support. |
| **Simplicity** | Frictionless. Concise language, strong hierarchy, affordances | One primary action per screen in game flows. Progress indicators: approve → confirm → resolve → collect. |
| **Craft** | Uncompromising attention to detail. Longevity, iterate | Spring-animated results. Consistent border-radius relationships. Iterative polish on every screen. |

**Delight** is NOT confetti. It is "the natural result of getting everything else right" (WWDC26:250 @time=947). Emerges from all six principles above.

---

## 1. MOTION & PHYSICS

### 1.1 Springs vs Bezier Curves

Springs model real-world physics: **continuous position and velocity**. Bezier curves have sharp velocity changes at start/end = mechanical. Springs feel natural (mass, stiffness, damping → our evolved expectation of physical objects).

**Rule**: Every movement has WEIGHT — physical object with inertia, momentum, and friction, not a CSS property changing from A to B.

### 1.2 Spring Types

| Type | Physics | Bounce | Use |
|------|---------|--------|-----|
| **Bouncy** | Underdamped | `> 0` | Playful confirmations, celebrations |
| **Smooth** | Critically damped | `= 0` | Most UI transitions — panels, modals, navigation |
| **Flattened** | Overdamped | `< 0` | Subtle backgrounds, non-interactive |

### 1.3 Presets (Apple v4 → Motion physics)

| Preset | duration | bounce | stiffness | damping | Use |
|--------|----------|--------|-----------|---------|-----|
| `snappy` | 0.35 | 0.15 | 322 | 30.5 | Quick interactive feedback |
| `smooth` | 0.5 | 0 | 158 | 25.1 | Default UI transitions |
| `gentle` | 0.7 | 0 | 80.6 | 17.9 | Panel reveals, modals |
| `bouncy` | 0.6 | 0.3 | 109.7 | 14.7 | Celebrations, attention |
| `playful` | 0.5 | 0.4 | 158 | 15.1 | Game results, achievements |
| `interactive` | 0.15 | 0 | 1755 | 83.8 | Gesture-driven, ultra-responsive |
| `crisp` | 0.3 | 0 | 322 | 35.9 | Sharp, fast UI (new v12) |

> Full code examples: [references/motion-values.md](references/motion-values.md)

### 1.4 Five Motion Principles

1. **Function, not decoration.** "What does this help the user understand?" If "nothing, looks cool" — remove it.
2. **Preserve spatial continuity.** Shared element transitions (`layoutId`) — no popping into existence.
3. **Respect physical laws.** Slides down → dismissible by sliding back. Enters right → exits right.
4. **Communicate hierarchy.** Primary content: more weight (slower spring). Secondary: faster, less bounce. Background: barely animates. Duration itself signals importance.
5. **Interruptible always.** Tap mid-transition → redirect from current position, never snap. Springs handle velocity continuity natively.

### 1.5 Gesture-Driven Motion

Direct manipulation: UI follows finger/cursor in real-time, spring physics on **RELEASE** (not drag). Use `drag` + `dragElastic` (rubber-banding) + `dragTransition` (`power`/`timeConstant`/`bounceStiffness`/`bounceDamping`).

### 1.6 iOS 27 Background-Scale (Overlay Depth)

When a modal/sheet opens, the **background screen scales down** (`scale: 0.96`) and darkens. New layer floating above content — spatial depth is real.

**CryptoDuels**: match-found modals, game result sheets, deposit/withdraw flows.

Rules: scale `0.95-0.97`, darken with `opacity: 0.7` on background (NOT black overlay div), spring `smooth` preset, same spring for both elements.

### 1.7 Deceleration & Momentum

Flick scroll: exponential decay, not linear. At boundaries: **rubber banding** — content stretches past edge, then springs back. Web: `overscroll-behavior: contain`, custom rubber-banding with springs.

### 1.8 When NOT to Animate

- Toggle ON/OFF: near-instant (100-150ms) — user initiated
- Repeated actions: don't make user wait 10x for 10 clicks
- Content-critical: loading states appear immediately
- `prefers-reduced-motion`: decorative animations only. CryptoDuels exception: navigational scroll always 600ms easeInOutCubic.

### 1.9 Site-Wide Reduced Motion

`MotionConfig` at app root:

```tsx
import { motion, MotionConfig } from "motion/react";

function AppProvider({ children }: { children: React.ReactNode }) {
  return (
    <MotionConfig reducedMotion="user">
      {/* Transform/layout disabled when Reduced Motion enabled.
          opacity/color transitions still play. */}
      {children}
    </MotionConfig>
  );
}
```

Options: `"user"` (respect OS, recommended), `"always"` (debug/accessibility-first), `"never"` (default if unset).

### 1.10 Liquid Glass Refinements (WWDC26)

1. **Transparency slider**: continuous opaque → clear. Web: graduated `prefers-reduced-transparency` (frostier first: `background: color-mix(in oklab, var(--background) 85%, transparent)`, then solid only if `prefers-contrast: more`).
2. **Contrast boost**: diffuses complex content behind glass. Web: increase blur from 24px → 28px on image-heavy backgrounds.
3. **macOS 27 sidebar refraction**: extends to full window edge, icons retain color.
4. **Uniform toolbar**: consistent border-radius across apps. Web: same radius for horizontal toolbars as parent container.

Web rules: NEVER glass on glass (max 2 stacked glass layers), text always on solid layer not directly on glass.

> Full CSS: [references/liquid-glass.md](references/liquid-glass.md)

### 1.11 animateView() — Scroll-Driven (Motion v13)

```tsx
import { animateView } from "motion"; // NOT "motion/react"

animateView(element => {
  element.animate(
    { opacity: [0, 1], scale: [0.95, 1] },
    { duration: 0.5, easing: "spring(stiffness: 200, damping: 20)" }
  );
});
```

For landing-page scrolltellings and game-list reveals. In-game UI: stick to `useAnimate`/`AnimatePresence`.

---

## 0.5 SF SYMBOLS 7 & ICON DYNAMIC PROPERTIES

[Source: Apple Developer — SF Symbols 7](https://developer.apple.com/sf-symbols/)

SF Symbols 7 introduces **dynamic icon properties** (Icon Composer beta): icons that adapt color, weight, and style to their context. For web development:

- **Color adaptivity**: icons inherit `currentColor` — automatically match accent or neutral
- **Weight scaling**: system icons adjust weight to match surrounding text hierarchy
- **Unified token system**: SF Symbols aligns with Apple's design tokens → consistent sizing, stroke-width, visual weight

**CryptoDuels application**:
- Game icons (CoinFlip, Dice, HigherLower): use icons that adapt to dark/light mode automatically
- Never hardcode icon color — use CSS `color` inheritance so they follow accent rules
- Icon sizing: match to typographic scale (16px body, 20px section, 24px hero)
- Prefer outline/variable-weight icons over solid for flexibility

---

## 0.6 APPLE ACCESSIBILITY 2026

[Source: Apple Accessibility 2026](https://developer.apple.com/accessibility/)

Apple's accessibility framework now spans **5 domains**:

| Domain | Key features | Web equivalent |
|--------|-------------|----------------|
| **Vision** | VoiceOver, Dynamic Type, Assistive Access | `aria-*`, `prefers-reduced-motion`, large text |
| **Speech** | Voice Control, Switch Control | Keyboard navigation, voice input |
| **Mobility** | Head tracking, Eye tracking | Focus management, large hit targets (44px+) |
| **Cognitive** | Assistive Access (simplified mode), Reading Writing Tools | Progressive disclosure, clear language, predictable UI |
| **Hearing** | Hearing Device support, Audio Transparency | Visual alternatives to audio cues, captions |

**Assistive Access** (cognitive domain): simplified interface with reduced complexity, larger targets, no animations. For web: consider a "simplified mode" toggle that reduces motion, increases target sizes, and simplifies navigation.

**Voice Control enhanced**: system-wide voice commands. For web: ensure all interactive elements have `aria-label` and are keyboard-accessible.

**CryptoDuels application**:
- Game UI: all interactive elements ≥ 44px touch targets (mobile)
- Game results: visual + haptic + audio feedback (not visual-only)
- Wallet flows: clear error states with non-color-only indicators
- Never rely on color alone to convey state (use icons + text too)
- `prefers-reduced-transparency` fallback for glass surfaces

---

## 2. TYPOGRAPHY & HIERARCHY

### 2.0 Tailwind v4 Achromatic

Achromatic colors use true oklch (chroma=0) → perceptually uniform steps. `bg-gray-50` is lighter, `bg-gray-900` darker. **CryptoDuels**: audit dark mode surface tokens against oklch values. If surface-to-text contrast dropped below 4.5:1 or 3:1, adjust surface lightness 2-3 oklch points.

[Source: Tailwind CSS v4 documentation](https://tailwindcss.com/docs)

### 2.1 Typography Philosophy

- **Headlines (Outfit)**: `tracking-tighter leading-none` — natural proportions, not loose spacing
- **Body (Geist Sans)**: `leading-relaxed max-w-[65ch]` — comfortable rhythm
- **Data (Geist Mono)**: `tabular-nums` — vertical number alignment

### 2.2 Weight > Color for Hierarchy

```
// WRONG: Large blue bold / Med gray / Small light-gray
// RIGHT:         Large bold 700 / Med regular 400 / Small regular 400 — SAME color
```

Title and subtitle use THE SAME color — hierarchy from weight and size. Color is reserved for ONE thing: interactive accent.

### 2.3 Negative Space Makes Text "Expensive"

- Section padding: `py-16 md:py-24` — double what feels "enough"
- Heading → body: `mt-4 md:mt-6` (not `mt-2`)
- Between paragraphs: `space-y-4 md:space-y-6`
- Max width: `max-w-[65ch]` body, `max-w-[20ch]` headline

Premium = MORE space than necessary. Cheap designs fill every pixel.

---

## 3. INFORMATION DENSITY

### 3.1 One Goal Per Screen

Identify the ONE thing. Everything else is noise — remove or hide behind progressive disclosure (spring-animated expand, contextual menus, drill-down).

### 3.2 One Primary Action Per Screen

**Visually prominent** (larger, bolder, accent-colored), **spatially isolated** (more whitespace), **positionally consistent** (bottom-mobile, top-right-desktop). Secondary = text-only or ghost.

### 3.3 Whitespace Hierarchy

Gap BETWEEN groups = 3-4x gap WITHIN groups. No borders needed — whitespace creates clustering.

```
Cards: p-6 md:p-8      | Group gaps: space-y-8 md:space-y-12
Related items: space-y-2 md:space-y-3
```

---

## 4. MICRO-INTERACTIONS & FEEDBACK

### 4.1 Physical Press

Button scales to `0.97` then bounces back with spring. Simulates physical button press. Brain: "my action was received."

```tsx
import { motion } from "motion/react";

<motion.button
  whileTap={{ scale: 0.97 }}
  transition={{ type: "spring", stiffness: 400, damping: 17 }}
/>
```

Rules: scale `0.97-0.98` (not cartoonish), spring (not duration), press INSTANT (high stiffness), release slightly slower (natural rebound).

### 4.2 State Transitions

| Transition | Animation | Timing |
|-----------|-----------|--------|
| Loading → Content | Fade in + slide up (y: 8→0) | 300ms spring |
| Content → Error | Shake (x: [0,-8,8,-4,4,0]) | 400ms bounce: 0.3 |
| Empty → First item | Scale 0.95→1 + fade | 350ms spring |
| Hover enter | Shadow + background lift | 150ms spring |
| Hover exit | Return to base | 200ms spring — **slower than enter** |

**Key insight**: hover EXIT slower than ENTER. Fast push, slow settle — mirrors physical objects.

### 4.3 Shadows & Depth

- Dark mode: use **surface color elevation** (lighter = higher), not shadows
- Elevation levels: `--background-subtle` < `--card` < `--muted` (10-15 lightness points apart)
- Shadow: ONLY on `position: fixed`/`sticky` chrome — never on scroll-list cards (GPU cost)

### 4.4 Focus/Hover States

- **Focus**: `2px ring`, accent, `focus-visible` only
- **Hover**: background + shadow lift — never text color change (element LIFTING toward finger)
- **Active**: scale 0.97 + shadow decrease (pressing INTO surface)
- **Selected**: accent at 10-20% opacity + accent border

---

## 5. COLOR & MATERIAL

### 5.1 Dark Mode ≠ #000000

| Surface | Apple | CryptoDuels Token |
|---------|-------|-------------------|
| Base bg | `#000000` (OLED) | `--background` |
| Primary elevated | `#1C1C1E` | `--background-subtle` |
| Secondary elevated | `#2C2C2E` | `--card` |
| Tertiary elevated | `#3A3A3C` | `--muted` |

Lighter surfaces = "closer". Creates z-axis hierarchy without shadows.

### 5.2 One Accent, Everything Neutral

ONE accent across entire interface. Marks INTERACTIVE only: buttons, links, toggles, active states. Static content NEVER uses accent. Accent at 10-20% opacity for selected backgrounds, full accent for primary CTAs.

### 5.3 Liquid Glass — Three Critical Rules

[Full CSS: references/liquid-glass.md](references/liquid-glass.md)

1. **Performance**: `backdrop-filter` ONLY on fixed/sticky chrome. NEVER on scroll-list cards (continuous GPU repaint).
2. **Legibility**: text on solid layer, never directly on glass over busy backgrounds. WCAG 4.5:1 against worst-case background.
3. **Graduated `prefers-reduced-transparency`**: frostier first (higher background opacity, same blur), solid only if insufficient. Apple ships this.

### 5.4 Color Temperature

Dark mode: slight COOL bias. Blues/purples recede, warm colors (orange, red) pop. CryptoDuels emerald accent on cool-neutral dark backgrounds follows this — warm-leaning green pops against cool base.

---

## 6. SPATIAL COMPUTING — VisionOS Web Extensions

### 6.1 Layered Depth Translation

- Pages = **Windows** (2D, flat, familiar)
- Modals = **Volumes** (layered depth + background-scale, section 1.6)
- Result celebrations = **Immersive** (full-viewport animations that envelop screen)

### 6.2 Touch-First (Game Relevance)

WWDC26 session 358: mobile game buttons ≥ 44x44pt minimum. Touch feedback = spring press pattern (section 4.1).

---

## 7. PSYCHOLOGY — What Makes It Addictive

### 7.1 Dopamine on Anticipation (Not Reward)

- **Loading**: build excitement — pulse, shimmer, accelerating
- **Success**: celebrate — checkmark spring bounce, color flash
- **Failure**: soft — gentle shake, neutral colors, no red flash

Progress indicators trigger micro-completions. Next step must feel ACHIEVABLE.

### 7.2 Anticipation → Reveal → Settle

```
Anticipation:  2-3s tension (pulse, shimmer, narrowing)
Reveal:        200-300ms dramatic (scale up, spring bounce 0.3-0.4, glow)
Settle:        500ms gentle (return to rest, context appears)
```

[references/adaptation-cryptoduels.md](references/adaptation-cryptoduels.md) for timing (win vs. loss asymmetry).

### 7.3 Ratio: 95% predictable, 5% surprising

Button always scales on press (predictable). Special outcomes → emerald pulse (novelty). Never invert.

### 7.4 Timing Table

| Type | Too Fast | Just Right | Too Slow |
|------|----------|------------|----------|
| Button press | < 50ms | 100-150ms | > 250ms |
| Panel slide | < 150ms | 250-350ms | > 500ms |
| Page transition | < 200ms | 300-500ms | > 700ms |
| Shimmer cycle | < 500ms | 1-2s cycle | > 3s cycle |
| Success celebration | < 200ms | 400-600ms | > 1000ms |

---

## 8. ANTI-PATTERNS

| Anti-pattern | Rule |
|---|---|
| **Gratuitous animation** | No understanding value? Remove it. Parallax, floating particles, auto-loops = GPU burn. |
| **Jarring transitions** | Never jump. Skeleton placeholders for exact space before content loads. |
| **Cognitive overload** | > 5-7 competing elements = design failure. Reduce, group, or hide. |
| **Generic components** | Modal buttons ≠ toolbar buttons. Context-specific padding, weight, emphasis. One-size = template. |
| **`linear` transitions** | `transition: all 0.2s ease` = non-designer mark. Springs for every interactive state. |
| **`prefers-reduced-motion` ignored** | Vestibular disorders are real. Every spring MUST have opacity-only fallback. |
| **Entrance animations on repeat views** | First time = orientation. Second time = annoying. Cache seen state, skip on return. |

---

## 9. IMPLEMENTATION CHECKLIST

- [ ] Springs for all interactive motion (not `ease-in-out`, not `linear`)
- [ ] `from "motion"` imports for most animations (NOT `"motion/react"`)
- [ ] `MotionConfig reducedMotion="user"` at app root (`apps/web/src/app/layout.tsx`)
- [ ] `whileTap` press feedback: scale 0.97, spring
- [ ] Hover EXIT slower than ENTER
- [ ] Weight-based hierarchy (font-weight, not color)
- [ ] ONE accent color for ALL interactivity
- [ ] Section padding min `py-16`
- [ ] Layered dark mode surfaces (not flat black)
- [ ] `prefers-reduced-motion` + `prefers-reduced-transparency` graduated fallbacks
- [ ] 7 design principles audit before shipping
- [ ] Background-scale for overlays (0.95-0.97)
- [ ] 44x44pt touch targets on mobile
- [ ] `backdrop-filter` only on fixed/sticky (never scroll-list cards)
- [ ] Text on solid layer, never directly on glass
- [ ] Icons use `currentColor` inheritance (not hardcoded color)
- [ ] Interactive elements ≥ 44px on mobile
- [ ] Non-color-only state indicators (icons + text + color)

See [references/implementation-checklist.md](references/implementation-checklist.md) for full 20-item checklist.