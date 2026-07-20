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

> Verificado: 2026-07-20 — Motion 12.42.2, RSC pattern, React 19, React Compiler 1.0 (CryptoDuels)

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
| `propagate` | Control gesture propagation on nested motion elements |

**Package**: `motion` (independent since mid-2025, fork from Framer). Import from `motion/react`. `framer-motion` still works (same library). CryptoDuels: `motion@^12.42.2`.

```ts
import { motion, AnimatePresence, useAnimate } from 'motion/react';
import { LazyMotion, domAnimation } from 'motion/react';
import * as m from 'motion/react-m';  // separate sub-path → smallest tree-shake
import * as motionClient from 'motion/react-client'; // RSC entrypoint for Server Components
```

> `motion/react-m` is the official preferred way to import lightweight `m` since Motion 12. Context sharing between `/m` and main entry points works since 12.39.0+.
>
> **RSC pattern**: `motion/react-client` is the React Server Components entrypoint. Import it in Server Components to avoid client-side bundle leak. `* as m` works inside RSC boundaries since Motion 12 — client-only code is tree-shaken automatically.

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

## 3.5 Propagate Gestures — tap prevention on children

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

## 3.6 onUpdate Callback — per-frame execution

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

## 4. Spring Physics — Dice Roll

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

> Full component with pip stagger: `references/game-sequences.md` § DiceRollAnimation.

## 5. Number Counter — Higher/Lower

```tsx
const count = useMotionValue(0);
const rounded = useTransform(count, Math.round);
useEffect(() => { animate(count, targetNumber, { duration: 0.8, ease: 'easeOut' }); }, [targetNumber]);
// Render: <motion.span>{rounded}</motion.span>
```

## 6. Orchestration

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

## 7. VRF Async Coordination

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

## 8. AnimatePresence

| Mode | Behavior | Use |
|------|----------|-----|
| `"wait"` | Exit before next enters | Game phase transitions |
| `"sync"` | Enter/exit simultaneously | Parallel overlapping reveals |
| `"popLayout"` | Exiting popped from flow | Toasts — NOT game phases (breaks 3D) |

**Key features**: `usePresence` for custom exits, `useIsPresent` to lock interactions during exit, `propagate` on nested motion elements (12.42.0+) for gesture isolation between game UI layers.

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

## 9. Performance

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

## 10. Winner/Loser Feedback

```tsx
const winnerVariants = { hidden: { scale: 0.9, opacity: 0 }, show: { scale: 1, opacity: 1, boxShadow: '0 0 32px rgba(34,197,94,0.6)', transition: { staggerChildren: 0.06 } } };
const loserVariants = { idle: { x: 0 }, shake: { x: [0,-8,8,-6,6,-4,4,0], backgroundColor: ['#1a1a2e','#450a0a','#1a1a2e'], transition: { duration: 0.5 } } };
<motion.div variants={phase === 'win' ? winnerVariants : loserVariants} initial="hidden" animate={phase === 'win' ? 'show' : 'shake'} />
```

## 11. Anti-Patterns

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

## 12. Version Notes

**Latest**: **v12.42.2** (Jul 2026). CryptoDuels: `motion@^12.42.2`.
**No breaking changes in 12.x** — all features additive. Safe upgrade from 12.0 → 12.42.2.
Sources: [Upgrade Guide](https://motion.dev/docs/upgrade-guide), [Changelog](https://github.com/motiondivision/motion/blob/main/CHANGELOG.md), [React API Docs](https://motion.dev/docs/react-motion-component)

### Motion 12.42 — RSC, Layout, Gestures (NEW)
- **`motion/react-client`** (12.42.0+) — RSC entrypoint: `import * as motion from 'motion/react-client'` for Server Components. Tree-shakes client-only code. Source: [motion/react-client docs](https://motion.dev/docs/react-motion-component#server-side-rendering)
- **`layout="position"`** — Resize elements without triggering child re-layout animations. Prevents distortion during aspect-ratio changes. Source: [layout="position" docs](https://motion.dev/docs/react-layout-animations#fixing-child-distortion-during-layout-animations)
- **`propagate={{ tap: false }}`** — Prevent gesture inheritance on child motion elements. Source: [propagate docs](https://motion.dev/docs/react-motion-component#propagate)
- **`onUpdate` callback** — Fired every animation frame during transition. Use for progress bars, debug overlays, VRF suspense sync. Source: [onUpdate docs](https://motion.dev/docs/react-motion-component#onupdate)
- **`animateView()` layer grouping** (12.42.0) — Layers auto-group by DOM hierarchy. `.group(false)` opt-out. Source: [changelog](https://github.com/motiondivision/motion/blob/main/CHANGELOG.md#12420)

### Motion 12.41–12.42 (NEW)
- **`animateView()` in core** (Jul 2026) — View Transition API wrapper now free in core, not Motion+ only. Fixes rough edges of native View Transition API. Useful for page transitions in lobby.

### Motion 12.39–12.40
- **`repeatType` / `repeatDelay`** in sequences (12.39.0) — `"loop"`, `"mirror"`, `"reverse"`
- **`skipAnimations`** on `MotionConfig` (12.30.0) — globally disable animations
- **`LazyMotion` context sharing** (12.39.0) — `<m.div>` picks up features from main entry
- **`path` / `arc()`** in transition (12.40.0) — custom arc motion
- **`AnimatePresence` fixes** (12.39.0) — object-form `initial`, `mode="wait"` stuck fix, `mode` changeable at runtime
- **`dragSnapToOrigin` React 19 fix** (12.39.0)

### Motion 12.36–12.38
- **Modern color animations**: `oklch`, `oklab`, `lch` animate directly
- **`skipInitialAnimation`** on `useSpring` — prevents spring firing on mount
- **`layout="x"` / `layout="y"`** — single-axis transitions
- **`ViewTimeline` support** in `scroll` / `useScroll`
- **`layoutAnchor`** prop (12.38.0) — custom anchor on relative projection boxes
- **React 19 strict mode**: `AnimatePresence` double-mount fixed

## 13. GSAP Boundary Rules

**Rule 77**: GSAP ONLY for landing page (`app/(landing)/`). NEVER in domain folders.
**Rule 78**: GSAP and Framer Motion NEVER in the same component tree.

| Zone | Library |
|------|---------|
| `app/(landing)/` | GSAP |
| `games/`, `duels/`, `lobby/` | Framer Motion |
| Shared UI | CSS |

## 14. Reference Map

| Resource | Path | When |
|----------|------|------|
| Full game animation components | `references/game-sequences.md` | Copy/adapt CoinFlip, Dice, HigherLower |
| `useGameAnimation` hook | `references/game-sequences.md` § 4 | Reusable suspense→result→feedback |
| Page Visibility + Color-blind + Frame Budget | `references/animation-advanced.md` | Advanced topics |
| CSS animations | `tailwind-v4-shadcn` skill | Buttons, cards, toasts |
| Game plugin system | `frontend-web3` skill | GamePlugin integration |
