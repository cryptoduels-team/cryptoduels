# Motion Values Reference

> **Motion v12 (2026)**: `framer-motion` fue renombrado a `motion`. Usar `import { motion, useSpring, useScroll } from "motion/react"` en todos los archivos. El paquete npm es `motion@^12` (12.42.2 a julio 2026). No hay breaking changes de API para React — solo el import path.
> Fixs relevantes en v12:
> - `useSpring` ya no varía por framerate (60Hz vs 120Hz) — comportamiento consistente en dispositivos de 90/120Hz
> - `useSpring` añade `skipInitialAnimation` (v12.36.0) para omitir la animación inicial al montar
> - `animateView()` API disponible desde core (julio 2026) — View Transition API sin dolor
> - Hover collision detection mejorado (junio 2026) — fast pointer movements no pierden elements
> - `visualDuration` param para spring tuning fácil (reemplaza duration+stiffness combos)
> - `restDelta`/`restSpeed` para control preciso de cuándo la spring se detiene

Complete mapping of Apple spring parameters to Motion (ex Framer Motion), with specific configs for common UI patterns.

## Apple → Framer Motion Parameter Mapping

### Conversion Formulas

From Apple's `duration` + `bounce` (iOS 17+) to physics params:

```
mass = 1
stiffness = (2 * PI / duration)^2
damping (bounce >= 0) = ((1 - bounce) * 4 * PI) / duration
damping (bounce < 0)  = (4 * PI) / (duration * (1 + bounce))
```

> Note: These are the CORRECTED formulas from Apple Developer Forums. The equations shown in the WWDC23 "Animate with Springs" session contain errors.

### Pre-Computed Presets

| Preset Name | duration | bounce | stiffness | damping | mass | Use Case |
|-------------|----------|--------|-----------|---------|------|----------|
| `snappy` | 0.35 | 0.15 | 322 | 30.5 | 1 | Quick interactive feedback |
| `smooth` | 0.5 | 0 | 158 | 25.1 | 1 | Default UI transitions |
| `gentle` | 0.7 | 0 | 80.6 | 17.9 | 1 | Panel reveals, modals |
| `bouncy` | 0.6 | 0.3 | 109.7 | 14.7 | 1 | Celebrations, attention |
| `playful` | 0.5 | 0.4 | 158 | 15.1 | 1 | Game results, achievements |
| `interactive` | 0.15 | 0 | 1755 | 83.8 | 1 | Gesture-driven, ultra-responsive |
| `heavy` | 0.6 | 0 | 109.7 | 20.9 | 2 | Dragging something weighty |
| `flattened` | 0.5 | -0.3 | 158 | 35.9 | 1 | Background, non-interactive |
| `crisp` | 0.3 | 0 | 322 | 35.9 | 0.8 | Sharp, snappy — fast UI (new) |

### Framer Motion Code

```tsx
// Motion v12+ — import from "motion/react"
import { useSpring, useReducedMotion } from "motion/react";

// useReducedMotion — hook to gate decorative springs
// Returns true when OS "Reduce Motion" is enabled
const shouldReduce = useReducedMotion();
const transition = shouldReduce
  ? { duration: 0.01 }
  : springPresets.smooth;

// skipInitialAnimation (v12.36.0) — useful for values derived from scroll/drag
// that should NOT animate on first mount
const y = useSpring(0, { stiffness: 200, damping: 20, skipInitialAnimation: true });

// visualDuration (Motion v12+) — easier spring tuning
// The "visual duration" is how long the animation feels — the bulk of the
// transition completes before this time, the "bouncy tail" happens after.
// Much easier to reason about than stiffness/damping pairs.
const x = useSpring(0, { visualDuration: 0.5, bounce: 0.2 });

// restDelta / restSpeed (Motion v12+) — control when the spring stops
// restSpeed: stop when absolute velocity drops below this (units/sec)
// restDelta: stop when distance to target drops below this
const z = useSpring(0, { restSpeed: 0.05, restDelta: 0.005 });

// Presets as Motion transition objects
export const springPresets = {
  snappy:      { type: "spring", duration: 0.35, bounce: 0.15 },
  smooth:      { type: "spring", duration: 0.5,  bounce: 0 },
  gentle:      { type: "spring", duration: 0.7,  bounce: 0 },
  bouncy:      { type: "spring", duration: 0.6,  bounce: 0.3 },
  playful:     { type: "spring", duration: 0.5,  bounce: 0.4 },
  interactive: { type: "spring", duration: 0.15, bounce: 0 },
  heavy:       { type: "spring", stiffness: 120, damping: 20, mass: 2 },
  flattened:   { type: "spring", duration: 0.5,  bounce: -0.3 },
  crisp:       { type: "spring", stiffness: 500, damping: 40, mass: 0.8 },
  // visualDuration preset — bulk of animation complete in 0.4s, bouncy tail after
  crispVD:     { type: "spring", visualDuration: 0.4, bounce: 0.2 },
} as const;

// Physics-level presets (for useSpring and fine control)
// Note: v12 framerate fix means these values are now consistent across 60/120Hz devices
export const springPhysics = {
  snappy:      { stiffness: 322, damping: 30.5, mass: 1 },
  smooth:      { stiffness: 158, damping: 25.1, mass: 1 },
  gentle:      { stiffness: 80.6, damping: 17.9, mass: 1 },
  bouncy:      { stiffness: 109.7, damping: 14.7, mass: 1 },
  interactive: { stiffness: 1755, damping: 83.8, mass: 1 },
  heavy:       { stiffness: 120, damping: 20, mass: 2 },
} as const;
```

## UI Pattern → Spring Mapping

### Navigation & Layout

| Pattern | Spring Preset | Notes |
|---------|--------------|-------|
| Page transition (slide) | `smooth` | 500ms perceived, no bounce |
| Modal enter | `gentle` | Slower, emphasize arrival |
| Modal exit | `smooth` | Faster than enter (asymmetric) |
| Drawer slide | `smooth` | Consistent with modals |
| Dropdown open | `snappy` | Quick, responsive |
| Dropdown close | `smooth` | Slightly slower than open |
| Tab switch content | `snappy` | No bounce, quick swap |
| Accordion expand | `smooth` | Gentle reveal |
| Tooltip appear | `snappy` | Near-instant |
| Popover enter | `snappy` | Quick, positioned |

### Interactive Elements

| Pattern | Spring Preset | Notes |
|---------|--------------|-------|
| Button press | `{ stiffness: 400, damping: 17 }` | Instant scale to 0.97 |
| Button release | `{ stiffness: 300, damping: 20 }` | Slightly slower rebound |
| Toggle switch | `bouncy` | Satisfying overshoot |
| Checkbox check | `bouncy` | Scale + opacity with bounce |
| Slider thumb | `interactive` | 1:1 with finger during drag |
| Drag release | `smooth` | Settle to final position |
| Swipe action | `snappy` | Quick snap to position |
| Pull to refresh | `bouncy` | Playful, rewarding |

### Feedback & Status

| Pattern | Spring Preset | Notes |
|---------|--------------|-------|
| Error shake | `{ stiffness: 600, damping: 15 }` | x: [0, -8, 8, -4, 4, 0] |
| Success check | `bouncy` | Scale from 0 + rotate |
| Loading pulse | CSS `animation` | Not spring — repeating loop |
| Notification badge | `playful` | Scale from 0 with overshoot |
| Progress complete | `bouncy` | Fill + color change |
| Skeleton shimmer | CSS `animation` | Linear gradient slide, 1.5s cycle |

### Scroll & Viewport

| Pattern | Spring Preset | Notes |
|---------|--------------|-------|
| Scroll entrance | `smooth` | translateY: 20→0, opacity: 0→1 |
| Stagger children | `smooth` + delay | staggerChildren: 0.05-0.08 |
| Parallax layer | `flattened` | Slow, background movement |
| Rubber band bounce | `{ stiffness: 300, damping: 30 }` | At scroll boundaries |
| Snap scroll settle | `snappy` | Quick snap to position |

## Easing Curves (When Springs Don't Apply)

For the rare cases where duration-based animation is appropriate (repeating loops, infinite animations):

```css
/* Apple's standard ease — close to ease-out but softer */
--ease-apple: cubic-bezier(0.25, 0.1, 0.25, 1.0);

/* Apple's deceleration — scroll momentum, fling */
--ease-decelerate: cubic-bezier(0.0, 0.0, 0.2, 1.0);

/* Apple's acceleration — exit animations */
--ease-accelerate: cubic-bezier(0.4, 0.0, 1.0, 1.0);

/* Apple's standard interactive — quick feel */
--ease-interactive: cubic-bezier(0.2, 0.0, 0.0, 1.0);

/* Premium smooth — better than ease-in-out for most cases */
--ease-premium: cubic-bezier(0.32, 0.72, 0, 1);
```

## Duration Guidelines

| Context | Duration | Why |
|---------|----------|-----|
| Immediate feedback (press, toggle) | 100-150ms | User expects instant response |
| Micro-interaction (hover, focus) | 150-200ms | Quick but perceptible |
| UI transition (panel, dropdown) | 250-350ms | Smooth but not slow |
| Major transition (page, modal) | 350-500ms | Enough to orient spatially |
| Emphasis animation (success, error) | 400-600ms | Long enough to notice |
| Celebratory (achievement, win) | 600-1000ms | Building and releasing tension |
| Stagger delay per item | 50-80ms | Fast enough to feel connected |

## Performance Rules

1. **ONLY animate `transform` and `opacity`** — never `width`, `height`, `top`, `left`, `padding`, `margin`
2. **`will-change: transform`** only on elements that are actively animating — remove after animation completes
3. **`backdrop-filter`** only on fixed/sticky elements — never on scrolling content
4. **Stagger limit**: max 8-10 staggered children — beyond that, use batch groups
5. **60fps guard**: if an animation drops frames on mobile, simplify or remove it
6. **Reduced motion**: every spring must have an opacity-only fallback
7. **No GSAP + Framer Motion mixing**: use one system per component tree
