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
| `MotionConfig` | Global animation defaults | Wrap app for `reducedMotion`, `transition` defaults |
| `usePresence` | Custom exit sequencing | Call `safeToRemove()` when exit done |

Package: **`motion`** (current name). Import from `motion/react`. `framer-motion` still works as alias.

```ts
// Correct import
import { motion, AnimatePresence, useAnimate } from 'motion/react';
// LazyMotion variant (mobile-optimized)
import { LazyMotion, domAnimation, m } from 'motion/react';
```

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
const container = {
  hidden: { opacity: 0 },
  show: {
    opacity: 1,
    transition: { staggerChildren: 0.08, delayChildren: 0.2 }
  }
};
const item = {
  hidden: { y: 20, opacity: 0 },
  show: { y: 0, opacity: 1 }
};
// Parent animate="show" propagates to all motion children using item variants
```

### Imperative timeline with `useAnimate`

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

// Start suspense loop on mount
useEffect(() => {
  suspenseRef.current = animate(
    scope.current,
    { rotateY: [0, 360] },
    { duration: 0.4, repeat: Infinity, ease: 'linear' }
  );
}, []);

// Called when WS delivers VRF result
const handleResult = useCallback(async (result: DuelResult) => {
  // Stop suspense loop
  suspenseRef.current?.stop();
  setPhase('result');

  // Animate to final result state
  await animate(scope.current, { rotateY: result.isHeads ? 0 : 180 }, {
    type: 'spring', stiffness: 120, damping: 14
  });

  setPhase('feedback');
  // Winner/loser feedback runs via variant change
}, [animate, scope]);
```

> Full hook: `references/game-sequences.md` § useGameAnimation.

---

## 8. AnimatePresence — Phase Transitions

```tsx
// mode="wait": exit completes before next child enters
<AnimatePresence mode="wait">
  <motion.div
    key={gamePhase}           // key change triggers exit → enter
    initial={{ opacity: 0, y: 20 }}
    animate={{ opacity: 1, y: 0 }}
    exit={{ opacity: 0, y: -20 }}
    transition={{ duration: 0.25 }}
  >
    {gamePhase === 'suspense' && <SuspenseView />}
    {gamePhase === 'result' && <ResultView />}
    {gamePhase === 'feedback' && <FeedbackView />}
  </motion.div>
</AnimatePresence>
```

**Custom exit with `usePresence`** — when exit animation needs async control:

```tsx
const [isPresent, safeToRemove] = usePresence();

useEffect(() => {
  if (!isPresent) {
    // Run exit sequence, then signal done
    playExitSequence().then(safeToRemove);
  }
}, [isPresent]);
```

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

### data-reduce-motion attribute (adoptado de HeroUI v3)

Además de `prefers-reduced-motion` CSS, soportar un atributo HTML para control programático (toggle de accesibilidad en UI, tests automatizados, demos):

```css
/* Respetar OS preference */
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after {
    animation-duration: 0.01ms !important;
    transition-duration: 0.01ms !important;
  }
}
/* Override via data attribute */
[data-reduce-motion="true"] *, [data-reduce-motion="true"] *::before,
[data-reduce-motion="true"] *::after {
  animation-duration: 0.01ms !important;
  transition-duration: 0.01ms !important;
}
```

Integración con Framer Motion en `MotionConfig`:

```tsx
// En el root layout — leer antes de hidratar para evitar flash
const reduceMotion = document.documentElement.dataset.reduceMotion === 'true';
<MotionConfig reducedMotion={reduceMotion ? 'always' : 'user'}>
```

`data-reduce-motion="false"` fuerza animaciones incluso si el OS las desactiva (útil en demos). Complementa `reducedMotion="user"` — no lo reemplaza.

### CRITICAL: Game animations IGNORE prefers-reduced-motion

Las animaciones de juego (coin flip, dice roll, higher/lower) son **gameplay esencial**, no decorativas. El usuario NECESITA ver la moneda girar para entender el resultado del duelo.

- **NO** usar `prefers-reduced-motion` para decidir si saltar animaciones de juego
- **SÍ** respetar `data-reduce-motion="true"` en `<html>` como opt-out explícito del usuario
- **SÍ** respetar `prefers-reduced-motion` para animaciones de UI (landing scroll, page transitions, hover effects)

```ts
// Game animations: check data attribute, NOT OS media query
const forceSkip = document.documentElement.dataset.reduceMotion === 'true';

// UI animations: check OS preference (normal pattern)
const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
```

**Bug real encontrado**: Windows "Efectos de animación" desactivado → Chrome reporta `prefers-reduced-motion: reduce` → coin flip se saltaba completamente → usuario veía solo el resultado sin animación. Playwright no reproducía el bug porque usa configuración por defecto del browser.

**CSS specificity override for game animation containers** — the global kill rule `* { animation-duration: 0.01ms !important }` fires inside `@media (prefers-reduced-motion: reduce)`. To exempt game animation containers, add `data-game-animation` attribute to the container div and override in CSS:

```css
@media (prefers-reduced-motion: reduce) {
  /* Global kill for UI animations */
  *, *::before, *::after {
    animation-duration: 0.01ms !important;
    transition-duration: 0.01ms !important;
  }
  /* Gameplay containers are EXEMPT — higher specificity wins */
  [data-game-animation] * {
    animation-duration: revert !important;
    transition-duration: revert !important;
  }
}
```

```tsx
// In the game animation wrapper div — NOT inside AnimatePresence
<div data-game-animation>
  <CoinFlipAnimation ... />
</div>
```

---

## 10. Winner/Loser Feedback

```tsx
// Winner: scale up + green glow + stagger prize elements
const winnerVariants = {
  hidden: { scale: 0.9, opacity: 0 },
  show: {
    scale: 1, opacity: 1,
    boxShadow: '0 0 32px rgba(34,197,94,0.6)',
    transition: { staggerChildren: 0.06 }
  }
};

// Loser: shake + red flash
const loserVariants = {
  idle: { x: 0, opacity: 1 },
  shake: {
    x: [0, -8, 8, -6, 6, -4, 4, 0],
    backgroundColor: ['#1a1a2e', '#450a0a', '#1a1a2e'],
    transition: { duration: 0.5, ease: 'easeInOut' }
  }
};

// Usage
<motion.div
  variants={phase === 'win' ? winnerVariants : loserVariants}
  initial="hidden"
  animate={phase === 'win' ? 'show' : 'shake'}
/>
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
| **opacity on ancestor of 3D element** | CSS spec: `opacity < 1` on any ancestor forces `transform-style: flat`, killing `preserve-3d` and `backfaceVisibility`. `motion.div` entering via AnimatePresence starts at `opacity: 0` → flattens all 3D children. Render game animation OUTSIDE AnimatePresence. |
| **double perspective container** | If `CoinFlipAnimation` wraps in `perspective: 800` AND the inner `CoinVisual` also sets `perspective`, Chrome flattens the 3D context. Single perspective container in the parent; the visual component is just the coin body with no perspective of its own. |
| **game animation inside AnimatePresence** | AnimatePresence sets `opacity: 0` on enter — this flattens any 3D CSS inside. Keep the `<div data-game-animation>` wrapper OUTSIDE AnimatePresence; only text/feedback siblings go inside. |
| **checking OS media query for game skip** | `window.matchMedia('(prefers-reduced-motion: reduce)')` skips game animations for users with Windows animation effects OFF. Check `document.documentElement.dataset.reduceMotion === 'true'` instead. Playwright uses browser defaults so this bug doesn't appear in automated tests. |

---

## 12. Package Note

The library was renamed from `framer-motion` to **`motion`** in v11+.

```ts
// Current (preferred)
import { motion, AnimatePresence } from 'motion/react';

// Legacy (still works, same package under the hood)
import { motion, AnimatePresence } from 'framer-motion';
```

Check `package.json` — use whichever is installed. Both resolve identically at runtime.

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

### Page Visibility / Background Tab Handling

Listen to `visibilitychange`: call `controls.stop()` when `document.hidden`, `controls.start(currentPhase)` on resume. Without this, `requestAnimationFrame` halts but `setTimeout` still fires — the suspense timer finishes while the visual hasn't progressed (desync).

> Full code: `references/animation-advanced.md` § Page Visibility

### Color-Blind Safe Feedback

Winner/loser feedback MUST include icon + text label, not color alone (~8% of males are color-blind). Required pattern: `<CheckCircle>` + "Won" / `<XCircle>` + "Lost" alongside the green/red glow.

> Full code with Phosphor icons: `references/animation-advanced.md` § Color-Blind Safe Feedback

### Animation Frame Budget

Target 16ms/frame (60fps). Per-frame budget: CSS 3D ~4ms, Framer Motion ~2ms, React reconciliation ~2ms, headroom ~8ms. Degradation ladder when exceeded: reduce glow → replace `box-shadow` with `opacity` → fall back to 2D → skip animation. Detect via `PerformanceObserver` longtask entries.

> Detection snippet + full ladder: `references/animation-advanced.md` § Animation Frame Budget
