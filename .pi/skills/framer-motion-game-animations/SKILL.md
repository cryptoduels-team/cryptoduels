---
name: framer-motion-game-animations
description: >-
  Framer Motion game animation patterns for CryptoDuels instant games.
  CSS-first 3D (coin flip, dice) + FM for non-3D elements, spring physics,
  number counter reveal (HigherLower), orchestrated multi-phase sequences
  with AnimatePresence, VRF async coordination (suspense → result → feedback),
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

> Verificado: 2026-11-17 — Motion 14.14.0, CSS-first 3D pattern (repo), React 19.3.1 ViewTransition, React Compiler 1.0
>
> **v14 migration status**: Latest npm = 14.14.0 (2026-11-13). CryptoDuels `apps/web/package.json`: `motion@^14.8.0` (resolves to latest 14.x). v14: NO user-facing breaking changes — only removal of internal `framer-motion` shims (smaller bundle). Source: [npm](https://registry.npmjs.org/motion), [CHANGELOG](https://github.com/motiondivision/motion/blob/main/CHANGELOG.md), [react-upgrade-guide](https://motion.dev/docs/react-upgrade-guide#140).
>
> **New since 2026-11-10**: `scopeMotion`/`useScopeMotion` (14.5.0) — scope animations, gestures, default transitions, media queries, and cleanup. `motion/react-animate-view` — dedicated sub-path (14.x). `motion/react-mini` — mini build sub-path (14.x). `LazyMotion` async hydration blink fix (14.14.0). `layout` preserves spring velocity in animated layers (14.13.0, better mobile scroll/list perf). `mass: "auto"` — relative spring mass by element size (14.13.0). `visualDuration`/`bounce` respect `velocity` — natural springs on touch (14.12.0). Migration guide: [react-upgrade-guide](https://motion.dev/docs/react-upgrade-guide).

## Context Economy

> **Lazy-load rule**: Do NOT read sub-files upfront. Only load when the specific topic is needed:
> - `references/game-sequences.md` — load only when implementing multi-phase animation sequences
> - `references/animation-advanced.md` — load only when implementing visibilitychange, color-blind, or frame budget

# Framer Motion Game Animations

## 1. Animation Stack Decision

CryptoDuels uses **CSS-first 3D** for coin/dice and **Framer Motion only for non-3D** elements (pulse rings, glow, status text). Higher/Lower (no 3D) uses FM throughout.

| Scenario | Tool | Why |
|----------|------|-----|
| Button hover, card entrance, fade | `tailwind-animations` (CSS) | Zero JS, compositor-only |
| 3D coin flip | **CSS** `@keyframe` + `transition` | FM `motion.div` inside `perspective` flattens 3D (CSS spec: `opacity < 1` on ancestor → `transform-style: flat`). FM used ONLY for pulse ring, glow, text. |
| Dice roll spring | **CSS** `@keyframe` + `transition` | Same: FM only for non-3D overlay (pulse, glow, pip stagger on plain `div`). |
| Number counter (HigherLower) | `motion` + `AnimatePresence` | No 3D — FM safe here. Use `AnimatePresence mode="wait"` for phase transitions. |
| Winner/loser feedback | `motion` variants + `AnimatePresence` | Non-3D, safe in AnimatePresence |

> See `tailwind-v4-shadcn` skill for CSS-only patterns. **3D games use CSS-first**; Framer Motion is restricted to non-3D sibling elements. See §4 for the proven pattern.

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

**Package**: `motion` (independent since mid-2025, fork from Framer). Import from `motion/react`. `framer-motion` still works (same library). CryptoDuels: `motion@^14.8.0`, resolved to latest 14.x in lockfile.

```ts
import { motion, AnimatePresence, useAnimate, stagger } from 'motion/react';
import { LazyMotion, domAnimation } from 'motion/react';
import * as m from 'motion/react-m';  // separate sub-path → smallest tree-shake
import * as motionClient from 'motion/react-client'; // RSC entrypoint for Server Components
import { AnimateView } from 'motion/react-animate-view'; // dedicated AnimateView sub-path (14.x)
import { motion as miniMotion } from 'motion/react-mini'; // mini build sub-path (14.x)
```

> `motion/react-m` is the official preferred way to import lightweight `m` since Motion 12. Context sharing between `/m` and main entry points works since 12.39.0+.
> `motion/react-animate-view` — dedicated npm sub-path for AnimateView (14.x).
> `motion/react-mini` — mini React build, smallest tree-shake footprint (14.x).
> **⚠️ Breaking 13.0.0 — `@emotion/is-prop-valid` removed**: Motion no longer bundles `@emotion/is-prop-valid`. When using `styled` from emotion with `motion`, props now pass through to the DOM unfiltered. Wrap your app with `<MotionConfig isValidProp={isPropValid}>` (import `isPropValid` from `@emotion/is-prop-valid`) to restore filtering. Source: [Upgrade Guide § 13.0](https://motion.dev/docs/react-upgrade-guide#130).
> **CryptoDuels unaffected** (uses Tailwind v4, not CSS-in-JS).
> **RSC pattern**: `motion/react-client` is the React Server Components entrypoint. Import it in Server Components to avoid client-side bundle leak. `* as m` works inside RSC boundaries since Motion 12 — client-only code is tree-shaken automatically.

> `motion/react-m` is the official preferred way to import lightweight `m` since Motion 12. Context sharing between `/m` and main entry points works since 12.39.0+.
>
> **⚠️ BREAKING 13.0.0 — `@emotion/is-prop-valid` removed**: Motion no longer bundles `@emotion/is-prop-valid`. When using `styled` from emotion with `motion`, props now pass through to the DOM unfiltered. Wrap your app with `<MotionConfig isValidProp={isPropValid}>` (import `isPropValid` from `@emotion/is-prop-valid`) to restore filtering. Source: [Upgrade Guide § 13.0](https://motion.dev/docs/react-upgrade-guide#130)
>
> **RSC pattern**: `motion/react-client` is the React Server Components entrypoint. Import it in Server Components to avoid client-side bundle leak. `* as m` works inside RSC boundaries since Motion 12 — client-only code is tree-shaken automatically.

## 3.2 motion.create() — Custom Component Wrappers

Wrap React components with motion capabilities. React 19 passes `ref` as a prop (no `forwardRef`):

```tsx
import { motion } from 'motion/react';
const MotionButton = motion.create((props) => <button ref={props.ref}>{props.children}</button>);
const MotionCircle = motion.create('circle', { type: 'svg' });
```

> **CRITICAL**: Never call inside render — creates new component each render. Must be module scope.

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

`propagate={{ tap: false }}` stops child motion elements from inheriting parent gesture states. Essential for nested interactive game UI. Source: [motion docs — propagate](https://motion.dev/docs/react-motion-component#propagate) (12.42.0+).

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
>
> **v13.3.0**: `animate` path drawing calculations fixed — ensure arc/shape transitions render correctly during `onUpdate` callbacks. Source: [changelog](https://github.com/motiondivision/motion/blob/main/CHANGELOG.md#1330)

### MotionConfig transformPagePoint (12.29.0+)

Built-in helpers: `correctParentTransform(parentRef)` for CSS transform parents, `transformViewBoxPoint(svgRef)` for SVG viewBox mismatch. Source: [MotionConfig docs](https://motion.dev/docs/react-motion-config#transformpagepoint)

### Animation lifecycle callbacks

| Callback | Game use |
|----------|----------|
| `onAnimationStart` | Track suspense→result transition |
| `onAnimationComplete` | Play sound, trigger next phase |
| `onLayoutAnimationStart/Complete` | Safe interaction after layout settles |

> Layout callbacks are separate. Source: [motion component docs — callbacks](https://motion.dev/docs/react-motion-component)

## 4. 3D Transforms — Coin Flip (CSS-first)

**CRITICAL: Never use `motion.div` as an ancestor of CSS 3D.** Per CSS spec, `opacity < 1` on any ancestor forces `transform-style: flat`, destroying `preserve-3d`. The proven CryptoDuels pattern:

| Element | Tool |
|---------|------|
| `perspective: 800` container | Plain `div` (no motion wrapper) |
| Suspense spin | CSS `@keyframe` class toggle |
| Flip rotation | CSS `transition` on `rotateY` (set via `useState`) |
| Pulse ring / glow / status | `m.div` + `AnimatePresence` (siblings or separate containers) |

```tsx
// CoinFlipAnimation.tsx — real repo pattern
<div className="relative flex items-center justify-center">
  {/* Pulse ring — FM OK, NOT an ancestor of 3D */}
  <AnimatePresence>
    {isSuspense && (
      <m.div
        key="pulse-ring"
        className="absolute rounded-full"
        initial={{ opacity: 0, scale: 0.8 }}
        animate={{ opacity: [0.5, 0.15], scale: [1, 1.3] }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.4, repeat: Infinity, ease: 'linear' }}
      />
    )}
  </AnimatePresence>

  {/* Single perspective container — plain div, NO m.div */}
  <div style={{ perspective: 800, transform: showFeedback ? 'scale(1.1)' : 'scale(1)' }}>
    <div
      style={{
        transformStyle: 'preserve-3d',
        transition: isFlipping ? 'rotateY 1.5s ease-out' : 'none',
        rotateY: isSuspense ? 0 : rotateY, // state-driven, not motion.animate
      }}
    >
      <div className="..." style={{ backfaceVisibility: 'hidden' }}>CARA</div>
      <div className="..." style={{ backfaceVisibility: 'hidden', rotateY: '180deg' }}>CRUZ</div>
    </div>
  </div>

  {/* Feedback glow — sibling, NOT inside perspective */}
  {showFeedback && (
    <m.div
      className="absolute rounded-full pointer-events-none"
      style={{ background: `radial-gradient(circle, ${winnerGlow} 0%, transparent 70%)` }}
      initial={{ opacity: 0, scale: 0.8 }}
      animate={{ opacity: 1, scale: 1.2 }}
    />
  )}
</div>
```

> **Why this architecture**:
> - Plain `div` with `perspective: 800` — no FM wrapper means no opacity/transform interference with 3D.
> - CSS `@keyframe` for suspense spin — zero JS overhead, compositor-only, survives visibilitychange.
> - CSS `transition` on `rotateY` — hardware-accelerated (x, y, scaleX, scaleY, rotateY, rotateX are compositor-only since Motion 14.2.0).
> - FM `m.div` for pulse ring, glow, status — safe because these are NOT ancestors of the 3D coin.
> - State via `useState` — React Compiler handles the updates; no need for `useMotionValue` on simple phase-driven animations.
>
> **Same pattern for Dice**: each die in its OWN perspective container (not shared), FM only for pulse ring/glow overlays.
> Source: `apps/web/src/games/coin-flip/CoinFlipAnimation.tsx`, `apps/web/src/games/dice/DiceField.tsx`.
>
> Full suspense loop + result reveal: `references/game-sequences.md` (updated to CSS-first pattern).

## 5. Spring Physics — Dice Roll (FM for non-3D overlays)

Spring physics in CryptoDuels is used for **non-3D** elements only (pulse rings, glow, pip stagger). Dice roll rotation itself is CSS-first.

| Param | Low value | High value | Default |
|-------|-----------|------------|---------|
| `stiffness` | Slow, lazy bounce | Fast, snappy | 100 |
| `damping` | Oscillates long | Stops quickly | 10 |
| `mass` | Lighter feel | Heavier feel | 1 |

```tsx
// Pulse ring during dice suspense — FM spring animation
<motion.div
  className="absolute rounded-full"
  animate={{ scale: [1, 1.2], opacity: [0.5, 0.15] }}
  transition={{
    type: 'spring',
    stiffness: 80,
    damping: 12,
    mass: 1.2,
    repeat: Infinity,
    duration: undefined,
  }}
/>
```

> **v14.13.0**: `layout` preserves spring velocity in animated layers — better mobile performance in scroll/list contexts. `mass: "auto"` sets spring mass relative to element size (auto-detects from bounding rect). `visualDuration`/`bounce` now respect `velocity` — more natural springs on touch (v14.12.0).
> Source: [CHANGELOG #14130](https://github.com/motiondivision/motion/blob/main/CHANGELOG.md#14130), [CHANGELOG #14120](https://github.com/motiondivision/motion/blob/main/CHANGELOG.md#14120).

> **v13.4.0**: `AnimateView` for React 19.3 — View transitions built on React's native `ViewTransition`. Use for game state transitions (bet panel → result) without `AnimatePresence`. CSS-driven, compositor-only. Sub-path: `motion/react-animate-view` (14.x). Source: [changelog](https://github.com/motiondivision/motion/blob/main/CHANGELOG.md#1340)
>
> **v13.3.0**: Performance improvements — `springValue`/`useSpring` retargeting 80% faster, `animate` 20% faster startup, 10% less per-frame JS, frame scheduling 10% faster. Direct benefit for dice roll, coin flip, and all spring-based game animations on mobile. Source: [changelog](https://github.com/motiondivision/motion/blob/main/CHANGELOG.md#1330)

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

## 6. Number Reveal — Higher/Lower (FM throughout, no 3D)

HigherLower has NO 3D, so FM is safe everywhere. Uses `AnimatePresence mode="wait"` for phase choreography:

```tsx
import { AnimatePresence, m } from 'motion/react';
import { useRevealTimeline } from '@/games/shared/useRevealTimeline';

// RevealTimeline handles: suspense(2s) → reveal-player(1.5s) → reveal-opponent(1.5s) → comparison → feedback
const [phase, setPhase] = useState<'suspense' | 'reveal' | 'feedback'>('suspense');
useRevealTimeline(setPhase, onComplete);

// Phase-derived state:
const isMyRevealed = phaseIndex >= 1;
const isOpponentRevealed = phaseIndex >= 2;

<AnimatePresence mode="wait">
  {phase === 'suspense' && (
    <m.p key="suspense" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
      Waiting for VRF result...
    </m.p>
  )}
  {isMyRevealed && (
    <m.div key="player" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
      <span className="text-7xl font-black tabular-nums">{myValue}</span>
    </m.div>
  )}
  {isOpponentRevealed && (
    <m.div key="opponent" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
      <span className="text-7xl font-black tabular-nums">{opponentValue}</span>
    </m.div>
  )}
</AnimatePresence>
```

> Full component: `apps/web/src/games/higher-lower/HigherLowerAnimation.tsx`.
> Phase sequence: `@/games/shared/useRevealTimeline` — shared across all instant games.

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

**3D games (CoinFlip, Dice)**: The repo uses `usePrefersReducedMotion` + `useState` + CSS transitions. The suspense loop is a CSS `@keyframe` class toggle (zero JS). VRF result arrives via WebSocket → phase state changes → CSS transitions fire.

**HigherLower (no 3D)**: Uses `AnimatePresence mode="wait"` + `useRevealTimeline` for choreographed FM transitions.

```
Mount → Start suspense (CSS @keyframe) → WS delivers VRF result →
Set phase state → CSS transition lands on face → FM AnimatePresence shows text →
Feedback phase → onComplete()
```

> Full components: `apps/web/src/games/coin-flip/CoinFlipAnimation.tsx`, `apps/web/src/games/dice/DiceAnimation.tsx`, `apps/web/src/games/higher-lower/HigherLowerAnimation.tsx`.
> Phase sequence shared: `@/games/shared/useRevealTimeline`, `@/games/dice/useDicePhaseSequence`.
> Reduced motion: `@/shared/motion/reduced-motion` — instant resolve with opacity-only transition.
>
> **v13.4.5**: `layout` con hijo relativo salta cuando el padre interrumpe la animacion de layout. `AnimatePresence` ya no descarta un child anadido mientras otro exit esta en curso → protege fases bet→suspense→resultado. Source: [changelog](https://github.com/motiondivision/motion/blob/main/CHANGELOG.md#1345)
>
> **v13.4.4**: `AnimatePresence` — los children no se quedan pegados durante reentry → fases bet→suspense→resultado→feedback sin glitches. Source: [changelog](https://github.com/motiondivision/motion/blob/main/CHANGELOG.md#1344)
>
> **v13.4.3**: Animaciones `<motion>` ya no se reproducen al revelar contenido memoizado desde `Suspense` → CryptoDuels usa Suspense para VRF, este fix evita animaciones duplicadas en suspense→result. Source: [changelog](https://github.com/motiondivision/motion/blob/main/CHANGELOG.md#1343)
>
> **v13.4.2**: Nombres de easing no reconocidos ya no lanzan error → tolerancia a typos en config. Source: [changelog](https://github.com/motiondivision/motion/blob/main/CHANGELOG.md#1342)
>
> **v13.4.1**: Escrituras de variables CSS en SVGs aplican al atributo `style` → dados y monedas SVG renderizan correctamente. Source: [changelog](https://github.com/motiondivision/motion/blob/main/CHANGELOG.md#1341)
>
> **v13.4.0 (React 19.3)**: `AnimateView` now works natively with React 19.3's `ViewTransition` API. Use for game state transitions (bet panel → result reveal) as an alternative to `AnimatePresence` with `mode="wait"`. CSS-driven, compositor-only, no layout thrash. Source: [changelog](https://github.com/motiondivision/motion/blob/main/CHANGELOG.md#1340)

### Motion 14.x — Major Version, No Breaking Changes

> **v14.0.0**: Removal of internal `framer-motion` compatibility shims. No user-facing API changes — same imports, same behavior. Smaller bundle footprint. Migration: drop `@motionone/*` peer-deps if pinned to old versions. Full migration: [react-upgrade-guide § 14.0](https://motion.dev/docs/react-upgrade-guide#140). Source: [changelog](https://github.com/motiondivision/motion/blob/main/CHANGELOG.md#1400)
>
> **v14.2.0**: Hardware acceleration for independent transforms (`x`, `y`, `scaleX`, `scaleY`). No layout/paint thrash on game UI transforms. Source: [changelog #1420](https://github.com/motiondivision/motion/blob/main/CHANGELOG.md#1420)
>
> **v14.3.0**: `scaleZ` support for 3D perspective transforms; `stagger()` accepts `from: "edges" | "random"` for edge-direction stagger. Source: [changelog #1430](https://github.com/motiondivision/motion/blob/main/CHANGELOG.md#1430)
>
> **v14.3.1**: `cubicBezier` 2x faster and more accurate. Source: [changelog #1431](https://github.com/motiondivision/motion/blob/main/CHANGELOG.md#1431)
>
> **v14.7.0**: `transition.out` for exit-only transitions; mutable timeline sequences; `useScroll` returns `scrollXLength`/`scrollYLength` in addition to `scrollY`. Source: [changelog #1470](https://github.com/motiondivision/motion/blob/main/CHANGELOG.md#1470)
>
> **v14.7.1**: Transforms degrade to CPU when interrupted by a layout animation — prevents jank when game UI layout changes mid-animation. Source: [changelog #1471](https://github.com/motiondivision/motion/blob/main/CHANGELOG.md#1471)
>
> **v14.9.1** (CRITICAL for CryptoDuels): `AnimatePresence` — `exit` never starts if the child mounts already in exit; shared `layoutId` card no longer stuck after changing items. Also: WebKit accelerated-animation cleanup fix. Directly protects bet→suspense→result phase transitions. Source: [changelog #1491](https://github.com/motiondivision/motion/blob/main/CHANGELOG.md#1491)
>
> **v14.10.1**: Nested timeline sequence recognition fixed — nested `<AnimatePresence>` with `mode="wait"` correctly chains exit animations before entering children. Relevant when game result panels are nested inside AnimatePresence with wait mode. Source: [changelog #14101](https://github.com/motiondivision/motion/blob/main/CHANGELOG.md#14101)
>
> **v14.11.1**: Pinch snap points computed by scroll velocity. Game-irrelevant (no pinch gestures in CryptoDuels). Source: [changelog #14111](https://github.com/motiondivision/motion/blob/main/CHANGELOG.md#14111)
>
> **v14.6.0** (info): `processFrame`/`stepFrames` for tests; shared layout animations no longer apply scale/x/y twice. Source: [changelog #1460](https://github.com/motiondivision/motion/blob/main/CHANGELOG.md#1460)
>
> **v14.12.0**: `visualDuration`/`bounce` respect `velocity` — more natural springs on touch devices. Games with touch-only controls benefit. Source: [CHANGELOG #14120](https://github.com/motiondivision/motion/blob/main/CHANGELOG.md#14120)
>
> **v14.13.0** (performance-critical): `layout` preserves spring velocity in animated layers — better mobile performance in scroll/list contexts. `mass: "auto"` — spring mass relative to element size (auto-detects from bounding rect). Source: [CHANGELOG #14130](https://github.com/motiondivision/motion/blob/main/CHANGELOG.md#14130)
>
> **v14.14.0**: `LazyMotion` async hydration blink fix — prevents UI flicker on mobile SSR/hydration. Source: [CHANGELOG #14140](https://github.com/motiondivision/motion/blob/main/CHANGELOG.md#14140)
>
> **v14.5.0**: `scopeMotion`/`useScopeMotion` — scope animations and gestures with default transitions, root elements, media queries, and easy cleanup. Useful for modular game animation components that need isolated state. Source: [CHANGELOG #1450](https://github.com/motiondivision/motion/blob/main/CHANGELOG.md#1450)
>
> **New sub-paths** (14.x): `motion/react-animate-view` (dedicated AnimateView entry), `motion/react-mini` (mini React build). Source: [npm exports](https://registry.npmjs.org/motion/latest)

## 9. AnimatePresence

| Mode | Behavior | Use |
|------|----------|-----|
| `"wait"` | Exit before next enters | Game phase transitions |
| `"sync"` | Enter/exit simultaneously | Parallel overlapping reveals |
| `"popLayout"` | Exiting popped from flow | Toasts — NOT game phases (breaks 3D) |

**Key features**: `usePresence` for custom exits, `useIsPresent` to lock interactions during exit, `usePresenceData` to receive `custom` prop data in children, `propagate` on nested motion elements (12.42.0+) for gesture isolation between game UI layers, `propagate` on AnimatePresence to forward exit animations to nested children.







## 10. Performance

**Property cost tiers**: Compositor (free: transform, opacity) → Paint (medium: color, background) → Layout (expensive: width, height, padding).

**Rules**:
- Always animate `transform` + `opacity`. Use `scaleX`/`scaleY` not `width`/`height`.
- `useMotionValue` over `useState` for per-frame values.
- `LazyMotion` + `m` on mobile — ~80% bundle reduction.
- `will-change: transform` only on elements animating every frame.
- `MotionConfig reducedMotion="user"` — respects OS accessibility.
- `AnimateView` (13.4.0) — prefer over `AnimatePresence` for page-like transitions on React 19.3 (CSS-driven, compositor-only).

```tsx
<MotionConfig reducedMotion="user" skipAnimations={false}>
  <LazyMotion features={domAnimation}>
    <App />
  </LazyMotion>
</MotionConfig>
```

### data-reduce-motion attribute

For programmatic control. CSS kills UI animations; `data-reduce-motion="false"` forces even if OS disables.

> **Reduced motion**: The game keeps the **information** and drops the **motion**: resolve once with `usePrefersReducedMotion()` from `@/shared/motion/reduced-motion` (OS preference, overridable by `data-reduce-motion`), and when true reveal the result immediately with an opacity-only transition of at most `motionDurationS.enter` — no spin, no flip, no scale-in. CSS keeps `[data-game-animation]` outside the global kill rule so the reduced branch owns its timing. Normative rule: `docs/product/CONVENTIONS.md` § Movimiento.
>
> **LazyMotion hydration fix (v14.14.0)**: Fixed async blink on mobile SSR/hydration. Use `<LazyMotion features={domAnimation}>` as wrapper — no manual SSR handling needed. Source: [CHANGELOG #14140](https://github.com/motiondivision/motion/blob/main/CHANGELOG.md#14140)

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
| **3D element inside `motion.div`** | Plain `div` for perspective container. FM `m.div` only for non-3D siblings. Per CSS spec: `opacity < 1` on `motion.div` ancestor flattens `preserve-3d`. |
| **game animation inside AnimatePresence** | AnimatePresence `opacity: 0` flattens 3D. Use `<div data-game-animation>` outside. |
| **playing the 3D sequence under `prefers-reduced-motion`** | Reveal the result with opacity only, at most `motionDurationS.enter`; resolve with `usePrefersReducedMotion()`. |
| **`staggerChildren` / `staggerDirection`** | Use `delayChildren: stagger(0.1, { from: 'last' })` (deprecated since 12.22.0). |
| **`motion.div` as ancestor of CSS 3D** | CSS-first 3D: plain `div` with `perspective` + CSS transitions. FM only for pulse ring, glow, text. |

> **scopeMotion** (14.5.0+): When you need isolated animation state per game component (default transitions, media queries, root elements, easy cleanup), use `scopeMotion`/`useScopeMotion` instead of global `useAnimate`. Source: [CHANGELOG #1450](https://github.com/motiondivision/motion/blob/main/CHANGELOG.md#1450).

## Reference material

El contenido de profundidad de este documento vive en [`references/13-version-notes.md`](references/13-version-notes.md): 13. Version Notes, 14. GSAP Boundary Rules, 15. Reference Map.
