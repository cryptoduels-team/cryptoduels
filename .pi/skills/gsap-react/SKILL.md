---
name: gsap-react
description: >-
  GSAP + React/Next.js integration — useGSAP hook, contextSafe event handlers, plugin registration,
  SSR safety, cleanup patterns, headless mode, and CryptoDuels animation boundary rules.
  Triggers: useGSAP, @gsap/react, gsap context, contextSafe, gsap cleanup, gsap next.js,
  gsap app router, landing page animation setup, headless GSAP.
trigger: "cuando integres GSAP con React o Next.js, o configures animaciones GSAP en componentes"
scope: frontend
auto_invoke:
  - "integrar GSAP con React"
  - "useGSAP hook"
  - "GSAP en Next.js App Router"
  - "configurar animaciones GSAP en componente"
  - "GSAP headless mode"
allowed-tools: Read, Edit, Write, Glob, Grep, Bash
metadata:
  version: "gsap 3.15.1 / @gsap/react 2.1.2"
  lastUpdated: "2026-10-12"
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

> Actualizado 2026-11-05: `@gsap/react` **2.1.2** es el estable (peer `react >=17`) [verified] https://registry.npmjs.org/@gsap/react. Existe `4.0.0-beta.3` (2026-11-05): reescritura con componentes `<Timeline>`/`<Spring>`/`<Gesture>`/`<Drag>`, requiere `react >=18` y `gsap >=4.0.0-beta.3` — **no usar en produccion** [verified] mismo enlace.

# GSAP + React / Next.js Integration

## 1. Setup & Installation

```bash
pnpm add gsap @gsap/react
```

- All plugins free since GSAP 3.12+ (Webflow acquisition) — project uses **gsap 3.15.0 + @gsap/react 2.1.2**
- No Club subscription needed — SplitText, MorphSVG, ScrollSmoother all included
- `@gsap/react` peer deps: `gsap ^3.12.5`, `react >= 17` — zero direct dependencies
- **React Compiler active in CryptoDuels** — see §3 for compat notes

## 2. CryptoDuels Animation Boundary (CRITICAL)

| Layer | Library | Where |
|-------|---------|-------|
| Landing page scrolltelling | **GSAP** | `apps/web/src/app/(marketing)/` |
| In-game UI (lobby, duels, wallet) | **Framer Motion** | `apps/web/src/domains/` |

Rules:
- NEVER mix GSAP and Framer Motion in the same component tree
- GSAP components live only inside the marketing route group
- See `gsap-core` skill for full boundary details

## 3. The `useGSAP` Hook

`useGSAP` is a drop-in replacement for `useEffect`/`useLayoutEffect` that wraps animations in `gsap.context()` and auto-reverts on unmount. Implements `useIsomorphicLayoutEffect`.

### Hook signatures

```
useGSAP(func)                              // runs once after mount (empty deps)
useGSAP(func, deps)                        // useEffect-style dependency array
useGSAP(func, config)                      // config object (most flexible)
useGSAP(config)                            // headless mode — no func, returns context
```

**Return type:** `{ context: gsap.Context; contextSafe: Function }`

### Basic example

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
    gsap.from('.hero-title', { y: 100, autoAlpha: 0, duration: 1, ease: 'power3.out' });
  }, { scope: containerRef });

  return <div ref={containerRef}>...</div>;
}
```

### Config object options

```tsx
useGSAP(() => {
  // gsap code
}, {
  scope: containerRef,        // limits selector text to container descendants
  dependencies: [isVisible],  // re-run when deps change
  revertOnUpdate: true,       // revert + re-run when deps change
});
```

| Option | Default | Description |
|--------|---------|-------------|
| `scope` | component root | Limits selector text to descendants of this ref/element/string |
| `dependencies` | `[]` | Re-run when values change. `null` forces re-run every render (avoid) |
| `revertOnUpdate` | `false` | Revert + re-run on every dep change, not just unmount — **strongly recommended for React 19 Compiler** to prevent stale animations when deps change (fuente: https://gsap.com/resources/React) |

### React 19 Compiler pattern — always use `revertOnUpdate: true` with deps

When using `dependencies` with `useGSAP`, **always set `revertOnUpdate: true`** in React 19. The Compiler's aggressive memoization can skip re-runs that `useGSAP` needs to update tweens, leaving animations stale. With `revertOnUpdate: true`, `useGSAP` reverts and re-executes the animation callback on every dep change, ensuring the animation stays in sync with React state (fuente: https://gsap.com/resources/React).

```tsx
// ✅ Safe — animations update when phase changes
useGSAP(() => {
  if (phase === 'active') {
    gsap.to('.panel', { height: 'auto', opacity: 1, duration: 0.4 });
  } else {
    gsap.to('.panel', { height: 0, opacity: 0, duration: 0.3 });
  }
}, { dependencies: [phase], revertOnUpdate: true, scope: containerRef });
```

### Cleanup function return

`useGSAP` accepts a cleanup return like `useEffect`:

```tsx
useGSAP(() => {
  gsap.from('.panel', { opacity: 0, y: 40, duration: 0.8 });
  return () => { console.log('cleanup'); }; // runs on unmount AND on revertOnUpdate dep change
}, { dependencies: [phase], revertOnUpdate: true, scope: containerRef });
```

### `useGSAP.headless` mode

Creates a context without executing any animation code — useful when you only need `contextSafe` for event-driven tweens:

```tsx
const { context, contextSafe } = useGSAP.headless();
const safeCallback = contextSafe(() => { gsap.to('.el', { opacity: 0 }); });
```

> ⚠️ **Manual revert required:** context created via `headless()` does NOT auto-revert. Call `context.revert()` on unmount (fuente: https://gsap.com/resources/React).

### React Compiler compatibility (CryptoDuels)

CryptoDuels has **React Compiler active** (`babel-plugin-react-compiler`). Key rules:

- `useGSAP` is compatible — behaves like `useEffect` from the Compiler's perspective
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

## 4. `contextSafe()` for Event Handlers (CRITICAL)

Tweens created **after** `useGSAP` executes (click handlers, timeouts, intervals) are NOT tracked → memory leak on unmount. Fix: wrap with `contextSafe`.

### Pattern A — destructure from hook (JSX event handlers)

```tsx
const { contextSafe } = useGSAP({ scope: containerRef });
const handleClick = contextSafe(() => {
  gsap.to('.button-inner', { scale: 0.95, duration: 0.1, ease: 'power2.inOut', easeReverse: 'power2.inOut' });
});
```

> **GSAP 3.15+:** `yoyoEase` property deprecated (still works, removed in 4.0) → use `easeReverse` for cleaner back-and-forth tweens. `easeReverse` plays the same ease in reverse on the return direction — no repeat needed (fuente: https://gsap.com/blog/3-15, https://github.com/greensock/GSAP/releases/tag/3.15.0).

```tsx
// ❌ Deprecated (still works, will be removed in 4.0)
gsap.to('.btn', { scale: 0.95, duration: 0.1, yoyo: true, repeat: 1 });

// ✅ GSAP 3.15+ — explicit forward/reverse easing
gsap.to('.btn', { scale: 0.95, duration: 0.1, ease: 'power2.inOut', easeReverse: 'power2.inOut' });
```

### Pattern B — second argument inside the hook (addEventListener)

```tsx
useGSAP((context, contextSafe) => {
  const onEnter = contextSafe(() => { gsap.to('.panel', { scale: 1.02, duration: 0.2 }); });
  containerRef.current?.addEventListener('mouseenter', onEnter);
  return () => { containerRef.current?.removeEventListener('mouseenter', onEnter); };
}, { scope: containerRef });
```

### Pattern C — Timeline in useRef with contextSafe

Store timeline in a ref so event handlers can control play/pause/reverse:

```tsx
const tlRef = useRef<gsap.core.Timeline | null>(null);

const { contextSafe } = useGSAP(() => {
  tlRef.current = gsap.timeline({ paused: true })
    .from('.result-card', { y: 60, autoAlpha: 0, duration: 0.5, ease: 'power3.out' });
}, { scope: containerRef });

const handleShow = contextSafe(() => tlRef.current?.play());
```

### Pattern D — onComplete / async callbacks

```tsx
const { contextSafe } = useGSAP({ scope: containerRef });
const safeComplete = contextSafe(() => setVisible(false));
gsap.to('.el', { opacity: 0, onComplete: safeComplete });
// contextSafe wraps → no-ops if component is unmounted
```

Rule: **any tween triggered by user interaction or async callback MUST use `contextSafe`**.

### Pattern E — `ScrollTrigger.observe()` for lightweight scroll (3.14+)

When a full `ScrollTrigger` is overkill (e.g., a simple parallax or fade on landing page), use `ScrollTrigger.observe()` — a lighter scroll event observer that avoids ScrollTrigger's setup overhead:

```tsx
useGSAP(() => {
  ScrollTrigger.observe({
    target: containerRef.current,
    onUp: (self) => { gsap.to('.hero', { y: self.progress * -50 }); },
    onDown: (self) => { gsap.to('.hero', { y: self.progress * -50 }); },
    tolerance: 10,
  });
}, { scope: containerRef });
```

> Use `ScrollTrigger.observe()` for lightweight scroll tracking on landing page sections where full pin/scrub/batch is unnecessary. For full scroll animations, use `gsap-scrolltrigger` skill instead. (fuente: https://github.com/greensock/GSAP/releases/tag/3.14.0)

## 5. Plugin Registration Pattern

```tsx
// src/lib/gsap.ts — import this file in your root layout or animation entry point
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { SplitText } from 'gsap/SplitText';
import { useGSAP } from '@gsap/react';

gsap.registerPlugin(useGSAP, ScrollTrigger, SplitText);

export { gsap, ScrollTrigger, SplitText };
```

- Register at **module scope** — runs once when the file is imported
- NEVER `registerPlugin` inside `useGSAP`, `useEffect`, or a component function
- Since GSAP 3.12+, all plugins are free

## 6. Next.js App Router Requirements

- `'use client'` directive **mandatory** on every file that imports GSAP or `useGSAP`
- GSAP accesses the DOM → cannot run in React Server Components
- Push GSAP components as far down the tree as possible (leaf components)
- Use dynamic import with `ssr: false` for heavy GSAP entry points:

```tsx
const LandingAnimations = dynamic(() => import('@/domains/landing/LandingAnimations'), { ssr: false });
```

- `useGSAP` implements `useIsomorphicLayoutEffect` internally — safe to import in SSR environments as long as the component carries `'use client'`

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

### Dependency patterns

```tsx
useGSAP(() => { gsap.from('.hero', { opacity: 0 }); }); // empty deps — runs once on mount
useGSAP(() => { gsap.to('.el', { x: endX }); }, [endX]); // dependency array
useGSAP(() => { gsap.to('.el', { x: endX }); }, { dependencies: [endX], scope: containerRef }); // most flexible
useGSAP(() => { gsap.to('.el', { rotation: 360 }); }, null); // null deps — runs every render (AVOID)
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

Prefer `useGSAP` — it handles StrictMode, deps, and revertOnUpdate manually.

## 9. Anti-Patterns

| Anti-pattern | Why it fails | Fix |
|---|---|---|
| `gsap.from()` for SSR content | Sets `opacity:0` on hydration — elements stay invisible | **ALWAYS `gsap.fromTo()` OR use `autoAlpha`** |
| `ssr: false` dynamic import on wrapper components | Children don't render on server NOR client | Re-export normally, let GSAP init client-side |
| `gsap.to()` in `useEffect` without context | Memory leak on unmount | Use `useGSAP` or `gsap.context()` |
| `registerPlugin` inside a hook | Re-registers every render | Move to module scope |
| Event handler tween without `contextSafe` | Tween not tracked, leaks | Wrap with `contextSafe` |
| GSAP in `apps/web/src/domains/` | Violates animation boundary | Use Framer Motion |
| Mix GSAP + Framer Motion in one tree | Conflicting transform state | Separate into distinct trees |
| `gsap.globalTimeline` in React | Cannot be scoped | Use `useGSAP` scope |
| Missing `'use client'` on GSAP component | SSR crash | Add directive |
| **opacity on ancestor of 3D GSAP element** | Kills `preserve-3d` — flattens 3D CSS | Keep 3D containers outside opacity-transitioning parents. Cross-ref: `framer-motion-game-animations` skill §11 |

## 10. SplitText Migration (v3.13+) — CRITICAL

SplitText v3.13 removed two breaking options. If splitting text on the landing page (e.g., hero reveal):

- **`position: "absolute"` removed** — SplitText no longer wraps characters with absolute positioning. Elements now flow naturally in document layout. If you relied on the old behavior, wrap the container in a positioned parent.
- **`lineThreshold` removed** — line-breaking behavior changed; SplitText auto-splits by whitespace and flow by default.
- **`reorder: false` default** — characters no longer reorder to match document flow visually.
- **Auto-split responsive (3.13+)** — SplitText supports `autoSplit: true` for re-splitting on resize. To stop, call `splitText.kill()` (added in v3.14.0). Always call `splitRef.current?.kill()` in the cleanup return to prevent memory leaks on unmount (fuente: https://github.com/greensock/GSAP/releases/tag/3.14.0).

Migration example:

```tsx
// ✅ v3.13+ — no position: "absolute", no lineThreshold
const splitRef = useRef<SplitText | null>(null);

useGSAP(() => {
  splitRef.current = new SplitText('.hero-title', { type: 'chars, words' });
  gsap.from(splitRef.current.chars, {
    y: 80,
    autoAlpha: 0,
    duration: 0.8,
    stagger: 0.02,
    ease: 'power3.out',
  });
}, { scope: containerRef });

// Cleanup
return () => { splitRef.current?.revert(); };
```

## 11. Cross-References

- `gsap-core` — tweens, timelines, easing, CSS custom properties, animation boundary
- `gsap-scrolltrigger` — scroll animations, pin, scrub, batch for landing page
- `gsap-performance` — will-change, mobile optimization, animation budgets
