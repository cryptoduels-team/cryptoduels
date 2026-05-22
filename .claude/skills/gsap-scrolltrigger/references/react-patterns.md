# GSAP + React Advanced Patterns

## Centralized Plugin Registration (Next.js App Router)

Register plugins once in a shared module to avoid re-registration on every route transition:

```typescript
// lib/gsap-config.ts
'use client';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { useGSAP } from '@gsap/react';

if (typeof window !== 'undefined' && !gsap.core.globals()['ScrollTrigger']) {
  gsap.registerPlugin(ScrollTrigger, useGSAP);
}

export { gsap, ScrollTrigger };
```

Import from `lib/gsap-config` instead of directly from `gsap` in component files. This prevents duplicate instances causing leaked ScrollTriggers and memory growth on SPA navigation.

## `contextSafe` — Two Patterns

**Pattern A — returned object (for class-level handlers):**

```tsx
const { contextSafe } = useGSAP({ scope: containerRef });

// Defined outside the hook callback — must use returned contextSafe
const onEnter = contextSafe(() => {
  gsap.to('.card', { scale: 1.05, duration: 0.3 });
});
```

**Pattern B — second argument (for inline handlers with cleanup):**

```tsx
useGSAP((context, contextSafe) => {
  const onHover = contextSafe(() => {
    gsap.to('.card', { y: -4, duration: 0.2 });
  });
  const el = containerRef.current;
  el?.addEventListener('mouseenter', onHover);
  // Return cleanup so event listener is removed when context reverts
  return () => el?.removeEventListener('mouseenter', onHover);
}, { scope: containerRef });
```

Use Pattern B when you need deterministic listener removal — Pattern A's cleanup is managed by the context revert, which may not remove event listeners from DOM nodes.

## Dependency Array Variants

```tsx
// Runs once on mount (empty deps)
useGSAP(() => { ... }, { scope: ref });

// Shorthand — same as above
useGSAP(() => { ... }, []);

// Re-runs when `active` changes, reverts previous animation first
useGSAP(() => {
  if (active) gsap.to('.panel', { opacity: 1 });
}, { dependencies: [active], revertOnUpdate: true, scope: ref });

// State-reactive without revert (animations layer on each change)
useGSAP(() => {
  gsap.to('.indicator', { x: progress * 300 });
}, [progress]);
```

`revertOnUpdate: true` is required when the animation sets absolute values that conflict on re-run (e.g., `from` with `opacity: 0`). Without it, you get double-from artifacts.

## ScrollTrigger in useGSAP Dependency Arrays

If the ScrollTrigger trigger element is rendered conditionally or its layout changes based on state, include relevant state in the dependency array with `revertOnUpdate: true`:

```tsx
const [expanded, setExpanded] = useState(false);

useGSAP(() => {
  ScrollTrigger.refresh(); // recalculate after layout change
  gsap.from('.item', {
    y: 40,
    opacity: 0,
    scrollTrigger: { trigger: '.section', start: 'top 80%', once: true },
  });
}, { dependencies: [expanded], revertOnUpdate: true, scope: containerRef });
```

## Async Content — Defer ScrollTrigger init

When content loads asynchronously (images, API data), ScrollTrigger calculates positions before the layout is ready:

```tsx
useGSAP(() => {
  // Wait for images inside scope to decode before creating triggers
  const images = containerRef.current?.querySelectorAll('img') ?? [];
  Promise.all([...images].map((img) => img.decode())).then(() => {
    ScrollTrigger.refresh();
    gsap.from('.card', {
      opacity: 0,
      y: 30,
      stagger: 0.1,
      scrollTrigger: { trigger: '.grid', start: 'top 80%', once: true },
    });
  });
}, { scope: containerRef });
```

Without this, pins and triggers "jump" because positions were calculated before final layout.
