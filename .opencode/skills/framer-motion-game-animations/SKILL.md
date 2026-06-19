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

> Verificado: 2026-06-17 — Motion 12.40.0, React 19, React Compiler 1.0 (CryptoDuels)


## Context Economy

> **Lazy-load rule**: Do NOT read sub-files in this skill directory upfront. Only load them when the specific topic is needed:
> - `references/game-sequences.md` — load only when implementing multi-phase animation sequences for a specific game (coin flip, dice, higher/lower)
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
| `MotionConfig` | Global animation defaults | Wrap app for `reducedMotion`, `skipAnimations`, `transition` defaults |
| `usePresence` | Custom exit sequencing | Call `safeToRemove()` when exit done |
| `AnimationPlaybackControls` | Imperative animation control | `.stop()`, `.complete()` for suspense loop management |

Package: **`motion`** (current name since mid-2025 — independent project after Framer fork). Import from `motion/react`. `framer-motion` still works (same library under the hood). CryptoDuels currently has `motion@^12.40.0` installed.

```ts
// Correct import (Motion 12+)
import { motion, AnimatePresence, useAnimate } from 'motion/react';

// LazyMotion variant (mobile-optimized) — `m` lives in a SEPARATE entry point
import { LazyMotion, domAnimation } from 'motion/react';
import * as m from 'motion/react-m';  // separate sub-path → smallest tree-shake

// LazyMotion now shares React contexts between /m and main entry points (12.39.0+)
// `<m.div>` from the `/m` subpath correctly picks up features loaded by `<LazyMotion>` from the main entry point
```

> The `motion/react-m` sub-path is the official preferred way to import the lightweight `m` component since Motion 12. Importing `m` from `motion/react` still works but pulls more code into the initial bundle.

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

### Imperative timeline with `useAnimate`

`useAnimate` respects `MotionConfig reducedMotion` — sequences run instantly when reduced motion is on. Also respects `MotionConfig skipAnimations` (12.30.0+).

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

### Sequence repeat options (12.39.0+)

`repeatType` and `repeatDelay` now supported in animation sequences:

| `repeatType` | Behavior | Game use |
|-------------|----------|----------|
| `"loop"` | Continues forever (default) | Suspense spin |
| `"mirror"` | Plays forward then backward | Bounce feedback |
| `"reverse"` | Plays backward only | Exit fade |

```ts
await animate(scope.current, { rotateY: [0, 360] }, {
  duration: 0.4,
  repeat: Infinity,
  repeatType: 'loop',    // 12.39.0+
  ease: 'linear',
});
```

### `path` option in transition (12.40.0+)

Animate along a custom arc path:

```ts
await animate(element, { x: 100, y: 100 }, {
  transition: { path: { shape: 'M0,0 L100,100' } },
});
```

### `arc()` helper (12.40.0+)

Convenience for motion along an arc:

```ts
await animate(element, { x: 100, y: 100 }, {
  transition: { arc: { curvature: 0.5 } },
});
```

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

> Full hook: `references/game-sequences.md` § useGameAnimation.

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
<MotionConfig reducedMotion="user" skipAnimations={false}>
  <LazyMotion features={domAnimation}>
    <App />
  </LazyMotion>
</MotionConfig>
```

> `skipAnimations` (12.30.0+): Set to `true` to globally disable all animations. Useful for testing and CI. `useAnimate` respects this setting.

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

Library renamed from `framer-motion` to **`motion`** in v11; independent project since mid-2025. Latest: **v12.40.0** (May 21, 2026). CryptoDuels installed: `motion@^12.40.0` (alias `framer-motion` still works — zero breaking changes).

```ts
import { motion, AnimatePresence } from 'motion/react';   // preferred
import { motion, AnimatePresence } from 'framer-motion';  // legacy alias, identical
```

### React 19 + React Compiler 1.0 compatibility

Motion 12 is **fully compatible** with React 19 concurrent rendering AND React Compiler 1.0:

- `motion` components **bypass React's render cycle** — animated values update via WAAPI + JS fallback. No re-renders from animation frames.
- `useMotionValue` is signal-like, lives outside React state → React Compiler does NOT memoize animation values.
- Per CryptoDuels convention: NEVER manually `useMemo`/`useCallback` for motion values.
- Minimum React: **18.2+**. React 19 fully supported since Motion 12.0.

### Motion 12.39–12.40 (NEW)

- **`repeatType` / `repeatDelay`** in sequences (12.39.0) — `"loop"`, `"mirror"`, `"reverse"`
- **`skipAnimations`** on `MotionConfig` (12.30.0) — globally disable animations; `useAnimate` respects this
- **`LazyMotion` context sharing** (12.39.0) — `<m.div>` picks up features from `<LazyMotion>` on main entry
- **`path` option** in `transition` (12.40.0) — animate along custom paths
- **`arc()`** helper (12.40.0) — convenience for arc motion
- **`AnimatePresence` fixes** (12.39.0): object-form `initial` values on re-entry, `mode="wait"` stuck fix, children correctly removed, `mode` prop changeable at runtime
- **`AnimatePresence` stuck exit fix** (12.40.1 unpublished) — children interrupt fix
- **`dragSnapToOrigin` React 19 fix** (12.39.0) — preserves in-flight motion values across reorder

### Motion 12.36–12.38 (still relevant)

- **Modern color animations**: `oklch`, `oklab`, `lab`, `lch`, `color-mix(...)` animate directly — use for tier-based glow (Bronze/Silver/Gold)
- **`skipInitialAnimation`** on `useSpring` — prevents spring firing on mount (dice must NOT spin until VRF arrives)
- **Axis-locked layout**: `layout="x"` / `layout="y"` for single-axis transitions
- **Reduced Motion fix**: `transition` no longer overrides instant transitions when reduced motion is on
- **`framer-motion-3d` REMOVED** — CryptoDuels uses CSS `rotateY` + `perspective`, no R3F needed
- **Mini `animate` is 2.3kb** — viable for utility animations outside React
- **`view` renamed to `animateView`** with `interrupt: "wait"` default
- **`useSpring` framerate fix**: spring timing no longer affected by refresh rate (144Hz vs 60Hz)
- **Firefox flash fix**: final WAAPI styles committed synchronously
- **`ViewTimeline` support** added to `scroll` / `useScroll`
- **React 19 strict mode**: `AnimatePresence` double-mount in dev fixed
- **`layoutAnchor`** prop for custom anchor on relative projection boxes (12.38.0)
- **No breaking changes** in Motion 12 for React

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
| `useGameAnimation` hook | `references/game-sequences.md` § 4 | Reusable suspense→result→feedback pattern |
| `GameAnimationProps` interface | `references/game-sequences.md` § 5 | TypeScript types matching SPEC.md §8 |
| CSS animations (non-game) | `tailwind-v4-shadcn` skill | Buttons, cards, toasts, entrances |
| Game plugin system | `frontend-web3` skill | How GamePlugin integrates animation |
| Accessibility + focus | `web-design-guidelines` skill | ARIA, focus management during animations |
| GSAP landing page animations | `gsap-react`, `gsap-scrolltrigger` skills | Landing page only — never in domain folders |

---

## 15. Page Visibility Handling

> Full code in `references/animation-advanced.md` § Page Visibility

### Browser behavior in background tabs

| Mechanism | Background behavior |
|-----------|-------------------|
| `requestAnimationFrame` | **STOPS completely** — zero callbacks fire |
| `setTimeout` / `setInterval` | Throttled to max 1 call per 10s after ~10s in background |
| WebSocket messages | **Still arrive** — tabs with active WS are exempt from throttling |

**Core desync bug**: WS delivers VRF result, state machine advances to `'result'`, but rAF is frozen so suspense animation hasn't progressed. User returns to a stuck/glitched screen.

### Pattern: save flag, restore on return + mount check + VRF-while-hidden

1. **On hide**: stop suspense controls, stash `wasAnimating` flag
2. **On show**: if progress > 0.8, jump to final state (no replay); otherwise resume
3. **On mount**: never assume visible — `if (visibilityState === 'hidden') return;` then start when visible
4. **VRF result while hidden**: WS still delivers. Skip animation entirely, set `phase = 'feedback'` directly

```ts
const handler = () => {
  if (document.visibilityState === 'hidden') {
    wasAnimatingRef.current = phase === 'suspense'; controls?.stop();
  } else if (wasAnimatingRef.current) {
    progress > 0.8 ? jumpToFinal() : controls?.play();
    wasAnimatingRef.current = false;
  }
};
document.addEventListener('visibilitychange', handler);
```

### Color-Blind Safe Feedback

Winner/loser feedback MUST include icon + text label, not color alone (~8% of males are color-blind). Required: `<CheckCircle>` + "Won" / `<XCircle>` + "Lost" alongside green/red glow.

> Full code: `references/animation-advanced.md` § Color-Blind Safe Feedback

### Animation Frame Budget

Target 16ms/frame (60fps). Budget: CSS 3D ~4ms, Framer Motion ~2ms, React ~2ms, headroom ~8ms. Degradation: reduce glow → replace `box-shadow` with `opacity` → fall back to 2D → skip animation. Detect via `PerformanceObserver` longtask entries.

> Detection snippet: `references/animation-advanced.md` § Animation Frame Budget
