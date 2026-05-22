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

> Verificado: 2026-05-22 — Motion 12.39.0 (`motion` package), React 19, React Compiler 1.0 (CryptoDuels)


## Context Economy

> **Lazy-load rule**: Do NOT read sub-files in this skill directory upfront. Only load them when the specific topic is needed:
> - `references/game-sequences.md` — load only when implementing multi-phase animation sequences for a specific game (coin flip, dice, higher/lower)
> - `references/game-animation-contract.md` — load only when implementing the shared `useGameAnimation` hook, the `GameAnimationProps`/`DuelResult` types, or the WebSocket → animation wiring
> - `references/animation-advanced.md` — load only when implementing visibilitychange handling, color-blind feedback, or frame budget detection
>
> Reading all sub-files eagerly wastes context tokens and degrades response quality.

# Framer Motion Game Animations

## 1. Animation Stack Decision

| Scenario | Tool | Why |
|----------|------|-----|
| Button hover, card entrance, fade in/out | `tailwind-animations` (CSS) | Zero JS, compositor-only, no bundle cost |
| Lobby transitions, tab switches | `tailwind-animations` or `motion` variants | Simple enough for CSS |
| Coin flip 3D rotation | `motion` | Requires `rotateY`, `perspective`, `transformStyle` |
| Dice roll spring physics | `motion` | Spring config + multi-axis requires JS |
| Number counter (Higher/Lower) | `motion` | `useMotionValue` + `animate` for smooth per-frame |
| Suspense loop until VRF resolves | `motion` + `useAnimate` | Imperative control (`await`, `cancel`) |
| Winner/loser feedback sequence | `motion` variants + `useAnimate` | Orchestrated multi-element choreography |

> See `tailwind-v4-shadcn` skill for CSS-only animation patterns. Use Framer Motion only where CSS falls short.

---

## 2. Core APIs Quick Reference

| API | Use Case | Notes |
|-----|----------|-------|
| `motion.div` / `m.div` | Animated elements | `m` requires `LazyMotion` wrapper |
| `variants` | Declarative state → animation | Propagate to children via `initial`/`animate` |
| `AnimatePresence` | Mount/unmount transitions | Wrap conditionally-rendered elements |
| `useAnimate` | Imperative sequences | Returns `[scope, animate]`; `await animate(...)` |
| `useMotionValue` | Per-frame values without re-render | Drive `useTransform`, `useSpring` |
| `useSpring` | Reactive spring from motion value | Use for trailing/follow effects |
| `useTransform` | Map one value to another | `useTransform(x, [0,1], ['red','blue'])` |
| `LazyMotion` | Code-split motion features | `features={domAnimation}` → ~5kb vs ~25kb |
| `MotionConfig` | Global animation defaults | Wrap app for `reducedMotion`, `transition` defaults |
| `usePresence` | Custom exit sequencing | Call `safeToRemove()` when exit done |
| `usePageInView` | Tab visibility tracking | Pause/resume on background tab; replaces manual `visibilitychange` for simple cases |

Package: **`motion`** (independent project since mid-2025, formerly `framer-motion`). CryptoDuels installs `motion@^12.39.0`. Legacy `framer-motion` alias still resolves to the same library — zero breaking changes, migration is import-path only.

```ts
// Correct import (Motion 12+)
import { motion, AnimatePresence, useAnimate } from 'motion/react';

// LazyMotion variant (mobile-optimized) — `m` lives in a SEPARATE entry point
import { LazyMotion, domAnimation } from 'motion/react';
import * as m from 'motion/react-m';  // separate sub-path → smallest tree-shake
```

> The `motion/react-m` sub-path is the official preferred way to import the lightweight `m` component since Motion 12. Importing `m` from `motion/react` still works but pulls more code into the initial bundle.
> **LazyMotion CJS fix (v12.39)**: React contexts are now shared between `motion/react` and `motion/react-m` CJS bundles — `<m.div>` correctly picks up features loaded by a `<LazyMotion>` from the main entry point.

---

## 3. 3D Transforms — Coin Flip

Key CSS properties for 3D flip:

```tsx
// Container: perspective context
<div style={{ perspective: 800 }}>
  {/* Card: preserve-3d so front/back stack in 3D space */}
  <motion.div
    style={{ transformStyle: 'preserve-3d', position: 'relative' }}
    animate={{ rotateY: isHeads ? 0 : 180 }}
    transition={{ duration: 0.6, ease: 'easeInOut' }}
  >
    {/* Front face */}
    <div style={{ backfaceVisibility: 'hidden' }}>Heads</div>
    {/* Back face: pre-rotated 180° so it shows when card flips */}
    <div style={{ backfaceVisibility: 'hidden', rotateY: 180, position: 'absolute', inset: 0 }}>Tails</div>
  </motion.div>
</div>
```

> Full suspense loop + result reveal: see `references/game-sequences.md` § CoinFlipAnimation.

---

## 4. Spring Physics — Dice Roll

Spring parameter reference:

| Param | Low value | High value | Default |
|-------|-----------|------------|---------|
| `stiffness` | Slow, lazy bounce | Fast, snappy | 100 |
| `damping` | Oscillates long | Stops quickly | 10 |
| `mass` | Lighter feel | Heavier feel | 1 |
| `bounce` | 0 = no bounce | 1 = max bounce | — (alias for damping) |
| `velocity` | — | — | Initial velocity from prev state |

```tsx
<motion.div
  animate={{ rotateX: finalX, rotateY: finalY, rotateZ: finalZ }}
  transition={{ type: 'spring', stiffness: 80, damping: 12, mass: 1.2 }}
/>
```

Dice roll suspense: rapidly cycle rotations until VRF resolves, then animate to final face.

> Full component with pip stagger reveal: `references/game-sequences.md` § DiceRollAnimation.

---

## 5. Number Counter — Higher/Lower

| Approach | Perf | Use When |
|----------|------|----------|
| `useMotionValue` + `animate(mv, target)` | Best — no re-renders | Smooth counter, per-frame updates |
| `useSpring(motionValue)` | Good — reactive spring | Counter that follows another value |
| Slot-machine (stagger digit swap) | Theatrical | High drama reveal, short number |

```tsx
const count = useMotionValue(0);
const rounded = useTransform(count, Math.round);

useEffect(() => {
  animate(count, targetNumber, { duration: 0.8, ease: 'easeOut' });
}, [targetNumber]);

// Render: <motion.span>{rounded}</motion.span>
```

> Full Higher/Lower component with guess submit + color feedback: `references/game-sequences.md` § HigherLowerAnimation.

---

## 6. Orchestration Patterns

### Variant propagation (stagger)

```ts
const container = { hidden: { opacity: 0 }, show: { opacity: 1, transition: { staggerChildren: 0.08, delayChildren: 0.2 } } };
const item = { hidden: { y: 20, opacity: 0 }, show: { y: 0, opacity: 1 } };
// Parent animate="show" propagates to all motion children using item variants
```

`stagger()` extended options (v12.19+):

```ts
// Stagger from center outward — good for dice pip reveal
animate('.pip', { scale: [0, 1.3, 1] }, { delay: stagger(0.04, { from: 'center' }) });
// from: 'first' (default) | 'last' | 'center' | index (number)
// ease: apply easing to the stagger timing curve
animate('.pip', { opacity: [0, 1] }, { delay: stagger(0.05, { from: 'last', ease: 'easeIn' }) });
```

### Imperative timeline with `useAnimate`

`useAnimate` respects `MotionConfig reducedMotion` — sequences run instantly when reduced motion is on.

`animate(selector, keyframes, options)` returns a Promise. `await` chains steps.

| `at` option | Behavior |
|-------------|----------|
| `0` | Start at t=0 (default) |
| `"<"` | Start when previous finishes |
| `"-0.2"` | Overlap previous by 0.2s |
| `0.5` | Absolute timestamp |

```ts
const [scope, animate] = useAnimate();

async function playSequence() {
  await animate('.coin', { rotateY: 720 }, { duration: 0.8 });
  await animate('.result', { opacity: 1, scale: [0.8, 1] }, { duration: 0.3 });
  animate('.prize', { y: [20, 0], opacity: [0, 1] }, { delay: stagger(0.05) });
}
```

> **v12.39**: `repeatType` and `repeatDelay` are now supported in sequence segments. Previously these were silently ignored in `animate([...])` calls — safe to use in suspense loops defined as sequences.

### `onAnimationComplete` callback

```tsx
<motion.div animate={controls} onAnimationComplete={() => setPhase('result')} />
```

---

## 7. VRF Async Coordination

The central pattern for CryptoDuels games:

```
Mount → Start suspense loop → WS delivers VRF result → Stop loop →
Land on result → Winner/Loser feedback → Hold 2s → Transition out
```

```tsx
const [scope, animate] = useAnimate();
const suspenseRef = useRef<AnimationPlaybackControls | null>(null);
const [phase, setPhase] = useState<'suspense' | 'result' | 'feedback'>('suspense');

useEffect(() => { // Start suspense loop on mount
  suspenseRef.current = animate(scope.current, { rotateY: [0, 360] }, { duration: 0.4, repeat: Infinity, ease: 'linear' });
}, []);

const handleResult = useCallback(async (result: DuelResult) => { // WS delivers VRF result
  suspenseRef.current?.stop(); setPhase('result');
  await animate(scope.current, { rotateY: result.isHeads ? 0 : 180 }, { type: 'spring', stiffness: 120, damping: 14 });
  setPhase('feedback');
}, [animate, scope]);
```

> Full hook: `references/game-animation-contract.md` § 1 useGameAnimation.

---

## 8. AnimatePresence — Phase Transitions

| Mode | Behavior | CryptoDuels use |
|------|----------|-----------------|
| `"wait"` | Exit completes before next enters | Game phase transitions (suspense→result→feedback) |
| `"sync"` | Enter/exit simultaneously | Parallel overlapping reveals |
| `"popLayout"` | Exiting element popped from flow immediately; siblings reflow | Toast/notification stacks — NOT game phases (breaks 3D context) |

```tsx
<AnimatePresence mode="wait">  {/* exit completes before next child enters */}
  <motion.div key={gamePhase} initial={{ opacity: 0, y: 20 }}
    animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -20 }} transition={{ duration: 0.25 }}>
    {gamePhase === 'suspense' && <SuspenseView />}
    {gamePhase === 'result' && <ResultView />}
    {gamePhase === 'feedback' && <FeedbackView />}
  </motion.div>
</AnimatePresence>
```

**Custom exit with `usePresence`** — async exit control: call `safeToRemove()` when done. `useEffect(() => { if (!isPresent) playExitSequence().then(safeToRemove); }, [isPresent]);`

**`useIsPresent`** — lock interactions while component is exiting (prevents double-tap on winner screen): `const isPresent = useIsPresent(); <button disabled={!isPresent}>Play again</button>`

**`propagate`** on nested `AnimatePresence` — child exits also fire when parent `AnimatePresence` exits. Set on the inner `<AnimatePresence propagate>` when a modal wraps animated game content.

---

## 9. Performance

### Property cost tiers

| Tier | Properties | Cost |
|------|-----------|------|
| Compositor (free) | `transform` (translate, rotate, scale), `opacity` | GPU only, no layout |
| Paint (medium) | `color`, `background`, `boxShadow`, `borderColor` | Repaint, no layout |
| Layout (expensive) | `width`, `height`, `padding`, `margin`, `top/left` | Full layout recalc |

**Rules:**
- Always animate `transform` + `opacity`. Never animate `width`/`height` directly — use `scaleX`/`scaleY`.
- `useMotionValue` over `useState` for per-frame values — no React re-renders.
- `LazyMotion` + `m` instead of `motion` on mobile — reduces bundle ~80%.
- `will-change: transform` only on elements that animate every frame (suspense loop).
- `MotionConfig reducedMotion="user"` — respects OS accessibility preference.

```tsx
// App root
<MotionConfig reducedMotion="user">
  <LazyMotion features={domAnimation}>
    <App />
  </LazyMotion>
</MotionConfig>
```

### data-reduce-motion attribute (from HeroUI v3)

HTML attribute for programmatic control (UI toggle, tests, demos). CSS kills UI animations; `data-reduce-motion="false"` forces animations even if OS disables them.

```css
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after { animation-duration: 0.01ms !important; transition-duration: 0.01ms !important; }
}
[data-reduce-motion="true"] *, [data-reduce-motion="true"] *::before,
[data-reduce-motion="true"] *::after { animation-duration: 0.01ms !important; transition-duration: 0.01ms !important; }
```

```tsx
const reduceMotion = document.documentElement.dataset.reduceMotion === 'true';
<MotionConfig reducedMotion={reduceMotion ? 'always' : 'user'}>
```

### CRITICAL: Game animations IGNORE prefers-reduced-motion

Game animations (coin flip, dice roll, higher/lower) are **gameplay-essential**, not decorative. Check `data-reduce-motion="true"` for explicit opt-out, NOT the OS media query. Respect `prefers-reduced-motion` for UI animations only (landing, transitions, hover).

```ts
const forceSkip = document.documentElement.dataset.reduceMotion === 'true'; // Game
const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches; // UI only
```

**Known bug**: Windows "Animation effects" OFF → Chrome reports `prefers-reduced-motion: reduce` → coin flip skipped entirely. Playwright misses it (uses browser defaults).

**CSS override for game containers** — exempt `[data-game-animation]` from the global kill rule:

```css
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after { animation-duration: 0.01ms !important; transition-duration: 0.01ms !important; }
  [data-game-animation] * { animation-duration: revert !important; transition-duration: revert !important; }
}
```

```tsx
<div data-game-animation><CoinFlipAnimation ... /></div>  {/* NOT inside AnimatePresence */}
```

---

## 10. Winner/Loser Feedback

```tsx
const winnerVariants = { // scale up + green glow + stagger prize
  hidden: { scale: 0.9, opacity: 0 },
  show: { scale: 1, opacity: 1, boxShadow: '0 0 32px rgba(34,197,94,0.6)', transition: { staggerChildren: 0.06 } }
};
const loserVariants = { // shake + red flash
  idle: { x: 0, opacity: 1 },
  shake: { x: [0,-8,8,-6,6,-4,4,0], backgroundColor: ['#1a1a2e','#450a0a','#1a1a2e'], transition: { duration: 0.5, ease: 'easeInOut' } }
};
<motion.div variants={phase === 'win' ? winnerVariants : loserVariants}
  initial="hidden" animate={phase === 'win' ? 'show' : 'shake'} />
```

---

## 11. Anti-Patterns

| Anti-Pattern | Correct Approach |
|-------------|-----------------|
| `animate={{ width: '100%' }}` | `animate={{ scaleX: 1 }}` with `transformOrigin` |
| `useState` for animated values | `useMotionValue` + `useTransform` |
| Animating on every render | `useEffect` deps or `useAnimation` controls |
| `motion.div` everywhere | `m.div` inside `LazyMotion` on mobile |
| `will-change` on static elements | Only on elements animating every frame |
| Nesting `AnimatePresence` without keys | Always provide unique `key` on children |
| `transition` inside `animate` prop | Use `transition` prop at element level |
| Chaining `setTimeout` for sequences | `await animate(...)` imperative chains |
| Ignoring `safeToRemove()` | Always call on unmount after custom exit |
| Re-creating animation controls each render | Stabilize with `useCallback`/`useRef` |
| Running suspense loop with `setInterval` | `animate(..., { repeat: Infinity })` |
| `rotateY` without `perspective` on parent | Set `perspective: 800` on container |
| Missing `backfaceVisibility: 'hidden'` | Both faces need it for clean 3D flip |
| Skipping `MotionConfig reducedMotion` | Always wrap app root |
| **opacity on ancestor of 3D element** | `opacity < 1` forces `transform-style: flat`, killing `preserve-3d`. AnimatePresence starts at `opacity: 0` → flattens 3D children. Render game animation OUTSIDE AnimatePresence. |
| **double perspective container** | Two nested `perspective` values → Chrome flattens 3D context. Single perspective on parent only. |
| **game animation inside AnimatePresence** | AnimatePresence `opacity: 0` on enter flattens 3D. Keep `<div data-game-animation>` OUTSIDE AnimatePresence. |
| **checking OS media query for game skip** | `matchMedia('(prefers-reduced-motion: reduce)')` skips game animations when Windows effects OFF. Check `dataset.reduceMotion === 'true'` instead. Playwright misses this bug. |

---

## 12. Package Note & Version

Library renamed from `framer-motion` to **`motion`** in v11; independent project since mid-2025. Latest: **v12.38.0** (April 2026). CryptoDuels installed: `framer-motion@^12.38.0` (alias still works — zero breaking changes, migration is import-path-only).

```ts
import { motion, AnimatePresence } from 'motion/react';   // preferred
import { motion, AnimatePresence } from 'framer-motion';  // legacy alias, identical
```

### React 19 + React Compiler 1.0 compatibility

Motion 12 is **fully compatible** with React 19 concurrent rendering AND React Compiler 1.0 (CryptoDuels uses both):

- `motion` components **bypass React's render cycle** — animated values update via the browser's native pipeline (WAAPI + JS fallback for spring/gesture). No re-renders triggered by animation frames.
- `useMotionValue` is signal-like and lives outside React state → React Compiler does NOT memoize animation values.
- Per CryptoDuels convention (React Compiler active): NEVER manually `useMemo`/`useCallback` for motion values — the compiler handles ordinary deps and motion values are already opt-out of re-render.
- Minimum React: **18.2+**. React 19 fully supported since Motion 12.0.

### Motion 12.36–12.38+ highlights (relevant for CryptoDuels games)

- **Modern color animations**: `oklch`, `oklab`, `lab`, `lch`, `color-mix(...)` animate directly. Use these for tier-based glow (Bronze/Silver/Gold) — Tailwind v4 already exposes `oklch` design tokens.
- **`skipInitialAnimation`** on `useSpring` — prevents spring firing on mount (useful for dice that must NOT spin until VRF arrives)
- **Axis-locked layout animations**: `layout="x"` / `layout="y"` for single-axis layout transitions
- **Reduced Motion fix**: `transition` no longer overrides instant transitions when reduced motion is on — `MotionConfig reducedMotion="user"` now behaves predictably
- **`pointercancel` no longer pollutes pan gesture history** — fewer ghost gestures on touch
- **`framer-motion-3d` REMOVED** — CryptoDuels does NOT use 3D scenes; coin flip is CSS `rotateY` + `perspective`, no R3F needed
- **Mini `animate` is 2.5kb** — viable for utility animations outside React
- **`view` renamed to `animateView`** with new `interrupt: "wait"` default
- **`useSpring` framerate fix**: spring timing no longer affected by monitor refresh rate (144Hz vs 60Hz)
- **Firefox flash fix**: final WAAPI styles committed synchronously on animation end — no flash of incorrect styles
- **`ViewTimeline` support** added to `scroll` / `useScroll` for native scroll-driven animations
- **React 19 strict mode**: `AnimatePresence` bug (double-mount in dev) fixed; types updated for React 19
- **`AnimatePresence` `mode` prop** can now change dynamically at runtime
- **No breaking changes** in Motion 12 for React

### Motion 12.39 (May 2026) — additional deltas

- **`repeatType` / `repeatDelay` in sequences**: now accepted per-segment in `animate([...])` calls — previously silently ignored
- **Variants re-run identical keyframes**: switching between two variant labels that share the same keyframe array now re-triggers the animation (important for looped suspense phases)
- **Drag + React 19 reorder**: in-flight motion value animations preserved across unmount/remount caused by list reorder — `dragSnapToOrigin` no longer strands the transform
- **LazyMotion CJS context sharing**: `motion/react` and `motion/react-m` CJS bundles now share React context — `<m.div>` picks up features from `<LazyMotion>` correctly in mixed-bundle setups

---

## 13. GSAP / Framer Motion Boundary Rules

**Rule 77: GSAP is ONLY for the landing page.**
GSAP (including `gsap-react`, `gsap-scrolltrigger`, `gsap-core`) must NEVER be used inside domain folders (`duels/`, `games/`, `wallet/`, `lobby/`, `auth/`). Landing page animations live in `app/(landing)/` — that is the only location where GSAP is allowed.

**Rule 78: GSAP and Framer Motion NEVER in the same component tree.**
Do not import both `gsap` and `motion`/`framer-motion` in the same component or its children. Choose one per subtree. Landing page = GSAP. Game animations / domain UI = Framer Motion.

| Zone | Animation Library |
|------|------------------|
| `app/(landing)/` | GSAP |
| `games/`, `duels/`, `lobby/`, `wallet/` | Framer Motion (`motion/react`) |
| Shared UI components | CSS (`tailwind-animations`) |

---

## 14. Reference Map

| Resource | Path | When to use |
|----------|------|-------------|
| Full game animation components | `references/game-sequences.md` | Copy/adapt CoinFlip, Dice, HigherLower |
| `useGameAnimation` hook | `references/game-animation-contract.md` § 1 | Reusable suspense→result→feedback pattern |
| `GameAnimationProps` interface | `references/game-animation-contract.md` § 2 | TypeScript types matching SPEC.md §8 |
| WebSocket → animation wiring | `references/game-animation-contract.md` § 3 | Connect duel result stream to the animation |
| Page Visibility full implementation | `references/animation-advanced.md` § Page Visibility | VRF-while-hidden + progress-jump edge cases |
| CSS animations (non-game) | `tailwind-v4-shadcn` skill | Buttons, cards, toasts, entrances |
| Game plugin system | `frontend-web3` skill | How GamePlugin integrates animation |
| Accessibility + focus | `web-design-guidelines` skill | ARIA, focus management during animations |
| GSAP landing page animations | `gsap-react`, `gsap-scrolltrigger` skills | Landing page only — never in domain folders |

---

## Page Visibility Handling

Two-tier approach: **`usePageInView`** for simple pause/resume; **manual `visibilitychange`** for the CryptoDuels VRF edge cases.

### Tier 1 — `usePageInView` hook (Motion 12.19+)

Motion-native hook that tracks `document.visibilityState`. SSR-safe. Replaces manual `visibilitychange` listeners for basic pause/resume:

```ts
import { usePageInView } from 'motion/react';

const { isInView } = usePageInView();
// isInView === false when tab is hidden → stop suspense loops
```

Sufficient for: pause loop when hidden, resume when visible.

### Tier 2 — Manual `visibilitychange` (CryptoDuels VRF edge cases)

Required when the suspense loop has progress state or a VRF result can arrive while hidden:

1. **On hide**: stop suspense controls, stash `wasAnimating` flag
2. **On show**: if progress > 0.8, jump to final (no replay); otherwise resume
3. **On mount**: never assume visible — check `visibilityState === 'hidden'` and defer start
4. **VRF while hidden**: WS still delivers. Skip animation, set `phase = 'feedback'` directly

**Use `visibilitychange`, NOT `blur`/`focus`** — `blur` fires on DevTools click even when page is visible.

> Full implementation with all edge cases: `references/animation-advanced.md` § Page Visibility

### Color-Blind Safe Feedback

Winner/loser feedback MUST include icon + text label, not color alone (~8% of males are color-blind). Required pattern: `<CheckCircle>` + "Won" / `<XCircle>` + "Lost" alongside the green/red glow.

> Full code with Phosphor icons: `references/animation-advanced.md` § Color-Blind Safe Feedback

### Animation Frame Budget

Target 16ms/frame (60fps). Per-frame budget: CSS 3D ~4ms, Framer Motion ~2ms, React reconciliation ~2ms, headroom ~8ms. Degradation ladder when exceeded: reduce glow → replace `box-shadow` with `opacity` → fall back to 2D → skip animation. Detect via `PerformanceObserver` longtask entries.

> Detection snippet + full ladder: `references/animation-advanced.md` § Animation Frame Budget
