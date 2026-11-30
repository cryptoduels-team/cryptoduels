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
  lastUpdated: "2026-11-30"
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

> Actualizado 2026-11-30: `gsap` **3.15.1** y `@gsap/react` **2.1.2** son los estable current (peer de `@gsap/react`: `gsap ^3.12.5`, `react >=17`) [verified] https://registry.npmjs.org/gsap · https://registry.npmjs.org/@gsap%2freact. Existen pre-releases `gsap 4.0.0-beta.5` y `@gsap/react 4.0.0-beta.5` en el dist-tag `beta` — **no migrar**: beta no entra en produccion [verified] https://registry.npmjs.org/gsap (dist-tags). Ojo: el dist-tag `next` apunta a `3.0.0-beta.11` de 2019 (huérfano), NO a la beta 4 — no usar `next` para sondear la línea GSAP 4. Método `useGSAP` (scope obligatorio, `contextSafe`, `registerPlugin(useGSAP)` antes de usar, SSR-safe) confirmado vigente sin cambios por las skills oficiales del vendor [verified] https://github.com/greensock/gsap-skills. 0 security advisories en el repo oficial [verified] https://github.com/greensock/GSAP/security/advisories.

# GSAP + React / Next.js Integration

## 1. Setup & Installation

```bash
pnpm add gsap @gsap/react
```

- All plugins free since GSAP 3.12+ (Webflow acquisition, 2024-10-15) — project pins **gsap ^3.15.1 + @gsap/react ^2.1.2** (`apps/web/package.json`) (fuente: https://webflow.com/blog/gsap-becomes-free)
- No Club subscription needed — SplitText, MorphSVG, ScrollSmoother all included
- `@gsap/react` peer deps: `gsap ^3.12.5`, `react >= 17` — zero direct dependencies
- **React Compiler active in CryptoDuels** — see §3 for compat notes

## 2. CryptoDuels Animation Boundary (CRITICAL)

| Layer | Library | Where |
|-------|---------|-------|
| Landing page scrolltelling | **GSAP** | `apps/web/src/landing/` |
| In-game UI (lobby, duels, wallet, games) | **Motion** (`motion` 14.x, import `motion/react`) | `apps/web/src/{games,duels,lobby,practice}/` |

Rules:
- NEVER mix GSAP and Motion in the same component tree
- GSAP imports live only under `apps/web/src/landing/` (today: `HeroReveal`, `LandingAnimations`, `ScrollReveal`, `StatsCounter`, `LandingSmoothProvider`)
- `apps/web/src/domains/` does not exist — the in-game buckets are `games/`, `duels/`, `lobby/`, `practice/`, `wallet/`
- See `gsap-core` skill (§ Registro de plugins) for the boundary and registry details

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

### Basic example (repo shape — static-hosted landing section)

GSAP/components in `apps/web/src/landing/` may still import `gsap` statically as long as the component is `'use client'`; the hero uses exactly this shape (`HeroReveal.tsx`). Plugins, however, come from the lazy registry (§5) because they are the SSR-unsafe part.

```tsx
'use client';
import { useRef } from 'react';
import gsap from 'gsap';
import { useGSAP } from '@gsap/react';

// useGSAP itself is safe to import: it is isomorphic. Plugins are NOT — register
// them inside landing/gsap-config.ts after the dynamic imports resolve (§5).

export function HeroSection() {
  const containerRef = useRef<HTMLDivElement>(null);

  useGSAP(() => {
    gsap.fromTo('.hero-title', { y: 100, autoAlpha: 0 }, { y: 0, autoAlpha: 1, duration: 1, ease: 'power3.out' });
  }, { scope: containerRef });

  return <div ref={containerRef}>...</div>;
}
```

> SSR-safe by construction: `useGSAP` implements `useIsomorphicLayoutEffect` — `useLayoutEffect` in the browser, `useEffect` when `window` is undefined (fuente: https://gsap.com/resources/React).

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

### Reduced-motion guard in the landing — plain `window.matchMedia`

Do **not** wrap landing animations in `gsap.matchMedia()`: the repo removed that wrapper after the callback failed to fire under Turbopack/React 19 in production (`apps/web/src/landing/gsap-patterns.test.tsx` header note: "matchMedia wrapper was removed to fix GSAP not rendering in production"). The landing checks the query directly inside the `useGSAP` callback:

```tsx
useGSAP(() => {
  const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const duration = prefersReduced ? 0 : 0.7; // zero out, never skip rendering
  gsap.timeline({ defaults: { ease: 'expo.out', duration } }) /* ... */;
}, { scope: containerRef });
```

Source of the API in general: https://gsap.com/docs/v3/GSAP/gsap.matchMedia(). Responsive ScrollTrigger setups in `gsap-core`/`gsap-scrolltrigger` still prescribe `gsap.matchMedia()`; reintroducing it in the landing requires reproducing the regression first.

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

## 5. Plugin Registration Pattern — `landing/gsap-config.ts`

The repo does **not** statically import `gsap` in components: `gsap` touches `window`/`document` at import time and blows up in Node/jsdom (tests) and SSR. `apps/web/src/landing/gsap-config.ts` lazy-loads and registers **after** every import resolves:

```ts
const [core, react, split, smoother, scrollTrigger] = await Promise.all([
  import('gsap'),
  import('@gsap/react'),
  import('gsap/SplitText'),
  import('gsap/ScrollSmoother'),
  import('gsap/ScrollTrigger'),
]);
core.default.registerPlugin(
  react.useGSAP,
  split.SplitText,
  smoother.ScrollSmoother,
  scrollTrigger.ScrollTrigger,
);
```

Public surface: `initGsap()` (idempotent, retries a failed chunk), `getSplitText()`, `getScrollSmoother()`, `quickTo(...)`. `getScrollSmoother()` may return `null` while the chunk is in flight — ScrollSmoother is an enhancement, skip it.

- Register **before** exposing: registering late reproduces the 2026-10-02 prod crash (`TypeError: p is not a function` + `Please gsap.registerPlugin(ScrollSmoother)` behind the error boundary) (fuente: https://gsap.com/docs/v3/GSAP/gsap.registerPlugin())
- NEVER `registerPlugin` inside `useGSAP`, `useEffect`, or a component body
- Since GSAP 3.12+, all plugins are free (fuente: https://webflow.com/blog/gsap-becomes-free)

## 6. Next.js App Router Requirements

- `'use client'` directive **mandatory** on every file that imports GSAP or `useGSAP`
- GSAP accesses the DOM → cannot run in React Server Components
- Push GSAP components as far down the tree as possible (leaf components)
- Use dynamic import with `ssr: false` for heavy GSAP entry points:

```tsx
const LandingAnimations = dynamic(() => import('@/landing/LandingAnimations'), { ssr: false });
```

> Today the landing already works with static imports + `initGsap()` (`apps/web/src/landing/gsap-config.ts`): the chunks load after hydration, no `ssr: false` wrapper needed on the page itself.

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
| `registerPlugin` inside a hook | Re-registers every render | Register in `landing/gsap-config.ts` after the dynamic imports resolve (§5) |
| Event handler tween without `contextSafe` | Tween not tracked, leaks | Wrap with `contextSafe` |
| GSAP in game UI (`apps/web/src/{games,duels,lobby,practice}/`) | Violates animation boundary | Use Motion (`motion/react`) |
| Mix GSAP + Motion in one tree | Conflicting transform state | Separate into distinct trees |
| `gsap.matchMedia()` wrapper in the landing | Callback didn't fire under Turbopack/React 19 in prod — animations silently never ran | Use `window.matchMedia('(prefers-reduced-motion: reduce)')` inside the `useGSAP` callback (see §3) |
| `gsap.globalTimeline` in React | Cannot be scoped | Use `useGSAP` scope |
| Missing `'use client'` on GSAP component | SSR crash | Add directive |
| **opacity on ancestor of 3D GSAP element** | Kills `preserve-3d` — flattens 3D CSS | Keep 3D containers outside opacity-transitioning parents. Cross-ref: `framer-motion-game-animations` skill §11 |

## 10. SplitText Migration (v3.13+) — CRITICAL

SplitText v3.13 removed two breaking options. If splitting text on the landing page (e.g., hero reveal):

- **`position: "absolute"` removed** — SplitText no longer wraps characters with absolute positioning. Elements now flow naturally in document layout. If you relied on the old behavior, wrap the container in a positioned parent.
- **`lineThreshold` removed** — line-breaking behavior changed; SplitText auto-splits by whitespace and flow by default.
- **`reorder: false` default** — characters no longer reorder to match document flow visually.
- **Auto-split responsive (3.13+)** — pass `autoSplit: true` with an `onSplit` callback: GSAP reverts and re-splits on resize/font-load and re-creates the tween against the fresh chars. Clean up with `split.revert()` in the `useGSAP` return (`.kill()` exists too, but `revert()` restores the original markup) (fuente: https://gsap.com/docs/v3/Plugins/SplitText/, https://gsap.com/blog/3-13/).

The repo already runs this "official autoSplit + onSplit" pattern in `apps/web/src/landing/HeroReveal.tsx` — it is what keeps char positions correct when `font-display: swap` moves the layout:

```tsx
// ✅ v3.13+ — no position: "absolute", no lineThreshold
useGSAP(() => {
  const splitCtor = getSplitText(); // from landing/gsap-config.ts
  if (!splitCtor) return;

  const split = splitCtor.create('.hero-headline', {
    autoSplit: true,
    onSplit: (self) =>
      gsap.from(self.chars, { y: 80, autoAlpha: 0, duration: 0.8, stagger: 0.02, ease: 'power3.out' }),
  });

  return () => split.revert();
}, { scope: containerRef, dependencies: [gsapReady], revertOnUpdate: true });
```

The SplitText migration claims above are from the 3.13 release post: https://gsap.com/blog/3-13/

## 11. Cross-References

- `gsap-core` — tweens, timelines, easing, CSS custom properties, animation boundary
- `gsap-scrolltrigger` — scroll animations, pin, scrub, batch for landing page
- `gsap-performance` — will-change, mobile optimization, animation budgets
