---
name: apple-experience-design
description: Deep Apple design philosophy applied to web development. Not surface-level aesthetics — the physics, psychology, and structural principles that make Apple products feel addictive, premium, and satisfying. Covers motion physics, typography hierarchy, information density, micro-interactions, color/material, and the psychological layer.
trigger: "cuando diseñes UI premium, animaciones con peso físico, experiencia tipo Apple, micro-interacciones, o componentes que necesiten sentirse satisfactorios al usar"
scope: frontend
auto_invoke:
  - "diseño premium o tipo Apple"
  - "animaciones con física o spring"
  - "micro-interacciones satisfactorias"
  - "componentes que se sientan vivos"
  - "experiencia de usuario adictiva"
allowed-tools: Read, Edit, Write, Glob, Grep, Bash
metadata:
  author: cryptoduels
  version: 1.1.0
  sources:
    - Apple Human Interface Guidelines (2025-2026)
    - WWDC23 "Animate with Springs"
    - WWDC25 "Design foundations from idea to interface"
    - WWDC25 session 356 "Get to know the new design system" (Liquid Glass)
    - Apple Developer — Liquid Glass Technology Overview (2026)
    - Apple Music web player Liquid Glass redesign (April 2026)
    - Framer Motion documentation
    - UX psychology research on dopamine feedback loops
---

> Verificado: 2026-05-01 (delta: Liquid Glass cross-platform en iOS 26 / macOS Tahoe / iPadOS 26 ya en producción; Apple Music web adopta versión "frosted" web-safe; tab bar shrink-on-scroll y concentricity como patrones canónicos del nuevo HIG)

## Context Economy

> **Lazy-load rule**: Do NOT read reference files upfront. Only load when the specific topic is needed:
> - `references/motion-values.md` — load only when implementing animations, springs, or transitions
> - `references/typography-scale.md` — load only when working with type hierarchy, spacing, or font decisions
> - `references/liquid-glass.md` — load only when implementing translucent chrome, frosted nav/toolbars, mobile bottom-nav with shrink-on-scroll, or any "glass" surface
> - `references/adaptation-cryptoduels.md` — load only when adapting these principles to CryptoDuels-specific contexts (games, USDC, matchmaking)
>
> Reading all sub-files eagerly wastes context tokens and degrades response quality.

---

# The Apple Experience: Deep Design Philosophy for Web

This skill encodes the DEEP principles that make Apple products feel addictive, premium, and satisfying — not surface-level "Apple-style" (white backgrounds, glassmorphism, rounded corners). That is AI slop.

The real Apple experience is about: physics that feel real, hierarchy that guides without effort, space that communicates respect, feedback that creates dopamine, and restraint that makes every element feel intentional.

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

Apple (since iOS 17/WWDC23) simplified springs to just TWO parameters:
- **Duration** (perceptual): How long the animation FEELS, not its actual duration
- **Bounce**: From `-1.0` (fully flattened) to `1.0` (maximum overshoot)

This maps to Framer Motion as:

```tsx
// Apple "smooth" — default iOS transition feel
transition={{ type: "spring", duration: 0.5, bounce: 0 }}

// Apple "snappy" — quick interactive feedback
transition={{ type: "spring", duration: 0.35, bounce: 0.15 }}

// Apple "bouncy" — playful, celebratory
transition={{ type: "spring", duration: 0.6, bounce: 0.3 }}

// Apple "interactive" — gesture-driven, ultra-responsive
transition={{ type: "spring", duration: 0.15, bounce: 0 }}
```

> **See** `references/motion-values.md` for the low-level physics model (stiffness/damping/mass) and the complete mapping table with conversion formulas.

### 1.4 The Five Motion Principles

1. **Function, not decoration.** Every animation must answer: "what does this help the user understand?" If the answer is "nothing, it just looks cool" — remove it. Apple HIG: "Don't use animation for the sake of using animation."
2. **Preserve spatial continuity.** When an element appears, the user must understand WHERE from; when it disappears, WHERE to. No popping into existence — use shared element transitions (Framer Motion `layoutId`) to morph origin to destination.
3. **Respect physical laws.** Slides down from top → dismissible by sliding back up. Enters from right → exits to right. Violating spatial consistency disorients users.
4. **Communicate hierarchy.** Primary content animates with more weight (slower, spring); secondary faster with less bounce; background barely animates. Duration itself tells the user what matters.
5. **Interruptible always.** If a user taps mid-transition, the element redirects smoothly from its current position — never snap, never restart. Springs handle velocity continuity natively; durations don't.

### 1.5 Gesture-Driven Motion

Apple's direct manipulation principle: the UI responds to touch/click as if it is physical. The element follows the finger/cursor in real-time, with spring physics applied to the RELEASE, not the drag. Use Framer Motion's `drag` + `dragElastic` (rubber-banding at edges) + `dragTransition` (momentum on release with `power`/`timeConstant`/`bounceStiffness`/`bounceDamping`). See `references/motion-values.md` for the canonical configuration.

### 1.6 Deceleration & Momentum

When you flick a scroll view in iOS, it doesn't stop instantly — it decelerates naturally, like a ball rolling on a surface. This deceleration follows an exponential decay curve, not a linear one. The faster you flick, the further it travels.

At boundaries, Apple uses **rubber banding** — the content stretches slightly past the edge, then springs back. This gives the user physical feedback that they've reached the limit, without a jarring hard stop.

For web: use `overscroll-behavior: contain` to prevent browser bounce, then implement custom rubber-banding with springs if needed.

### 1.7 When NOT to Animate

- State changes that the user initiated and expects: toggle ON/OFF should be near-instant (100-150ms)
- Repeated actions: if a user clicks a button 10 times, the animation should not make them wait 10 times
- Content-critical transitions: loading states should appear immediately, not fade in
- User preference: respect `prefers-reduced-motion` for DECORATIVE animations (parallax, background, celebratory bounces). **CryptoDuels exception**: navigational scroll (logo scroll-to-top, anchor scroll) ALWAYS animates 600ms easeInOutCubic regardless — Windows enables `reduced-motion` by default without user awareness, and scroll is spatial orientation, not decoration.

```css
/* Apply to decorative animations only — NOT to navigational scroll */
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after {
    animation-duration: 0.01ms !important;
    transition-duration: 0.01ms !important;
  }
}
```

---

## 2. TYPOGRAPHY & HIERARCHY — Weight Over Color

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

Apple's text styles follow a mathematical relationship, not arbitrary sizes. The progression is roughly a **1.2 minor third** ratio between adjacent sizes:

| Text Style | Size | Weight | Use |
|-----------|------|--------|-----|
| Large Title | 34px | Bold (700) | Screen titles, major headings |
| Title 1 | 28px | Bold (700) | Section headers |
| Title 2 | 22px | Bold (700) | Subsection headers |
| Title 3 | 20px | Semibold (600) | Group headers |
| Headline | 17px | Semibold (600) | Emphasized body text |
| Body | 17px | Regular (400) | Primary content |
| Callout | 16px | Regular (400) | Secondary content |
| Subhead | 15px | Regular (400) | Tertiary content |
| Footnote | 13px | Regular (400) | Annotations, metadata |
| Caption 1 | 12px | Regular (400) | Labels, captions |
| Caption 2 | 11px | Regular (400) | Minimum legible size |

> **See** `references/typography-scale.md` for the full mapping to Tailwind classes and CryptoDuels tokens.

### 2.4 Negative Space Makes Text "Expensive"

The difference between a $10 template and a $150k agency build is whitespace. Apple's type never feels cramped. The padding AROUND text is what makes it feel premium:

- Section padding: minimum `py-16 md:py-24` — double what feels "enough"
- Between heading and body: `mt-4 md:mt-6` — not `mt-2`
- Between paragraphs: `space-y-4 md:space-y-6`
- Max content width: `max-w-[65ch]` for body, `max-w-[20ch]` for large headlines

The feeling of "expensive" design comes from having MORE space than necessary. Cheap designs fill every pixel. Premium designs let elements breathe.

---

## 3. INFORMATION DENSITY & BREATHING ROOM

### 3.1 Content-First: Strip Everything That Doesn't Serve

Apple's approach: for any screen, identify the ONE thing the user is trying to do. Everything that doesn't directly serve that goal is noise. Remove it or hide it behind progressive disclosure.

**The audit**: Look at any screen and ask:
1. What is the user's primary goal here?
2. Which elements directly serve that goal?
3. Everything else — can it be hidden behind "more", revealed on hover/expand, or removed entirely?

### 3.2 Progressive Disclosure

Show only what's essential at first glance. Reveal complexity as the user asks for it. This is not "hiding features" — it's respecting the user's cognitive bandwidth.

Implementation patterns:
- **Expandable sections**: collapsed by default, expand with spring animation
- **Contextual menus**: secondary actions behind a "more" button
- **Drill-down navigation**: summary view → detail view, not everything-on-one-page
- **Smart defaults**: pre-fill the most common choice, let power users change it

### 3.3 One Primary Action Per Screen

Every screen has exactly ONE thing Apple wants you to do. That action is:
- **Visually prominent**: larger, bolder, accent-colored
- **Spatially isolated**: surrounded by more whitespace than anything else
- **Positionally consistent**: bottom of the screen on mobile (thumb reach), top-right on desktop

Secondary actions are visually subdued: smaller, neutral-colored, text-only or ghost buttons. They exist but don't compete.

### 3.4 The Whitespace Hierarchy

```
Page margins:     px-4 md:px-8 lg:px-16    (increases with screen size)
Section gaps:     py-16 md:py-24 lg:py-32   (generous vertical rhythm)
Card padding:     p-6 md:p-8                (internal breathing room)
Content groups:   space-y-8 md:space-y-12   (between logical groups)
Related items:    space-y-2 md:space-y-3    (within a group)
```

The ratio matters: the gap BETWEEN groups should be 3-4x the gap WITHIN groups. This creates visual clustering that the brain interprets as hierarchy without any lines or borders.

---

## 4. MICRO-INTERACTIONS & FEEDBACK

### 4.1 The Physical Press

When you tap a button on iOS, it scales down slightly (to ~0.97) and bounces back with a spring. This simulates the physical sensation of pressing a button. The brain interprets this as "my action was received."

```tsx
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

Every state change needs a transition that explains what happened:

| Transition | Animation | Duration |
|-----------|-----------|----------|
| Loading → Content | Fade in + slight slide up | 300ms spring |
| Content → Error | Shake + red accent pulse | 400ms spring, bounce: 0.3 |
| Error → Recovery | Fade error out, slide content back | 250ms spring |
| Empty → First item | Scale from 0.95 + fade | 350ms spring |
| Idle → Active | Accent color spring + scale 1.02 | 200ms spring |
| Hover enter | Slight elevation (shadow increase) | 150ms spring |
| Hover exit | Return to base | 200ms spring (slower = more natural) |

**Key insight**: hover EXIT should be slightly slower than hover ENTER. Entering a state is quick (the user is acting), leaving is gradual (returning to rest). This asymmetry feels natural because it mirrors how physical objects behave — fast push, slow settle.

### 4.3 Direct Manipulation

The UI must respond to the user's input AS they interact, not AFTER. This means:
- Drag: element follows finger/cursor in real-time, physics on release
- Long press: visual feedback starts at 100ms, completes at 500ms
- Scroll: content moves 1:1 with input, momentum on release
- Pinch/zoom: immediate response, spring settle to final size

### 4.4 Shadows That Create Depth

Apple's shadows are not `box-shadow: 0 4px 8px rgba(0,0,0,0.1)`. They use LAYERED shadows — multiple shadows at different offsets and blurs to simulate realistic light diffusion:

```css
/* Apple-style layered shadow (elevation level 1) */
--shadow-sm:
  0 1px 2px rgba(0, 0, 0, 0.04),
  0 1px 3px rgba(0, 0, 0, 0.06);

/* Elevation level 2 — cards, popovers */
--shadow-md:
  0 2px 4px rgba(0, 0, 0, 0.03),
  0 4px 8px rgba(0, 0, 0, 0.04),
  0 8px 16px rgba(0, 0, 0, 0.05);

/* Elevation level 3 — modals, floating elements */
--shadow-lg:
  0 4px 8px rgba(0, 0, 0, 0.03),
  0 8px 16px rgba(0, 0, 0, 0.04),
  0 16px 32px rgba(0, 0, 0, 0.05),
  0 32px 64px rgba(0, 0, 0, 0.06);
```

In dark mode, shadows are less visible — use **surface color elevation** (lighter surfaces = higher elevation) instead. Shadows become subtle separators rather than depth cues.

### 4.5 Focus and Hover States

Apple's focus/hover states are **intentional, not generic**:
- Focus ring: 2px offset, accent color, `focus-visible` (not `focus`)
- Hover: subtle background color shift + slight shadow increase — NOT a color change on the text
- Active/pressed: scale down 0.97 + shadow decrease (pressing INTO the surface)
- Selected: accent background at low opacity + accent border

The hover state should feel like the element is LIFTING toward your finger — slight elevation increase via shadow, subtle background lightening.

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

Liquid Glass is Apple's cross-platform material system since WWDC25, now live in production across iOS 26, iPadOS 26, macOS Tahoe 26, watchOS 26, tvOS 26 (2026). It is NOT glassmorphism — it is a dynamic material with translucency, refraction, real-time specular highlights, and adaptive saturation. Apple itself ships a heavily muted "frosted" version for web (see Apple Music web player redesign, April 2026) because Metal-grade refraction and specular cannot be matched in CSS.

Quick web-safe baseline (use only on fixed/sticky chrome, never on scrolling content):

```css
/* Liquid Glass — web-safe baseline */
.liquid-glass {
  background: color-mix(in oklab, var(--background) 60%, transparent);
  backdrop-filter: blur(24px) saturate(140%);
  -webkit-backdrop-filter: blur(24px) saturate(140%);
  border: 1px solid color-mix(in oklab, var(--foreground) 8%, transparent);
  box-shadow: inset 0 1px 0 color-mix(in oklab, var(--foreground) 10%, transparent);
}
```

**Three rules that matter most**:
- **Performance**: `backdrop-filter` ONLY on `position: fixed`/`sticky` chrome. NEVER on cards inside scroll lists — it forces continuous GPU repaints.
- **Legibility**: never put body text directly on glass over busy backgrounds. Respect `prefers-reduced-transparency` with a solid fallback (Apple does — so do we).
- **Concentricity**: nested rounded shapes share a corner-radius relationship — outer radius minus padding equals inner radius. Mismatched radii is the #1 tell that an interface "is not Apple."

> **See** `references/liquid-glass.md` for the complete pattern: tab bar shrink-on-scroll, the legibility trap (Apple's own beta walkback), the full performance matrix, and the CryptoDuels application map (where we use it, where we don't).

### 5.4 Color Temperature

Apple's dark mode has a slight COOL bias — blues and purples recede, warm colors (orange, red) pop. This is intentional: it mimics nighttime color temperature where cool light feels natural and warm accents draw attention.

For CryptoDuels: our emerald accent against cool-neutral dark backgrounds follows this principle — the warm-leaning green pops against the cool dark base.

---

## 6. THE PSYCHOLOGICAL LAYER — What Makes It Addictive

### 6.1 Designing for Dopamine (Ethically)

Dopamine is released on ANTICIPATION, not reward. The excitement BEFORE the result is what hooks the user. This means:

- **Loading states should build excitement**: a subtle pulse, a progress indicator that accelerates near the end, a shimmer that suggests something is coming
- **Success states should CELEBRATE**: a brief burst of motion, a checkmark that springs in with bounce, a color flash
- **Failure states should be SOFT**: no harsh red flash, instead a gentle shake and a supportive message

### 6.2 The Completion Loop

Humans are wired to complete things. Apple exploits this with:
- **Progress indicators**: rings that fill, bars that advance, steps that check off
- **Streaks**: daily activity rings on Apple Watch
- **Collections**: filling a library, completing a set

Each completion triggers a micro-dopamine hit. The key is making the next completion feel ACHIEVABLE — not too far away.

### 6.3 Anticipation > Result

The animation BEFORE revealing a result should be longer and more dramatic than the result itself. This builds anticipation:

```
Wait state:     2-3 seconds of building tension (pulse, rotate, shimmer)
Reveal:         200-300ms dramatic reveal (scale up, bounce, glow)
Settle:         500ms gentle settle to resting state
```

The anticipation phase is where dopamine builds. The reveal is the release. The settle is the satisfaction.

### 6.4 Consistency Creates Trust, Novelty Creates Delight

Every interaction should be PREDICTABLE in its behavior but occasionally SURPRISING in its detail:
- The button always scales down on press (predictable)
- But on special occasions, it might pulse with a subtle glow (novel)
- Navigation always slides from the same direction (predictable)
- But the first time you discover a feature, it might have a special entrance (novel)

The ratio: 95% predictable, 5% delightful surprise.

### 6.5 The "Just Right" Principle

Apple's animations are never too fast (feels rushed, unreliable) or too slow (feels sluggish, broken). There is a "just right" zone:

| Animation Type | Too Fast | Just Right | Too Slow |
|---------------|----------|------------|----------|
| Button press | < 50ms | 100-150ms | > 250ms |
| Panel slide | < 150ms | 250-350ms | > 500ms |
| Page transition | < 200ms | 300-500ms | > 700ms |
| Loading shimmer | < 500ms cycle | 1-2s cycle | > 3s cycle |
| Success celebration | < 200ms | 400-600ms | > 1000ms |

---

## 7. ANTI-PATTERNS — What Apple NEVER Does

### 7.1 No Gratuitous Animation
If an animation doesn't help the user understand something, remove it. Parallax backgrounds, floating particles, and auto-playing animations are decoration, not design. They burn GPU and add nothing to comprehension.

### 7.2 No Jarring Transitions
Content must NEVER jump. If the layout shifts because new content loaded, that's a bug. Use skeleton placeholders that match the exact dimensions of incoming content. Reserve space in advance.

### 7.3 No Cognitive Overload
If there are more than 5-7 things competing for attention on a single screen, the design has failed. Reduce, group, or hide behind progressive disclosure.

### 7.4 No Generic Components
Every component should feel crafted for its context. A button in a modal has different padding than a button in a toolbar. A card in a game selection screen has different emphasis than a card in settings. One-size-fits-all components feel lazy and template-like.

### 7.5 No "Busy" Layouts
If a screen feels busy, the answer is ALWAYS to remove elements, never to add dividers or borders. Whitespace and grouping create hierarchy — lines and borders create clutter.

### 7.6 No Animation Without prefers-reduced-motion
Every animation must be wrapped in a reduced-motion check. Users with vestibular disorders can be physically harmed by motion. Opacity and color transitions are acceptable fallbacks.

### 7.7 No Entrance Animations on Repeat Views
The first time a user sees a screen, entrance animations orient them. The second time, those same animations are annoying. Cache whether the user has seen the view and skip entrance animations on return visits.

---

## 8. IMPLEMENTATION CHECKLIST

Before shipping any UI component, verify:

- [ ] All motion uses spring physics (no `ease-in-out`, no `linear` except spinners)
- [ ] Interactive elements have `whileTap={{ scale: 0.97 }}` or equivalent press feedback
- [ ] Hover exit is slower than hover enter (asymmetric timing)
- [ ] Typography hierarchy uses weight/size, not color, for primary structure
- [ ] ONE accent color marks interactivity — nothing else uses it
- [ ] Section padding is minimum `py-16` — the layout breathes
- [ ] Shadows are layered (2-3 levels), not single `box-shadow`
- [ ] Dark mode uses elevated surfaces, not just flat backgrounds
- [ ] `prefers-reduced-motion` is respected — opacity-only fallback exists
- [ ] Loading states appear immediately — no delay before showing feedback
- [ ] Content never jumps — skeleton placeholders reserve exact space
- [ ] Primary action is visually dominant — secondary actions recede
- [ ] Max 5-7 competing elements per viewport
- [ ] Elements enter FROM somewhere and exit TO somewhere (spatial continuity)
- [ ] Animations are interruptible (spring-based, not duration-locked)

---

## 9. CROSS-REFERENCES

| Skill | Relationship | When to Load |
|-------|-------------|--------------|
| `soft-skill` (high-end-visual-design) | Complementary — visual execution patterns | When implementing specific component aesthetics |
| `taste-skill` (design-taste-frontend) | Complementary — dial system for variance/motion/density | When calibrating design intensity levels |
| `web-design-guidelines` | Complementary — accessibility and compliance audit | When reviewing UI for guidelines compliance |
| `tailwind-v4-shadcn` | Implementation — design tokens and component customization | When building components with Tailwind/shadcn |
| `framer-motion-game-animations` | Implementation — game-specific animation patterns | When building game result/matchmaking animations |
| `landing-page-patterns` | Implementation — marketing page patterns | When building landing/marketing pages |

---

## 10. THE CORE INSIGHT

The difference between "a nice UI" and "an Apple-quality experience" is not visual — it is PHYSICAL. Apple's interfaces feel like they have MASS, WEIGHT, and FRICTION. Elements don't appear — they arrive. They don't disappear — they depart. They don't change state — they transform.

This physicality is achieved through springs, not timers. Through weight contrast, not color contrast. Through generous space, not cramped efficiency. Through one clear action, not a buffet of options.

The user should never think "that was a nice animation." They should think "this feels RIGHT." When you achieve that, you have reached Apple-quality design.
