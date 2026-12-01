# Motion Values Reference

> **Motion v13.1.1 (2026)**: `framer-motion` renombrado a `motion`. Importar `import { motion, useSpring, useScroll } from "motion/react"`. Paquete npm `motion@^13.1.0`.
> **Breaking (v13.0.0)**: `@emotion/is-prop-valid` eliminado — ahora requerido explícitamente via `MotionConfig isValidProp={isPropValid}` para props custom.
> **motion.create()** (v13.x): Nueva API para envolver componentes React con motion capabilities — soporta React 19 `props.ref`.
> **AnimatePresence** (v13.1.1): Fixed React 19 strict mode compat, exit nodes no longer interleave with enter nodes.
> **SSR** (v13.1.1): Window access guard for non-browser runtimes.
> **Reorder** (v13.1.0): Multidimensional, auto-axis-detection, RTL support.
> **animateView** (v12.41-42): .enter()/.exit()/.new()/.old()/.layout()/.group(false)/.class()/.crop(false)
> **useSpring** (v12.36+): skipInitialAnimation para valores de scroll/drag que no deben animar en mount.

Full mapping of Apple spring parameters to Motion, with specific configs for common UI patterns.

## Apple → Motion Parameter Mapping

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

### Motion Code

```tsx
// Motion v13+ — import from "motion/react"
import { useSpring, useReducedMotion, motion } from "motion/react";
import { isPropValid } from "@emotion/is-prop-valid";

// useReducedMotion — hook to gate decorative springs
// Returns true when OS "Reduce Motion" is enabled
const shouldReduce = useReducedMotion();
const transition = shouldReduce
  ? { duration: 0.01 }
  : springPresets.smooth;

// skipInitialAnimation (v12.36.0+) — omit animation on first mount
// Useful for scroll/drag-derived values measured after mount
const y = useSpring(0, { stiffness: 200, damping: 20, skipInitialAnimation: true });

// visualDuration (v12+) — easier spring tuning
// "Visual duration" = how long the animation feels — bulk completes before this,
// the "bouncy tail" happens after.
const x = useSpring(0, { visualDuration: 0.5, bounce: 0.2 });

// restDelta / restSpeed (v12+) — control when the spring stops
const z = useSpring(0, { restSpeed: 0.05, restDelta: 0.005 });

// motion.create() (v13.x) — wrap custom components with motion props
// React 19: ref passed via props (no forwardRef needed)
const MotionButton = motion.create(Button, {
  forwardMotionProps: true  // Forward animate, whileHover, etc.
});

// Custom DOM elements
const MotionBadge = motion.create("span");

// MotionConfig with isValidProp REQUIRED for Motion 13+
// Custom CSS props (rotateY, perspective, etc.) will leak to DOM otherwise
function AppProvider({ children }: { children: React.ReactNode }) {
  return (
    <MotionConfig
      reducedMotion="user"
      isValidProp={isPropValid}
      transition={{ type: "spring", stiffness: 200, damping: 20 }}
    >
      {children}
    </MotionConfig>
  );
}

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
  // visualDuration preset
  crispVD:     { type: "spring", visualDuration: 0.4, bounce: 0.2 },
} as const;

// Physics-level presets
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

## Motion 13.x Feature Index (histórico)

> El repo resuelve **motion 14.14.0** (pin `^14.8.0`). Este índice es de la línea 13.x; para 14.x ver SKILL.md §1.18. `isValidProp` y `motion.create()` siguen vigentes.

| Feature | Version | Source |
|---------|---------|--------|
| `isValidProp` required in MotionConfig | 13.0.0 | [Breaking change](https://motion.dev/changelog) |
| `motion.create()` for React 19 components | 13.x | [motion.create() docs](https://motion.dev/docs/react-motion-component#custom-components) |
| `animateView` .enter()/.exit()/.new()/.old() | 12.41.0 | [animateView docs](https://motion.dev/docs/react-layout-animations) |
| `animateView` .group(false) / .crop(false) | 12.42.0-42.2 | [animateView docs](https://motion.dev/docs/react-layout-animations) |
| `animateView` .layout() / .class() / .add() | 12.41.0 | [animateView docs](https://motion.dev/docs/react-layout-animations) |
| Hardware-accelerated SVG + backgroundColor | 12.43.0 | [Changelog](https://motion.dev/changelog) |
| `layout="x"` / `layout="y"` axis-locked | 12.36.0 | [Layout animations docs](https://motion.dev/docs/react-layout-animations) |
| `layoutAnchor` prop | 12.38.0 | [Layout animations docs](https://motion.dev/docs/react-layout-animations) |
| `oklch`/`oklab`/`light-dark` in animations | 12.37.0 | [Changelog](https://motion.dev/changelog) |
| `arc()` for arc-based motion | 12.40.0 | [Changelog](https://motion.dev/changelog) |
| `repeatType` / `repeatDelay` | 12.39.0 | [Changelog](https://motion.dev/changelog) |
| `path` option in transition | 12.40.0 | [Changelog](https://motion.dev/changelog) |
| `useSpring` skipInitialAnimation | 12.36.0 | [useSpring docs](https://motion.dev/docs/react-spring) |
| Hardware-accelerated SVG fix (final style) | 13.0.0 | [Changelog](https://motion.dev/changelog) |
| AnimatePresence React 19 strict mode | 13.1.1 | [Changelog](https://motion.dev/changelog) |
| AnimatePresence propagate + no motion children | 13.0.0 | [Changelog](https://motion.dev/changelog) |
| AnimatePresence no interleaving exits/enters | 12.43.0 | [Changelog](https://motion.dev/changelog) |
| Window guard for SSR/non-browser | 13.1.1 | [Changelog](https://motion.dev/changelog) |
| Reorder: multidimensional + auto-axis + RTL | 13.1.0 | [Changelog](https://motion.dev/changelog) |
| Motion UI toast stack | 0.0.2 | [Motion UI changelog](https://motion.dev/changelog) |
| Motion+ `curtains` / `useCurtains` (revelado/cobertura; paquete de pago `motion-plus`) | motion-plus 2.12.0 | [Motion changelog](https://motion.dev/changelog) |
| MotionScore for Agents | 6.x | [Motion AI Kit](https://motion.dev/docs/ai-kit) |

> **GSAP 3.15.0 (no-Motion, solo landing)**: `easeReverse` — tween-level property con easing direccional adaptativo al invertir el playhead; `yoyoEase` deprecado (reemplazado internamente, retrocompatible). Ver SKILL.md §4.2. Fuentes: [release](https://github.com/greensock/GSAP/releases/tag/3.15.0) · [blog](https://gsap.com/blog/3-15).