---
name: framer-motion-game-animations
description: >-
  Framer Motion game animation patterns for CryptoDuels instant games.
  Coin flip 3D rotation, dice roll spring physics, number counter reveal,
  orchestrated multi-phase sequences with useAnimate, AnimatePresence
  phase transitions, VRF async coordination (suspense → result → feedback),
  winner/loser feedback, performance optimization for mobile.
  Triggers on animation, Framer Motion, motion, animate, coin flip,
  dice roll, number reveal, game result, AnimatePresence, useAnimate,
  onAnimationComplete, spring, variants, exit animation.
trigger: "cuando se implementan animaciones de juego o transiciones de resultado"
scope: frontend
auto_invoke:
  - "Implementing game animations (coin flip, dice, higher/lower)"
  - "Coordinating animations with VRF/async results"
  - "Building winner/loser feedback sequences"
  - "Optimizing Framer Motion performance on mobile"
allowed-tools: Read Edit Write Glob Grep Bash
metadata:
  filePattern:
    - "**/games/**"
    - "**/animations/**"
    - "**/*Animation*"
    - "**/*GamePlugin*"
  priority: 75
---

> Verificado: 2026-09-08 — Motion 13.2.0, RSC pattern, React 19, React Compiler 1.0 (CryptoDuels)

## Context Economy

> **Lazy-load rule**: Do NOT read sub-files upfront. Only load when the specific topic is needed:
> - `references/game-sequences.md` — load only when implementing multi-phase animation sequences
> - `references/animation-advanced.md` — load only when implementing visibilitychange, color-blind, or frame budget

# Framer Motion Game Animations

## 1. Animation Stack Decision

| Scenario | Tool | Why |
|----------|------|-----|
| Button hover, card entrance, fade | `tailwind-animations` (CSS) | Zero JS, compositor-only |
| 3D coin flip | `motion` | Requires `rotateY`, `perspective` |
| Dice roll spring | `motion` | Spring config + multi-axis |
| Number counter | `motion` | `useMotionValue` + `animate` |
| Suspense loop until VRF | `motion` + `useAnimate` | Imperative (`await`, `cancel`) |
| Winner/loser feedback | `motion` variants + `useAnimate` | Orchestrated choreography |

> See `tailwind-v4-shadcn` skill for CSS-only patterns. Use Framer Motion only where CSS falls short.

## 2. Core APIs

| API | Use Case |
|-----|----------|
| `motion.div` / `m.div` | Animated elements |
| `variants` | Declarative state → animation |
| `AnimatePresence` | Mount/unmount transitions |
| `useAnimate` | Imperative sequences |
| `useMotionValue` | Per-frame values without re-render |
| `useSpring` | Reactive spring from motion value |
| `useTransform` | Map one value to another |
| `LazyMotion` | Code-split features (~5kb vs ~25kb) |
| `MotionConfig` | Global defaults (`reducedMotion`, `skipAnimations`) |
| `usePresence` | Custom exit sequencing |
| `onUpdate` | Callback fired every animation frame during transition |
| `onAnimationStart` | Callback when animation starts (target or variant name) |
| `onLayoutAnimationStart` | Callback when layout animation starts (separate from onUpdate) |
| `onLayoutAnimationComplete` | Callback when layout animation completes |
| `motion.create()` | Wrap custom React component + motion props (React 19 `ref` as prop) |
| `usePresenceData` | Get custom data passed through `AnimatePresence` to children |
| `propagate` | Control gesture propagation on nested motion elements |
| `animate.addEffect()` | Register effects to drive non-DOM subjects (canvas/WebGL) |

**Package**: `motion` (independent since mid-2025, fork from Framer). Import from `motion/react`. `framer-motion` still works (same library). CryptoDuels: `motion@^13.2.0`.

```ts
import { motion, AnimatePresence, useAnimate, stagger } from 'motion/react';
import { LazyMotion, domAnimation } from 'motion/react';
import * as m from 'motion/react-m';  // separate sub-path → smallest tree-shake
import * as motionClient from 'motion/react-client'; // RSC entrypoint for Server Components
```

> `motion/react-m` is the official preferred way to import lightweight `m` since Motion 12. Context sharing between `/m` and main entry points works since 12.39.0+.
>
> **⚠️ BREAKING 13.0.0 — `@emotion/is-prop-valid` removed**: Motion no longer bundles `@emotion/is-prop-valid`. When using `styled` from emotion with `motion`, props now pass through to the DOM unfiltered. Wrap your app with `<MotionConfig isValidProp={isPropValid}>` (import `isPropValid` from `@emotion/is-prop-valid`) to restore filtering. Source: [Upgrade Guide § 13.0](https://motion.dev/docs/react-upgrade-guide#130)
>
> **RSC pattern**: `motion/react-client` is the React Server Components entrypoint. Import it in Server Components to avoid client-side bundle leak. `* as m` works inside RSC boundaries since Motion 12 — client-only code is tree-shaken automatically.

## 3.2 motion.create() — Custom Component Wrappers

Wrap any React component with motion capabilities. React 19 passes `ref` as a prop (no `forwardRef`):

```tsx
import { motion } from 'motion/react';

// React 19 — ref passed as prop directly
const MotionButton = motion.create((props) => {
  return <button ref={props.ref} className="game-btn">{props.children}</button>;
});

// Use { type: 'svg' } for SVG custom elements
const MotionCircle = motion.create('circle', { type: 'svg' });

// Forward motion props to child component
const MotionCard = motion.create(CardComponent, { forwardMotionProps: true });
```

> `motion.create()` returns a component accepting all standard motion props (`animate`, `whileHover`, `drag`, `layout` etc.). **CRITICAL**: Never call `motion.create()` inside a render function — creates new component every render, breaking animations. Must be at module scope. React 19 passes `ref` via props (no `forwardRef` needed). Source: [motion.create docs](https://motion.dev/docs/react-motion-component#custom-components)

## 3.3 RSC Pattern — Server Components

```tsx
// Server Component — no hydration needed
import * as motion from 'motion/react-client';

export default async function Page() {
  return <motion.div className="hero" initial={{ opacity: 0 }} animate={{ opacity: 1 }} />;
}
```

> `motion/react-client` uses `useEffect` internally in the client bundle but marks exports as RSC-compatible so the Server Component tree doesn't bloat. Use for every component that is purely server-rendered and needs only initial/exit animations (no imperative control).

## 3.4 Layout Position — Aspect Ratio Changes

Use `layout="position"` for elements that change size during animation but don't need visual repositioning. Prevents child distortion:

```tsx
<motion.div
  layout="position"
  animate={{ width: targetWidth, height: targetHeight }}
  transition={{ type: 'spring', stiffness: 200, damping: 24 }}
>
  {/* Children maintain their position inside the resize */}
  <div className="content">Content stays centered</div>
</motion.div>
```

> Use `layout="position"` instead of full `layout` when you only need the container to resize without triggering child re-layout animations. Saves composite passes (source: Motion 12.42 layout patterns).

## 3.5 Hardware Acceleration — backgroundColor & SVG

`backgroundColor` and SVG elements now hardware-accelerated in supported browsers. Game UI uses these heavily (winner glow, loser shake, progress bars):

```tsx
// NOW compositor-only — no layout/paint thrash
<motion.div
  animate={{ backgroundColor: isWinner ? 'oklch(0.6 0.2 140)' : '#1a1a2e' }}
  transition={{ duration: 0.3 }}
/>
```

> Game animation tip: prefer `oklch()` over hex for animated colors — Motion 12.36+ animates `oklch`/`oklab`/`lch`/`color-mix`/`light-dark()` directly. Hardware acceleration means `backgroundColor` is now compositor-only in supported browsers. SVG elements also hardware-accelerated since 12.43.0 (`useEffect` correctly applies final style in 13.0.0). Source: [changelog](https://github.com/motiondivision/motion/blob/main/CHANGELOG.md#12430)

## 3.6 Propagate Gestures — tap prevention on children

Use `propagate` to prevent gesture inheritance on motion children:

```tsx
<motion.div
  whileTap={{ scale: 0.95 }}
  propagate={{ tap: false }}
>
  <motion.button whileTap={{ scale: 0.95 }}>Tap here</motion.button>
  {/* Button tap does NOT bubble to parent — each handles independently */}
</motion.div>
```

> `propagate={{ tap: false }}` stops child motion elements from inheriting parent gesture states. Essential for nested interactive game UI where buttons should respond independently of container interactions (source: motion GitHub changelog).

## 3.7 onUpdate Callback — per-frame execution

`onUpdate` fires on every animation frame while a transition is active:

```tsx
<motion.div
  animate={{ x: 200 }}
  transition={{ duration: 1 }}
  onUpdate={(snapshot) => {
    // snapshot holds current value after frame update
    console.log('current x:', snapshot[0]);
  }}
/>

// With useAnimate imperative:
await animate(scope.current, { rotateY: 360 }, { duration: 1, onUpdate: (snap) => {
  // snap is a number 0..1 representing progress
  updateProgress(snap * 100);
}});
```

> Use `onUpdate` for real-time progress tracking (e.g., progress bars synced to animation, debug overlays, VRF suspense progress). Not needed for simple fire-and-forget animations.

### MotionConfig advanced helpers — transformPagePoint

MotionConfig supports `transformPagePoint` via built-in helpers for drag gesture coordinate correction:

```tsx
import { motion, MotionConfig, correctParentTransform, transformViewBoxPoint } from 'motion/react';
import { useRef } from 'react';

// When parent has CSS transform (scale, rotate, skew):
const parentRef = useRef<HTMLDivElement>(null);
<MotionConfig transformPagePoint={correctParentTransform(parentRef)}>
  <motion.div drag />
</MotionConfig>

// When SVG has viewBox mismatch vs rendered size:
const svgRef = useRef<SVGSVGElement>(null);
<MotionConfig transformPagePoint={transformViewBoxPoint(svgRef)}>
  <motion.path drag />
</MotionConfig>
```

> `correctParentTransform` reads the computed parent transform on each pointer event — works with static and animating transforms alike. Source: [MotionConfig docs — transformPagePoint](https://motion.dev/docs/react-motion-config#transformpagepoint) (12.29.0+)

### Animation lifecycle callbacks

| Callback | Fires when | Game use |
|----------|-----------|----------|
| `onAnimationStart` | Any animation starts (except layout) | Track suspense→result transition |
| `onAnimationComplete` | Any animation completes (except layout) | Play sound, trigger next phase |
| `onLayoutAnimationStart` | Layout animation starts | Coordinate layout reflow |
| `onLayoutAnimationComplete` | Layout animation completes | Safe to interact after layout settles |

```tsx
<motion.div
  animate={{ scale: 1, opacity: 1 }}
  onAnimationStart={() => console.log('anim started')}
  onAnimationComplete={(name) => console.log(`${name} complete`)}
/>
```

> `onAnimationStart` and `onAnimationComplete` receive the target or variant name as argument. Layout callbacks are separate via `onLayoutAnimationStart` / `onLayoutAnimationComplete`. Source: [motion component docs — callbacks](https://motion.dev/docs/react-motion-component)

## 4. 3D Transforms — Coin Flip

```tsx
<div style={{ perspective: 800 }}>
  <motion.div
    style={{ transformStyle: 'preserve-3d', position: 'relative' }}
    animate={{ rotateY: isHeads ? 0 : 180 }}
    transition={{ duration: 0.6, ease: 'easeInOut' }}
  >
    <div style={{ backfaceVisibility: 'hidden' }}>Heads</div>
    <div style={{ backfaceVisibility: 'hidden', rotateY: 180, position: 'absolute', inset: 0 }}>Tails</div>
  </motion.div>
</div>
```

> Full suspense loop + result reveal: `references/game-sequences.md` § CoinFlipAnimation.

## 5. Spring Physics — Dice Roll

| Param | Low value | High value | Default |
|-------|-----------|------------|---------|
| `stiffness` | Slow, lazy bounce | Fast, snappy | 100 |
| `damping` | Oscillates long | Stops quickly | 10 |
| `mass` | Lighter feel | Heavier feel | 1 |

```tsx
<motion.div
  animate={{ rotateX: finalX, rotateY: finalY, rotateZ: finalZ }}
  transition={{ type: 'spring', stiffness: 80, damping: 12, mass: 1.2 }}
/>
```

> **v13.2.0**: Spring performance improved — faster computations benefit dice roll, coin flip, and all spring-based game animations on mobile. Source: [changelog](https://github.com/motiondivision/motion/blob/main/CHANGELOG.md#1320)

### Spring shorthand — `spring(visualDuration, bounce)` (11.12.0+)

Easier spring config without memorizing stiffness/damping/mass:

```tsx
// visualDuration=0.5s, bounce=0.25
transition={{ type: 'spring', visualDuration: 0.5, bounce: 0.25 }}
// Shorthand: spring(visualDuration, bounce)
transition={{ type: 'spring' as const }} // visualDuration defaults to 0.6, bounce to 0.25
```

> `visualDuration` is the time in seconds the animation takes to visually reach its target. The "bouncy bit" happens after. Easier to coordinate with other time-based animations than stiffness/damping/mass. Overrides duration if set. Source: [transition docs — spring](https://motion.dev/docs/react-transitions#spring)

### Stagger with `stagger()` function (12.22.0+)

`staggerChildren` / `staggerDirection` are **deprecated**. Use `delayChildren: stagger()` with `from` and `ease` options:

```tsx
const listVariants = {
  visible: {
    transition: { delayChildren: stagger(0.1, { from: 'last' }) }
  }
};
```

> `stagger()` accepts `{ from: 'first' | 'last' | 'center' | number }` and `{ ease: ... }`. Controls direction and easing of stagger delays across children. Source: [transition docs — orchestration](https://motion.dev/docs/react-transitions#orchestration)

> Full component with pip stagger: `references/game-sequences.md` § DiceRollAnimation.

## 6. Number Counter — Higher/Lower

```tsx
const count = useMotionValue(0);
const rounded = useTransform(count, Math.round);
useEffect(() => { animate(count, targetNumber, { duration: 0.8, ease: 'easeOut' }); }, [targetNumber]);
// Render: <motion.span>{rounded}</motion.span>
```

## 7. Orchestration

### `useAnimate` imperative timeline

`useAnimate` respects `MotionConfig reducedMotion` and `skipAnimations` (12.30.0+). Returns Promise — `await` chains steps.

| `at` option | Behavior |
|-------------|----------|
| `0` | Start at t=0 (default) |
| `"<"` | Start when previous finishes |
| `"-0.2"` | Overlap previous by 0.2s |
| `0.5` | Absolute timestamp |

```ts
const [scope, animate] = useAnimate();
await animate('.coin', { rotateY: 720 }, { duration: 0.8 });
await animate('.result', { opacity: 1, scale: [0.8, 1] }, { duration: 0.3 });
```

### Repeat options (12.39.0+)

| `repeatType` | Behavior | Game use |
|-------------|----------|----------|
| `"loop"` | Continues forever | Suspense spin |
| `"mirror"` | Forward then backward | Bounce feedback |
| `"reverse"` | Backward only | Exit fade |

### Path + arc (12.40.0+)

```ts
await animate(element, { x: 100, y: 100 }, { transition: { path: { shape: 'M0,0 L100,100' } } });
await animate(element, { x: 100, y: 100 }, { transition: { arc: { curvature: 0.5 } } });
```

## 8. VRF Async Coordination

```
Mount → Start suspense loop → WS delivers VRF result → Stop loop →
Land on result → Winner/Loser feedback → Hold 2s → Transition out
```

```tsx
const [scope, animate] = useAnimate();
const suspenseRef = useRef<AnimationPlaybackControls | null>(null);
const [phase, setPhase] = useState<'suspense' | 'result' | 'feedback'>('suspense');

useEffect(() => {
  suspenseRef.current = animate(scope.current, { rotateY: [0, 360] }, { duration: 0.4, repeat: Infinity, ease: 'linear' });
}, []);

const handleResult = useCallback(async (result: DuelResult) => {
  suspenseRef.current?.stop(); setPhase('result');
  await animate(scope.current, { rotateY: result.isHeads ? 0 : 180 }, { type: 'spring', stiffness: 120, damping: 14 });
  setPhase('feedback');
}, [animate, scope]);
```

> Full hook: `references/game-sequences.md` § useGameAnimation.

## 9. AnimatePresence

| Mode | Behavior | Use |
|------|----------|-----|
| `"wait"` | Exit before next enters | Game phase transitions |
| `"sync"` | Enter/exit simultaneously | Parallel overlapping reveals |
| `"popLayout"` | Exiting popped from flow | Toasts — NOT game phases (breaks 3D) |

**Key features**: `usePresence` for custom exits, `useIsPresent` to lock interactions during exit, `usePresenceData` to receive `custom` prop data in children, `propagate` on nested motion elements (12.42.0+) for gesture isolation between game UI layers, `propagate` on AnimatePresence to forward exit animations to nested children.

### propagate on nested motion elements

Control gesture propagation between parent/child motion elements in game UI:

```tsx
<motion.div
  whileTap={{ scale: 0.95 }}
  propagate={{ tap: false }}
  data-game-container="bet-panel"
>
  <motion.button whileTap={{ scale: 0.9 }} data-game-action="place-bet">
    Place Bet
  </motion.button>
  {/* Button tap does NOT bubble to parent — each handles independently */}
</motion.div>
```

> `propagate={{ tap: false }}` stops child motion elements from inheriting parent gesture state `whileTap` transforms. Essential for nested interactive game screens (source: https://motion.dev/docs/react-motion-component#propagate — Motion 12.42.0+).

### usePresenceData — access AnimatePresence custom prop

Pass data through `AnimatePresence`'s `custom` prop to children even after they're removed from the React tree:

```tsx
<AnimatePresence custom={direction}>
  <motion.div key={slideId} exit={{ opacity: 0 }}>
    {usePresenceData()} // receives direction value
  </motion.div>
</AnimatePresence>
```

> Use `usePresenceData()` in children of `AnimatePresence` to access the `custom` prop value. Essential for game phase transitions where direction or result needs to be available during exit animations. Source: [AnimatePresence docs — access presence data](https://motion.dev/docs/react-animate-presence#access-presence-data)

### AnimatePresence propagate — nested exit animations

When a nested `AnimatePresence` is removed from a parent `AnimatePresence`, set `propagate` to fire children's exit animations:

```tsx
<AnimatePresence>
  {show ? (
    <motion.section exit={{ opacity: 0 }}>
      <AnimatePresence propagate>
        {children}
      </AnimatePresence>
    </motion.section>
  ) : null}
</AnimatePresence>
```

> Source: [AnimatePresence docs — propagate exit animations](https://motion.dev/docs/react-animate-presence#propagate-exit-animations)

## 10. Performance

**Property cost tiers**: Compositor (free: transform, opacity) → Paint (medium: color, background) → Layout (expensive: width, height, padding).

**Rules**:
- Always animate `transform` + `opacity`. Use `scaleX`/`scaleY` not `width`/`height`.
- `useMotionValue` over `useState` for per-frame values.
- `LazyMotion` + `m` on mobile — ~80% bundle reduction.
- `will-change: transform` only on elements animating every frame.
- `MotionConfig reducedMotion="user"` — respects OS accessibility.

```tsx
<MotionConfig reducedMotion="user" skipAnimations={false}>
  <LazyMotion features={domAnimation}>
    <App />
  </LazyMotion>
</MotionConfig>
```

### data-reduce-motion attribute

For programmatic control (UI toggle, tests). CSS kills UI animations; `data-reduce-motion="false"` forces even if OS disables.

### CRITICAL: Game animations IGNORE prefers-reduced-motion

Game animations are **gameplay-essential**. Check `data-reduce-motion="true"` for explicit opt-out, NOT the OS media query. Respect `prefers-reduced-motion` for UI only.

```css
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after { animation-duration: 0.01ms !important; }
  [data-game-animation] * { animation-duration: revert !important; }
}
```

```tsx
<div data-game-animation><CoinFlipAnimation ... /></div>  {/* NOT inside AnimatePresence */}
```

> **Known bug**: Windows "Animation effects" OFF → Chrome reports `prefers-reduced-motion: reduce` → coin flip skipped. Playwright misses it.

## 11. Winner/Loser Feedback

```tsx
import { stagger } from 'motion/react';

const winnerVariants = { hidden: { scale: 0.9, opacity: 0 }, show: { scale: 1, opacity: 1, boxShadow: '0 0 32px rgba(34,197,94,0.6)', transition: { delayChildren: stagger(0.06) } } };
const loserVariants = { idle: { x: 0 }, shake: { x: [0,-8,8,-6,6,-4,4,0], backgroundColor: ['#1a1a2e','#450a0a','#1a1a2e'], transition: { duration: 0.5 } } };
<motion.div variants={phase === 'win' ? winnerVariants : loserVariants} initial="hidden" animate={phase === 'win' ? 'show' : 'shake'} />
```

## 12. Anti-Patterns

| Anti-Pattern | Correct |
|-------------|---------|
| `animate={{ width: '100%' }}` | `animate={{ scaleX: 1 }}` |
| `useState` for animated values | `useMotionValue` + `useTransform` |
| `motion.div` everywhere | `m.div` inside `LazyMotion` on mobile |
| `rotateY` without `perspective` | Set `perspective: 800` on container |
| Missing `backfaceVisibility: 'hidden'` | Both faces need it |
| **opacity on ancestor of 3D** | `opacity < 1` flattens `preserve-3d`. Keep game outside AnimatePresence. |
| **game animation inside AnimatePresence** | AnimatePresence `opacity: 0` flattens 3D. Use `<div data-game-animation>` outside. |
| **checking OS media query for game skip** | Check `dataset.reduceMotion === 'true'` instead. |

## 13. Version Notes

**Latest**: **v13.2.0** (Sep 2026). CryptoDuels: `motion@^13.2.0` (13.2.0 is a feature release with no breaking changes for JS/React users).
**No breaking changes for CSS-in-JS-free projects** — only one targeted breaking change in 13.0 (removes `@emotion/is-prop-valid` optional dep). CryptoDuels uses Tailwind v4 → unaffected.
Sources: [Upgrade Guide](https://motion.dev/docs/upgrade-guide), [React Upgrade Guide](https://motion.dev/docs/react-upgrade-guide), [Changelog](https://github.com/motiondivision/motion/blob/main/CHANGELOG.md), [React API Docs](https://motion.dev/docs/react-motion-component)

### Motion 13.2 — addEffect, Spring Perf (NEW)
- **`animate.addEffect()`** (13.2.0) — Register effects that let `animate` drive non-DOM subjects alongside DOM elements. Useful for canvas/WebGL game renders driven from motion timelines (e.g., syncing a Three.js coin with a motion spring). Source: [changelog](https://github.com/motiondivision/motion/blob/main/CHANGELOG.md#1320)
- **`createEffect` options** (13.2.0) — `test`, `read`, `step` options; exposes motion values via `effect.get()`. Source: [changelog](https://github.com/motiondivision/motion/blob/main/CHANGELOG.md#1320)
- **Spring performance improvement** (13.2.0) — Faster spring computations. Direct benefit for dice roll, coin flip, and all spring-based game animations on mobile. Source: [changelog](https://github.com/motiondivision/motion/blob/main/CHANGELOG.md#1320)
- **`threeEffect`** (`motion/three`) and **`vgpuEffect`** (`motion/vgpu`) — Three.js and vgpu integration effects. Not relevant for CryptoDuels (no Three.js/vgpu usage). Source: [changelog](https://github.com/motiondivision/motion/blob/main/CHANGELOG.md#1320)

### Motion 13.1.1 — Bug Fixes (NEW)
- **`window` access guard** (13.1.1) — Guard animation `window` access in non-browser runtimes (edge/SSR). Source: [changelog](https://github.com/motiondivision/motion/blob/main/CHANGELOG.md#1311)
- **`AnimatePresence` React 19 strict mode** (13.1.1) — Improved compat with React 19 strict mode double-mount. Directly relevant for CryptoDuels (React 19.2.8). Source: [changelog](https://github.com/motiondivision/motion/blob/main/CHANGELOG.md#1311)

### Motion 13.1 — Reorder Features (NEW)
- **Multidimensional Reorder** (13.1.0) — Reorder works in both axes simultaneously.
- **Automatic axis detection** (13.1.0) — Reorder detects axis from content.
- **RTL support** (13.1.0) — Reorder works with right-to-left text direction (casino table Spanish). Source: [changelog](https://github.com/motiondivision/motion/blob/main/CHANGELOG.md#1310)

### Motion 13.0 — Breaking Change, SVG Fix
- **`@emotion/is-prop-valid` removed** (13.0.0) — CSS-in-JS filtered props no longer auto-filtered. For Styled Components/Emotion: `<MotionConfig isValidProp={isPropValid}>`. **CryptoDuels unaffected** (uses Tailwind v4, not CSS-in-JS). Source: [React upgrade guide](https://motion.dev/docs/react-upgrade-guide#130)
- **SVG hardware-accelerated final style fix** (13.0.0) — SVG elements now correctly apply final style on animation complete. Previously fixed in 12.43.0 but could leave stale styles.
- **`AnimatePresence` propagate fix** (13.0.0) — Nodes with `propagate` and no `motion` children now correctly marked safe to remove.

### Motion 12.43 — Hardware Accel, AnimatePresence Fix
- **`backgroundColor` hardware acceleration** (12.43.0) — Compositor-only in supported browsers. Game UI colors (winner glow, loser shake) now GPU-accelerated. Source: [changelog](https://github.com/motiondivision/motion/blob/main/CHANGELOG.md#12430)
- **SVG elements hardware acceleration** (12.43.0) — SVG transforms now GPU-accelerated. Source: [changelog](https://github.com/motiondivision/motion/blob/main/CHANGELOG.md#12430)
- **`AnimatePresence` de-interleave** (12.43.0) — Exiting children no longer interleave with entering children, preventing reorder/remount. Critical for VRF suspense→result transitions. Source: [changelog](https://github.com/motiondivision/motion/blob/main/CHANGELOG.md#12430)
- **Custom `motion` component ref validation** (12.43.0) — Throws error on incorrect `ref` type. Use `motion.create()` for custom components. Source: [changelog](https://github.com/motiondivision/motion/blob/main/CHANGELOG.md#12430)

### Motion 12.42 — RSC, Layout, Gestures
- **`motion/react-client`** (12.42.0+) — RSC entrypoint: `import * as motion from 'motion/react-client'` for Server Components. Tree-shakes client-only code. Source: [motion/react-client docs](https://motion.dev/docs/react-motion-component#server-side-rendering)
- **`layout="position"`** — Resize elements without triggering child re-layout animations. Prevents distortion during aspect-ratio changes. Source: [layout="position" docs](https://motion.dev/docs/react-layout-animations#fixing-child-distortion-during-layout-animations)
- **`propagate={{ tap: false }}`** — Prevent gesture inheritance on child motion elements. Source: [propagate docs](https://motion.dev/docs/react-motion-component#propagate)
- **`onUpdate` callback** — Fired every animation frame during transition. Use for progress bars, debug overlays, VRF suspense sync. Source: [onUpdate docs](https://motion.dev/docs/react-motion-component#onupdate)
- **`animateView()` layer grouping** (12.42.0) — Layers auto-group by DOM hierarchy. `.group(false)` opt-out. Source: [changelog](https://github.com/motiondivision/motion/blob/main/CHANGELOG.md#12420)
- **`animateView()` `.group(false)`** (12.42.0) — Opt-out of DOM-hierarchy auto-grouping when manual layer control needed.

### Motion 12.41 — animateView Main Library
- **`animateView()` core** (12.41.0) — Moved from Motion+ alpha to main library. Full View Transition API wrapper. Source: [changelog](https://github.com/motiondivision/motion/blob/main/CHANGELOG.md#12410)
- **`animateView` APIs** `.add()` / `.new()` / `.old()` / `.layout()` / `.class()` / `.group(false)` / `.crop(false)` / `.enter()` / `.exit()` — granular control over new/old layer animations, group cropping, border-radius animation, CSS class hooks. Source: [changelog](https://github.com/motiondivision/motion/blob/main/CHANGELOG.md#12410)
- **Next.js Windows OOM fix** (12.41.0) — Fix Windows Out-Of-Memory when importing via `motion` package.

### Motion 12.39–12.40
- **`repeatType` / `repeatDelay`** in sequences (12.39.0) — `"loop"`, `"mirror"`, `"reverse"`
- **`skipAnimations`** on `MotionConfig` (12.30.0) — globally disable animations
- **`LazyMotion` context sharing** (12.39.0) — `<m.div>` picks up features from main entry
- **`path` / `arc()`** in transition (12.40.0) — custom arc motion
- **`AnimatePresence` fixes** (12.39.0) — object-form `initial`, `mode="wait"` stuck fix, `mode` changeable at runtime, prevent stuck exit animations when children interrupt (12.41.0)
- **`dragSnapToOrigin` React 19 fix** (12.39.0)
- **`useAnimate` respects `skipAnimations`** (12.39.0)

### Motion 12.36–12.38
- **Modern color animations**: `oklch`, `oklab`, `lch`, `color-mix`, `light-dark()` animate directly
- **`skipInitialAnimation`** on `useSpring` — prevents spring firing on mount (12.36.0)
- **`layout="x"` / `layout="y"`** — single-axis transitions (12.36.0)
- **`ViewTimeline` support** in `scroll` / `useScroll` (12.35.0)
- **`layoutAnchor`** prop (12.38.0) — custom anchor on relative projection boxes
- **React 19 strict mode**: `AnimatePresence` double-mount fixed

### Motion 12.32–12.35 (NEW)
- **`transition.inherit`** (12.32.0) — When `true`, inherit transition values from less-specific transitions. Useful for layering MotionConfig defaults with specific overrides. Source: [changelog](https://github.com/motiondivision/motion/blob/main/CHANGELOG.md#12320)
- **`bi-directional callbacks`** in animation sequences (12.31.0) — `animate()` sequences can call back in both directions.

### Motion 12.29–12.31 (NEW)
- **`motion.create()`** types fix (12.29.0) — Proper TypeScript types for custom component wrapping. React 19 `ref` as prop pattern. Source: [motion.create docs](https://motion.dev/docs/react-motion-component#custom-components)
- **`correctParentTransform`** / **`transformViewBoxPoint`** (12.29.0) — MotionConfig helpers for `transformPagePoint`: correct CSS parent `transform` scale/rotate/skew, and SVG `viewBox` mismatch. Source: [MotionConfig docs — transformPagePoint](https://motion.dev/docs/react-motion-config#transformpagepoint)
- **`useDragControls`** `.stop()` / `.cancel()` (12.23.0) — Programmatic drag control lifecycle. Source: [changelog](https://github.com/motiondivision/motion/blob/main/CHANGELOG.md#12230)

### Motion 12.3–12.2 (NEW)
- **`usePresenceData`** (12.3.0) — Access `AnimatePresence` `custom` prop in children. Essential for passing game result direction to exit animations. Source: [AnimatePresence docs — access presence data](https://motion.dev/docs/react-animate-presence#access-presence-data)

### Motion 12.22 — Stagger API Change
- **`stagger()` with `from` / `ease` options** replaces deprecated `staggerChildren` and `staggerDirection` (12.22.0). Usage: `delayChildren: stagger(0.1, { from: 'last' })`. Source: [transition docs — delayChildren](https://motion.dev/docs/react-transitions#delaychildren)

### Motion < 12.3 (NEW)
- **`spring(visualDuration, bounce)`** shorthand syntax (11.12.0) — Easier spring config without memorizing stiffness/damping/mass. Source: [transition docs — visualDuration](https://motion.dev/docs/react-transitions#visualduration)
- **`MotionConfig.nonce`** — CSP nonce support for style blocks generated by Motion. Source: [MotionConfig docs — nonce](https://motion.dev/docs/react-motion-config#nonce)
- **AnimatePresence `anchorY`** (12.27.4) — Vertically position popped children in `popLayout` mode.
- **AnimatePresence `propagate`** (11.17.0) — Parent exit animations propagate to nested children.

## 14. GSAP Boundary Rules

**Rule 77**: GSAP ONLY for landing page (`app/(landing)/`). NEVER in domain folders.
**Rule 78**: GSAP and Framer Motion NEVER in the same component tree.

| Zone | Library |
|------|---------|
| `app/(landing)/` | GSAP |
| `games/`, `duels/`, `lobby/` | Framer Motion |
| Shared UI | CSS |

## 15. Reference Map

| Resource | Path | When |
|----------|------|------|
| Full game animation components | `references/game-sequences.md` | Copy/adapt CoinFlip, Dice, HigherLower |
| `useGameAnimation` hook | `references/game-sequences.md` § 4 | Reusable suspense→result→feedback |
| Page Visibility + Color-blind + Frame Budget | `references/animation-advanced.md` | Advanced topics |
| CSS animations | `tailwind-v4-shadcn` skill | Buttons, cards, toasts |
| Game plugin system | `frontend-web3` skill | GamePlugin integration |
