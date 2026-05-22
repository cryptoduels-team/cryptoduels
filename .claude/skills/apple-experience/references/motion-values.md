# Motion Values Reference

> **Motion v12 (2026)**: `framer-motion` fue renombrado a `motion`. Usar `import { motion, useSpring, useScroll } from "motion/react"` en todos los archivos. El paquete npm es `motion@^12` (12.38.0 a mayo 2026). No hay breaking changes de API para React — solo el import path.
> Fixes relevantes en v12: `useSpring` ya no varía por framerate (60Hz vs 120Hz) — comportamiento consistente en dispositivos de 90/120Hz. `useSpring` añade `skipInitialAnimation` (v12.36.0) para omitir la animación inicial al montar.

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

## iOS 26 Background-Scale Pattern

Canonical implementation. Use for match-found modals, game result sheets, deposit/withdraw flows. The background-scale communicates spatial depth — "you are one level deeper in the interface."

```tsx
// iOS 26 background-scale overlay pattern
import { motion, AnimatePresence } from "motion/react";

// Parent screen — scales down when modal is open
<motion.div
  animate={{ scale: modalOpen ? 0.96 : 1, opacity: modalOpen ? 0.7 : 1 }}
  transition={{ type: "spring", duration: 0.5, bounce: 0 }}
>
  {/* main content */}
</motion.div>

// Modal sheet — enters from bottom with spring
<AnimatePresence>
  {modalOpen && (
    <motion.div
      initial={{ y: "100%", opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      exit={{ y: "100%", opacity: 0 }}
      transition={{ type: "spring", duration: 0.5, bounce: 0 }}
      className="fixed inset-x-0 bottom-0 rounded-t-3xl bg-card"
    >
      {/* modal content */}
    </motion.div>
  )}
</AnimatePresence>
```

Rules: scale `0.95-0.97` (subtle, not dramatic) · darken with `opacity: 0.7` on the background element directly (NOT a black overlay div) · `smooth` spring preset (no bounce) · background and sheet MUST share the same spring so they move together.

---

## Performance Rules

1. **ONLY animate `transform` and `opacity`** — never `width`, `height`, `top`, `left`, `padding`, `margin`
2. **`will-change: transform`** only on elements that are actively animating — remove after animation completes
3. **`backdrop-filter`** only on fixed/sticky elements — never on scrolling content
4. **Stagger limit**: max 8-10 staggered children — beyond that, use batch groups
5. **60fps guard**: if an animation drops frames on mobile, simplify or remove it
6. **Reduced motion**: every spring must have an opacity-only fallback
7. **No GSAP + Framer Motion mixing**: use one system per component tree
