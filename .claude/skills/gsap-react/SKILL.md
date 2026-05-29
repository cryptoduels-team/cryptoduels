---
name: gsap-react
description: >-
  GSAP + React/Next.js integration — useGSAP hook, contextSafe event handlers, plugin registration,
  SSR safety, cleanup patterns, and CryptoDuels animation boundary rules.
  Triggers: useGSAP, @gsap/react, gsap context, contextSafe, gsap cleanup, gsap next.js,
  gsap app router, landing page animation setup.
trigger: "cuando integres GSAP con React o Next.js, o configures animaciones GSAP en componentes"
scope: frontend
auto_invoke:
  - "integrar GSAP con React"
  - "useGSAP hook"
  - "GSAP en Next.js App Router"
  - "configurar animaciones GSAP en componente"
allowed-tools: Read, Edit, Write, Glob, Grep, Bash
metadata:
  filePattern:
    - "**/*animation*"
    - "**/*gsap*"
    - "**/use*GSAP*"
    - "**/landing/**"
  bashPattern:
    - "gsap"
    - "@gsap/react"
  priority: 70
---

# GSAP + React / Next.js Integration

## 1. Setup & Installation

```bash
pnpm add gsap @gsap/react
```

- All plugins free since GSAP 3.12+ (Webflow acquisition, April 2025) — project uses **gsap 3.15.0** (released 2026-04-13) **+ @gsap/react 2.1.2** (released 2025-01-15, latest as of 2026-05-22)
- No Club GSAP subscription needed — SplitText, MorphSVG, ScrollSmoother all included
- Compatible with React 19.2, Next.js 16.2, Turbopack
- **React Compiler active in CryptoDuels** — see §3 for compat notes
- `@gsap/react` has no official React Compiler guidance — §3 rules are CryptoDuels project conventions

## 2. CryptoDuels Animation Boundary (CRITICAL)

| Layer | Library | Where |
|-------|---------|-------|
| Landing page scrolltelling | **GSAP** | `apps/web/src/app/(marketing)/` |
| In-game UI (lobby, duels, wallet) | **Framer Motion** | `apps/web/src/domains/` |

Rules:
- NEVER mix GSAP and Framer Motion in the same component tree
- GSAP components live only inside the marketing route group
- See `gsap-core` skill for full boundary details and tween/timeline patterns

## 3. The `useGSAP` Hook (core pattern)

`useGSAP` is a drop-in replacement for `useEffect`/`useLayoutEffect` that wraps
animations in `gsap.context()` and calls `context.revert()` automatically on unmount.
It also handles React 18 StrictMode double-invocation correctly.

```tsx
'use client';
import { useRef } from 'react';
import gsap from 'gsap';
import { useGSAP } from '@gsap/react';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

// Register plugins ONCE at module scope — NEVER inside hooks or component body
gsap.registerPlugin(useGSAP, ScrollTrigger);

export function HeroSection() {
  const containerRef = useRef<HTMLDivElement>(null);

  useGSAP(() => {
    gsap.from('.hero-title', {
      y: 100,
      opacity: 0,
      duration: 1,
      ease: 'power3.out',
    });
  }, { scope: containerRef }); // scope limits selectors to this container

  return <div ref={containerRef}>...</div>;
}
```

### Config object options

```tsx
useGSAP(() => {
  // gsap code
}, {
  scope: containerRef,        // limits selector text to container descendants
  dependencies: [isVisible],  // re-run when deps change (like useEffect)
  revertOnUpdate: true,       // revert previous animation before re-running
});
```

- `scope`: prevents `.class` selectors from leaking outside the component
- `revertOnUpdate: true`: use when animation responds to state changes
- Cleanup is automatic — no manual `ctx.revert()` needed

### React Compiler compatibility (CryptoDuels)

CryptoDuels has **React Compiler active** (`babel-plugin-react-compiler`, stable v1.0). Key rules:

- `useGSAP` itself is compatible — it behaves like `useEffect` from the Compiler's perspective
- **DO NOT** add `contextSafe`-wrapped functions to React dependency arrays — the Compiler may re-memoize them and break context tracking
- **DO NOT** use `useCallback`/`useMemo` to wrap GSAP refs or timelines — Compiler handles that; manual memoization conflicts
- Store timeline refs in `useRef`, not state — Compiler sees `useRef` as stable identity
- `contextSafe` functions returned from `useGSAP` are stable across renders; safe to pass as event handler props without wrapping

```tsx
// ✅ Safe with React Compiler
const { contextSafe } = useGSAP({ scope: containerRef });
const handleClick = contextSafe(() => { /* tween */ }); // stable ref, no useCallback needed

// ❌ Dangerous with React Compiler
const handleClick = useCallback(contextSafe(() => { /* tween */ }), []); // double-wrap breaks context
```

### Escape hatch: `"use no memo"` directive

If the Compiler incorrectly memoizes a component and breaks animation initialization or cleanup (e.g. `useGSAP` effect doesn't re-run, or cleanup fires at wrong time), opt the component out using the official escape hatch:

```tsx
'use client';
import { useRef } from 'react';
import gsap from 'gsap';
import { useGSAP } from '@gsap/react';

export function ProblematicAnimation() {
  'use no memo'; // ← opts this function out of React Compiler; place FIRST in body

  const containerRef = useRef<HTMLDivElement>(null);

  useGSAP(() => {
    gsap.from('.hero', { y: 60, autoAlpha: 0, duration: 1 });
  }, { scope: containerRef });

  return <div ref={containerRef}>...</div>;
}
```

Rules for `"use no memo"`:
- Must be the **first statement** inside the function body (before any code, after comments)
- Apply per-component, not per-file — other components in the same file still get compiled
- Treat as **technical debt** — add a TODO and remove once the root conflict is resolved
- `"use no memo"` does NOT apply recursively to nested functions; add it to each affected component individually
- If the ESLint rule `react-compiler/react-compiler` fires, the Compiler skips that component automatically — but it won't fix it, only silence it; manual `"use no memo"` makes the opt-out explicit

> Note: GSAP has no official guidance on React Compiler compatibility. The rules above are CryptoDuels project conventions validated against React Compiler v1.0 + React 19.

## 4. `contextSafe()` for Event Handlers (CRITICAL)

Tweens created inside `useGSAP` are tracked by the context. Tweens created
**after** `useGSAP` executes (click handlers, timeouts, intervals) are NOT tracked
→ memory leak on unmount. Fix: wrap with `contextSafe`.

### Pattern A — destructure from hook (JSX event handlers)

```tsx
'use client';
import { useRef } from 'react';
import gsap from 'gsap';
import { useGSAP } from '@gsap/react';

gsap.registerPlugin(useGSAP);

export function AnimatedButton() {
  const containerRef = useRef<HTMLDivElement>(null);

  const { contextSafe } = useGSAP({ scope: containerRef });

  // contextSafe wraps the handler so tweens inside are tracked + cleaned up
  const handleClick = contextSafe(() => {
    gsap.to('.button-inner', {
      scale: 0.95,
      duration: 0.1,
      yoyo: true,
      repeat: 1,
    });
  });

  return (
    <div ref={containerRef}>
      <button className="button-inner" onClick={handleClick}>Click</button>
    </div>
  );
}
```

### Pattern B — second argument inside the hook (addEventListener)

```tsx
useGSAP((context, contextSafe) => {
  gsap.from('.panel', { opacity: 0, y: 40, duration: 0.8 });

  const onEnter = contextSafe(() => {
    gsap.to('.panel', { scale: 1.02, duration: 0.2 });
  });

  containerRef.current?.addEventListener('mouseenter', onEnter);

  return () => {
    containerRef.current?.removeEventListener('mouseenter', onEnter);
  };
}, { scope: containerRef });
```

Rule: **any tween triggered by user interaction or async callback MUST use `contextSafe`**.

### Pattern C — Timeline in useRef with contextSafe (interactive animations)

Store the timeline in a ref so event handlers can control it. This is the recommended pattern for play/pause/reverse controls:

```tsx
'use client';
import { useRef } from 'react';
import gsap from 'gsap';
import { useGSAP } from '@gsap/react';

gsap.registerPlugin(useGSAP);

export function DuelResultPanel() {
  const containerRef = useRef<HTMLDivElement>(null);
  const tlRef = useRef<gsap.core.Timeline | null>(null);

  const { contextSafe } = useGSAP(() => {
    tlRef.current = gsap.timeline({ paused: true })
      .from('.result-card', { y: 60, autoAlpha: 0, duration: 0.5, ease: 'power3.out' })
      .from('.result-amount', { scale: 0.8, autoAlpha: 0, duration: 0.3 }, '-=0.2');
  }, { scope: containerRef });

  const handleShow   = contextSafe(() => tlRef.current?.play());
  const handleHide   = contextSafe(() => tlRef.current?.reverse());

  return (
    <div ref={containerRef}>
      <div className="result-card">...</div>
      <span className="result-amount">...</span>
      <button onClick={handleShow}>Show</button>
      <button onClick={handleHide}>Hide</button>
    </div>
  );
}
```

### Pattern D — contextSafe for onComplete / async callbacks

`onComplete`, `onUpdate`, `setTimeout` callbacks execute AFTER `useGSAP` runs — wrap them:

```tsx
const { contextSafe } = useGSAP({ scope: containerRef });

// ❌ setState after unmount warning
gsap.to('.el', { opacity: 0, onComplete: () => setVisible(false) });

// ✅ contextSafe wraps → no-ops if component is unmounted
const safeComplete = contextSafe(() => setVisible(false));
gsap.to('.el', { opacity: 0, onComplete: safeComplete });
```

## 5. Plugin Registration Pattern

```tsx
// src/lib/gsap.ts  — import this file in your root layout or animation entry point
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { SplitText } from 'gsap/SplitText';
import { useGSAP } from '@gsap/react';

gsap.registerPlugin(useGSAP, ScrollTrigger, SplitText);

export { gsap, ScrollTrigger, SplitText };
```

- Register at **module scope** — runs once when the file is imported
- Import from this central file in every animation component
- NEVER `registerPlugin` inside `useGSAP`, `useEffect`, or a component function
- Re-registering every render has no correctness impact but wastes cycles

## 6. Next.js App Router Requirements

- `'use client'` directive **mandatory** on every file that imports GSAP or `useGSAP`
- GSAP accesses the DOM → cannot run in React Server Components
- Push GSAP components as far down the tree as possible (leaf components)
- Use dynamic import with `ssr: false` for heavy GSAP entry points:

```tsx
// In a Server Component or layout:
import dynamic from 'next/dynamic';

const LandingAnimations = dynamic(
  () => import('@/domains/landing/LandingAnimations'),
  { ssr: false }
);
```

- `useGSAP` implements `useIsomorphicLayoutEffect` internally — safe to import in
  SSR environments as long as the component carries `'use client'`
- When using `dynamic({ ssr: false })`, the React Compiler still processes the component — GSAP rules apply normally inside it

## 7. State-Driven Animations

```tsx
const [phase, setPhase] = useState<'idle' | 'active'>('idle');

useGSAP(() => {
  if (phase === 'active') {
    gsap.to('.panel', { height: 'auto', opacity: 1, duration: 0.4, ease: 'power2.out' });
  } else {
    gsap.to('.panel', { height: 0, opacity: 0, duration: 0.3 });
  }
}, { dependencies: [phase], revertOnUpdate: true, scope: containerRef });
```

## 8. `gsap.context()` Fallback (without `@gsap/react`)

Only use if `@gsap/react` is not available:

```tsx
useEffect(() => {
  const ctx = gsap.context(() => {
    gsap.from('.hero', { opacity: 0, y: 60, duration: 1 });
  }, containerRef);

  return () => ctx.revert();
}, []);
```

Prefer `useGSAP` — it handles StrictMode, deps, and revertOnUpdate that
`gsap.context` + `useEffect` require you to wire manually.

## 9. GSAP 3.15 — What Changed (April 2026)

### `easeReverse` (new) — replaces `yoyoEase`

New tween property that defines the ease used when the playhead moves **backwards** (via `reverse()`, `yoyo`, or mid-animation direction change). The key difference from `yoyoEase`: it recalculates from wherever the playhead changed direction, so interruptible/toggleable animations feel correct.

```tsx
// ✅ Use easeReverse for reversible UI (drawers, modals, overlays)
gsap.to('.drawer', {
  x: 0,
  duration: 0.5,
  ease: 'power3.out',
  easeReverse: 'power2.in', // custom ease on reverse
});

// Or pass true to reuse the same ease adapted for reverse direction:
gsap.to('.drawer', { x: 0, ease: 'power3.out', easeReverse: true });

// ❌ yoyoEase deprecated — replace with easeReverse
gsap.to('.el', { rotation: 360, yoyo: true, yoyoEase: 'power2.in' }); // works but deprecated
```

`yoyoEase` is fully backward-compatible in 3.15 (no runtime error), but prefer `easeReverse` in new code.

`easeReverse` can be set in timeline `defaults` to cascade to all child tweens:

```tsx
tlRef.current = gsap.timeline({
  defaults: { ease: 'power3.out', easeReverse: true },
});
```

### ScrollTrigger/context cleanup bug fix (3.15)

**Bug fixed:** GSAP objects (tweens, ScrollTriggers, Draggables) created inside a ScrollTrigger `snap` callback (`onStart`/`onComplete`) were **not** associated with the enclosing `gsap.context()` / `useGSAP()` context — they would not be cleaned up on unmount.

**Impact for CryptoDuels:** If a landing-page ScrollTrigger uses `snap` with `onStart/onComplete` that create new tweens, those tweens now clean up correctly with `useGSAP`. No code change needed — upgrading to 3.15.0 fixes it.

```tsx
// This pattern now cleans up correctly in 3.15 (previously leaked on unmount)
useGSAP(() => {
  ScrollTrigger.create({
    trigger: '.section',
    snap: {
      snapTo: 1,
      onStart: () => gsap.to('.indicator', { scale: 1.2, duration: 0.2 }), // ✅ tracked in 3.15
    },
  });
}, { scope: containerRef });
```

## 10. Anti-Patterns

| Anti-pattern | Why it fails | Fix |
|---|---|---|
| `gsap.from()` for SSR content | Sets `opacity:0` on hydration — if animation races with React, elements stay invisible | **ALWAYS `gsap.fromTo()` OR use `autoAlpha`** — `autoAlpha` manages both `opacity` and `visibility` together, preventing the invisible-element race. `gsap.from('.hero', { autoAlpha: 0 })` is safer than `opacity: 0` alone. Confirmed bug in CryptoDuels landing. |
| `ssr: false` dynamic import on wrapper components | Children don't render on server NOR client until import resolves — blank sections | Re-export normally, let GSAP init client-side as progressive enhancement |
| `gsap.to()` in `useEffect` without context | Memory leak on unmount | Use `useGSAP` or `gsap.context()` |
| `registerPlugin` inside a hook | Re-registers every render | Move to module scope |
| Event handler tween without `contextSafe` | Tween not tracked, leaks | Wrap with `contextSafe` |
| GSAP in `apps/web/src/domains/` | Violates animation boundary | Use Framer Motion there |
| Mix GSAP + Framer Motion in one tree | Conflicting transform state | Separate into distinct trees |
| `gsap.globalTimeline` in React | Cannot be scoped | Use `useGSAP` scope |
| Missing `'use client'` on GSAP component | SSR crash | Add directive |
| Using `yoyoEase` in new code | Deprecated in 3.15 | Replace with `easeReverse` |
| **opacity on ancestor of 3D GSAP element** | Same CSS spec rule that affects Framer Motion: any ancestor with `opacity < 1` forces `transform-style: flat` — kills `preserve-3d` and `backfaceVisibility`. GSAP animating a parent's `opacity` from 0 on enter will flatten any 3D CSS inside. Keep 3D animation containers outside opacity-transitioning parents. Cross-ref: `framer-motion-game-animations` skill §11 for the full 3D context pattern. |

## 11. Cross-References

- `gsap-core` — tweens, timelines, easing, CSS custom properties, animation boundary
- `gsap-scrolltrigger` — scroll animations, pin, scrub, batch for landing page
- `gsap-performance` — will-change, mobile optimization, animation budgets
