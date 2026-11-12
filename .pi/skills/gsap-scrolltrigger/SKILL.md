---
name: gsap-scrolltrigger
description: >-
  GSAP ScrollTrigger for scroll-linked animations — trigger, scrub, pin, batch, cleanup.
  In CryptoDuels: landing page ONLY (hero reveal, feature stagger, stats counter, parallax).
  Triggers: ScrollTrigger, scroll animation, parallax, pin, scrub, scroll-linked, landing page animation.
trigger: "cuando implementes animaciones scroll con GSAP ScrollTrigger en la landing page"
scope: frontend
auto_invoke:
  - "ScrollTrigger"
  - "scroll animation landing"
  - "parallax GSAP"
  - "pin section on scroll"
allowed-tools: Read, Edit, Write, Glob, Grep, Bash
metadata:
  version: "3.15.1"
  filePattern:
    - "**/landing/**"
    - "**/scroll*"
    - "**/*parallax*"
  bashPattern:
    - "ScrollTrigger"
    - "scroll"
  priority: 65
---

> Actualizado 2026-11-05: gsap **3.15.1** latest; corrige `ScrollTrigger.refresh()` que restauraba una posicion de scroll obsoleta [verified] https://github.com/greensock/GSAP/tags. Registrar ScrollTrigger despues del `<body>`: hacerlo en `<head>` dispara un listener de `DOMContentLoaded` [verified] mismo enlace.

# GSAP ScrollTrigger

## Version

Current stable: **GSAP 3.15.0** (April 2026). GSAP is fully free for commercial use since the Webflow acquisition (2024).

**Breaking change (3.12.7 → 3.13.0):** ScrollTriggers that fire when the bottom of the page reaches the bottom of the viewport may fire earlier than expected — test after upgrading.

**Deprecated (3.15):** `yoyoEase` property removed — use `easeReverse: "power2.in"` on the reversed tween instead. GSAP no longer auto-inverts ease on yoyo.

**New (3.15):** `gsap.utils.easeToLinear()` converts any ease string to a linear ease for simple scroll-driven interpolation. [source](https://gsap.com/docs/v3/gsap/utils/easeToLinear/)

## Setup

Register once at module level (never inside a component):

```typescript
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

gsap.registerPlugin(ScrollTrigger);
```

## Core Properties

| Property | Purpose |
|----------|---------|
| `trigger` | Element defining scroll position |
| `start` / `end` | Format: `"triggerPos viewportPos"` (e.g. `"top 80%"`). Use `clamp()` (3.12+) to prevent off-screen start. Use function `() => \`+=${elem.offsetHeight}\`` for dynamic values |
| `scrub` | Links animation to scroll (`true` or seconds lag) |
| `pin` | Fixes element during active range |
| `pinSpacing` | Add padding for pinned element (`false` disables, `"margin"` uses margin instead of padding) |
| `pinReparent` | Reparents pinned element to `<body>` for correct `position: fixed` when ancestor has `transform`/`will-change` (3.5+, expensive — avoid unless necessary) |
| `pinRevert` | Reverts pinned element to original position when inactive (3.13+) |
| `pinType` | `"fixed"` (default for body scroller) or `"transform"` (for nested scenarios) |
| `pinnedContainer` | Parent element that is also pinned — offsets start/end positions (3.7+) |
| `preventOverlaps` | Forces preceding ScrollTriggers to their end state to avoid overlaps (string groups allowed) |
| `refreshPriority` | Higher values calculated first during refresh — use when creating out-of-order pinned triggers |
| `toggleActions` | Four actions: onEnter, onLeave, onEnterBack, onLeaveBack |
| `toggleClass` | Adds/removes CSS class when trigger toggles active/inactive |
| `fastScrollEnd` | Forces animation to completion on fast leave (default 2500px/s) |
| `markers` | Dev-only visual debugging — remove before production |
| `once` | Kills trigger after first completion (3.15+ batch+pin fix). Prevents replay on SPA back-navigation |
| `invalidateOnRefresh` | Recalculates start values on window resize |
| `containerAnimation` | For fake horizontal scroll |
| `scroller` | Custom scroll container (default: `window`) |
| `horizontal` | `true` for horizontal scrolling setups |
| `id` | Unique identifier for `ScrollTrigger.getById()` |

## React/Next.js Pattern (REQUIRED)

**Always use `useGSAP` — never create ScrollTrigger instances outside it.**

```tsx
'use client';
import { useRef } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { useGSAP } from '@gsap/react';

gsap.registerPlugin(useGSAP, ScrollTrigger);

export function AnimatedSection() {
  const sectionRef = useRef<HTMLElement>(null);

  useGSAP(() => {
    gsap.from('.animated-item', {
      y: 60, opacity: 0, duration: 0.8,
      scrollTrigger: { trigger: '.animated-item', start: 'top 80%', once: true },
    });
  }, { scope: sectionRef }); // auto-cleanup on unmount (includes Strict Mode)
}
```

### useGSAP Config Form

```tsx
const { contextSafe } = useGSAP({
  scope: sectionRef,
  dependencies: [endX],
  revertOnUpdate: true,
});
```

- `scope`: React ref, DOM element, or CSS selector string
- `dependencies`: React-like array — recreates animations when values change
- `revertOnUpdate`: When `true` (default), reverts and re-runs on every dependency change

## Start/End Values

### `clamp()` for above-the-fold triggers (3.12+)

Wrap start/end in `clamp()` to prevent off-screen firing when the trigger is already in viewport on load:

```javascript
scrollTrigger: {
  trigger: '.hero',
  start: 'clamp(top bottom)',  // won't fire before scroll position 0
  end: 'clamp(bottom top)',
  scrub: true,
}
```

Any normal string goes inside: `clamp(20px 80%)`. Prevents partially-scrubbed animations at page top.

### Function-based start/end for dynamic values

When start/end depends on element height or viewport size, use a function so it recalculates on refresh:

```javascript
// BAD — hardcoded at creation time, won't update on resize
end: `+=${card.offsetHeight}`;

// GOOD — recalculates on every refresh
end: () => `+=${card.offsetHeight}`;
```

Also set `invalidateOnRefresh: true` on the animation when you want the animated values themselves to recalculate.

## CryptoDuels Landing Page Patterns

### 1. Hero Reveal (on load, not scroll)

```tsx
useGSAP(() => {
  gsap.from(['.hero-title', '.hero-subtitle', '.hero-cta'], {
    y: 40, opacity: 0, duration: 0.9, stagger: 0.18, ease: 'power3.out', delay: 0.2,
  });
}, { scope: heroRef });
```

### 2. Feature Cards Stagger (ScrollTrigger.batch)

```tsx
useGSAP(() => {
  ScrollTrigger.batch('.feature-card', {
    onEnter: (elements) =>
      gsap.from(elements, { y: 60, opacity: 0, stagger: 0.15, duration: 0.8, ease: 'power2.out', overwrite: true }),
    start: 'top 85%',
    once: true,
    interval: 0.1,
    batchMax: 3,
  });
}, { scope: sectionRef });
```

For **responsive** `batchMax`:

```tsx
ScrollTrigger.batch('.feature-card', {
  batchMax: () => window.innerWidth >= 1024 ? 3 : 1,
  onEnter: (elements) => gsap.from(elements, { y: 40, opacity: 0, stagger: 0.12 }),
  once: true,
});
```

### 3. Stats Counter Animation

```tsx
useGSAP(() => {
  gsap.utils.toArray<HTMLElement>('.stat-number').forEach((el) => {
    const target = Number(el.dataset.target);
    gsap.from({ val: 0 }, {
      val: target, duration: 1.5, ease: 'power1.out', snap: { val: 1 },
      scrollTrigger: { trigger: el, start: 'top 85%', once: true },
      onUpdate() { el.textContent = String(Math.round((this as any).targets()[0].val)); },
    });
  });
}, { scope: statsRef });
```

### 4. Parallax Depth Layers

```tsx
useGSAP(() => {
  gsap.to('.hero-bg-layer', {
    y: 120, ease: 'none',
    scrollTrigger: { trigger: '.hero', start: 'top top', end: 'bottom top', scrub: true, invalidateOnRefresh: true },
  });
}, { scope: heroRef });
```

### 5. Pinned Section (scrollytelling)

```tsx
useGSAP(() => {
  const tl = gsap.timeline({
    scrollTrigger: {
      trigger: '.pin-section', start: 'top top', end: '+=2000',
      pin: true, scrub: 1, anticipatePin: 1,
    },
  });
  tl.to('.step-1', { opacity: 1, y: 0 }).to('.step-1', { opacity: 0 }).to('.step-2', { opacity: 1, y: 0 });
}, { scope: sectionRef });
```

Put `scrollTrigger` on the **timeline**, never on child tweens.

> **Pin rule**: never animate the pinned element itself — animate only children inside the pinned wrapper.

## Scrub

```javascript
scrollTrigger: { scrub: 1 } // 1 second catch-up lag
```

`scrub: true` = instant catch-up. `scrub: N` = N-second lag. Prefer `scrub: 0.3` over `0.1` — looks identical but costs less CPU.

## ScrollSmoother with Effects

```tsx
import { ScrollSmoother } from 'gsap/ScrollSmoother';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

gsap.registerPlugin(ScrollTrigger, ScrollSmoother);

useGSAP(() => {
  ScrollSmoother.create({
    wrapper: '#smooth-wrapper',
    content: '#smooth-content',
    smooth: 1.2,
    normalizeScroll: true,
    effects: true, // 3.12+ — data-speed / data-lag attributes
  });
});
```

Effects mode (3.12+):

```html
<div data-speed="0.5" class="hero-bg"></div>
<div data-lag="0.3" class="floating-element"></div>
<div data-speed="clamp(0.5)" class="hero-bg"></div>
```

### Lenis Integration (2026 standard)

```typescript
import Lenis from 'lenis';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

const lenis = new Lenis({ lerp: 0.08 });
lenis.on('scroll', ScrollTrigger.update);
gsap.ticker.add((time) => { lenis.raf(time * 1000); });
gsap.ticker.lagSmoothing(0);
```

> Lenis + GSAP is fragile — get any step wrong and scrolling decouples from animation.

## Mobile & Accessibility

**Use `gsap.matchMedia()` — `ScrollTrigger.matchMedia()` is deprecated since 3.11.**

```typescript
const mm = gsap.matchMedia();

mm.add('(prefers-reduced-motion: no-preference)', () => {
  gsap.from('.feature-card', { y: 60, opacity: 0, stagger: 0.15, scrollTrigger: { trigger: '.features', start: 'top 80%' } });
  return () => {};
});

mm.add('(prefers-reduced-motion: reduce)', () => {
  gsap.from('.feature-card', { opacity: 0, duration: 0.4, scrollTrigger: { trigger: '.features', start: 'top 85%' } });
});
```

- `normalizeScroll(true)` smooths inconsistent mobile scroll events
- Use `start: 'top 85%'` (not `80%`) on mobile
- Avoid `pin` on mobile unless essential — causes layout shifts on iOS
- Test on 4x CPU throttle in DevTools

## ScrollTrigger Static Utilities (3.13+)

### `isScrolling()`

Check if any scroller is actively scrolling (returns `"down"`, `"up"`, or `false`). Useful for pausing animations while user scrolls fast:

```javascript
gsap.ticker.add(() => {
  const scrolling = ScrollTrigger.isScrolling();
  if (scrolling) { /* user is scrolling */ }
});
```

### `isInViewport()`

Check if an element is within the viewport:

```javascript
const inView = ScrollTrigger.isInViewport('.my-element');
// Returns: true/false, or an array if multiple matches
```

### `labelToScroll()`

Convert a timeline label to a scroll position — useful for creating scroll-driven timelines that sync with labeled animations:

```javascript
const scrollPos = ScrollTrigger.labelToScroll(myTimeline, 'myLabel');
// Use with scroll snap or to position a trigger precisely
```

## ScrollTrigger.observe() (3.14+)

Create a scroll event observer — lighter than a full ScrollTrigger for simple scroll tracking:

```javascript
ScrollTrigger.observe({
  container: '.scroll-container',
  wheel: true,
  drag: true,
  onMove: (y, prevY, yDiff) => {
    // y = current scroll, yDiff = delta since last call
    console.log('Moved', yDiff, 'px');
  },
});
```

Config: `container`, `wheel`, `drag`, `preventDefault`, `onMove`, `onDown`, `onUp`, `type`, `buffer`, `threshold`.

## Snap Configuration

Full Snap object config (3.8+):

```javascript
scrollTrigger: {
  trigger: '.snap-section',
  snap: {
    snapTo: 'labels',           // 'labels', 'labels directional', or array of values
    duration: { min: 0.2, max: 3 },  // animation duration bounds
    delay: 0,                    // delay before snap starts
    ease: 'power1',              // easing for snap animation
    directional: false,          // animate in scroll direction
    snapInterval: 100,           // divide section into segments
    snapThreshold: 0.5,          // distance to activate nearest snap point
    inertia: false,              // disable inertia-based snapping
  },
}
```

## Refresh After Dynamic Content

```typescript
ScrollTrigger.refresh(); // after route transitions or when content dimensions change
```

> Debounce `ScrollTrigger.refresh()` on resize — don't call on every pixel change.

## Known CSS Conflicts

`scroll-behavior: smooth` on `<html>` breaks ScrollTrigger on resize — the browser smooth-scrolls to 0 during `refresh()` instead of jumping instantly. Override it:

```css
html { scroll-behavior: auto !important; }
```

Some libraries (Bootstrap 5.x) set this by default.

## Performance Rules

- **Animate `transform` and `opacity` only** — compositor thread, no layout/paint
- **Use `autoAlpha` instead of `opacity`** — sets `visibility: hidden` when 0
- **Use `gsap.set()` for per-frame updates** — inside scrubbed triggers, `gsap.to` creates micro-tweens per frame; `gsap.set()` writes directly
- **Use `will-change: transform`** in CSS on elements that will animate
- **Cache DOM references** — don't query inside `onUpdate` callbacks
- **Respect `prefers-reduced-motion`** — ship reduced-motion first, animated is enhancement

## Rules

- `ScrollTrigger.refresh()` after DOM/layout changes (debounced on resize)
- Place `scrollTrigger` on the **timeline**, never on child tweens
- Create triggers top-to-bottom in DOM, or set `refreshPriority`
- `invalidateOnRefresh: true` for pixel values that depend on layout
- `once: true` on entrance animations
- Never combine `scrub` + `toggleActions` — scrub wins
- `anticipatePin: 1` on pinned sections
- `pinnedContainer` required when a pinned element is nested inside another pinned
- **`gsap.matchMedia()` only** — `ScrollTrigger.matchMedia()` is deprecated
- **Prefer `gsap.set()` over `gsap.to()` inside scrub loops**
- **Use `pinRevert: true`** (3.13+) to revert pinned element when inactive

## Anti-Patterns

- NEVER create ScrollTrigger outside `useGSAP` or `gsap.context()` — leaks on unmount
- NEVER use ScrollTrigger in Server Components
- NEVER use ScrollTrigger for in-game/lobby animations — use Framer Motion
- NEVER use `getAll().forEach(t => t.kill())` globally — use `scope` instead
- NEVER hardcode pixel offsets without `invalidateOnRefresh: true`
- NEVER animate the pinned element itself — animate children inside wrapper
- NEVER use `ScrollTrigger.matchMedia()` — deprecated, use `gsap.matchMedia()`
- NEVER use `pinReparent: true` unless truly unavoidable — reparenting to `<body>` is expensive and breaks CSS nesting selectors
- NEVER animate `width`/`height`/`top`/`left` for movement — use `x`/`y`/`scale`
- NEVER set `will-change` on every element — only on elements that actually animate
- NEVER create hundreds of overlapping tweens without testing on low-end devices
- NEVER nest ScrollTriggers inside multiple timeline tweens — one ScrollTrigger per timeline (parent only)
- NEVER use `scroll-behavior: smooth` on `<html>` — breaks ScrollTrigger on resize (causes scroll position to not be instant during `refresh()`)
- NEVER animate same element/property in multiple ScrollTriggers without `immediateRender: false` or `fromTo()` — starting values are cached at creation
- NEVER create pinned ScrollTriggers out of DOM order without `refreshPriority` — pinning changes scroll distance for subsequent triggers

## Manual Cleanup (when useGSAP is not available)

```javascript
const ctx = gsap.context(() => {
  ScrollTrigger.batch('.box', { onEnter: (els) => gsap.from(els, { opacity: 0 }) });
}, containerRef);
return () => ctx.revert();
```

## When to Skip GSAP (2026)

- **Simple fade-in on scroll** → CSS `animation-trigger` (Chrome 145+) or IntersectionObserver
- **Progress bars / basic parallax** → native CSS scroll-driven animations (`animation-timeline`)
- **Micro-interactions** → CSS transitions or Framer Motion
- **Reach for GSAP when** you need precise timing, complex sequences, or scroll-velocity reads

## Same Element, Multiple ScrollTriggers

When animating the same element/property from different ScrollTriggers, ScrollTrigger caches the starting value at creation time. Without care, the animation jumps back to 0 between triggers:

```javascript
// PROBLEM — jumps back to x:0 between triggers
gsap.to('h1', { x: 100, scrollTrigger: { trigger: 'h1', start: 'top bottom', end: 'center center', scrub: true } });
gsap.to('h1', { x: 200, scrollTrigger: { trigger: 'h1', start: 'center center', end: 'bottom top', scrub: true } });

// FIX 1 — immediateRender: false for later triggers
gsap.to('h1', { x: 200, immediateRender: false, scrollTrigger: { ... } });

// FIX 2 — use fromTo() for later triggers
gsap.fromTo('h1', { x: 100 }, { x: 200, scrollTrigger: { ... } });

// FIX 3 — put both tweens on a timeline with a single ScrollTrigger
const tl = gsap.timeline({ scrollTrigger: { trigger: 'h1', start: 'top bottom', end: 'bottom top', scrub: true } });
tl.to('h1', { x: 100 }).to('h1', { x: 200 });
```

## Creating Triggers Out of Order (Pinning)

When multiple pinned ScrollTriggers exist, they must be created top-to-bottom in DOM order, OR use `refreshPriority` to control calculation order:

```javascript
// If you must create a pin earlier in code but lower in DOM:
ScrollTrigger.create({
  trigger: '.lower-panel',
  start: 'top top',
  pin: true,
  refreshPriority: 1,  // higher = calculated earlier
});
```

## Lo que NO se puede usar todavía (verificado 2026-11-12)

`@container scroll-state(scrollable: top)` y compañía sustituirían a los listeners
de scroll para headers que se encogen, barras de progreso y sombras de
affordance — pero según BCD están en Chrome 133 con **Safari y Firefox en
`false`**. En este producto eso es un no: el indicador simplemente no aparecería
en Safari. Mientras siga así, GSAP ScrollTrigger es la opción; no cambies a
scroll-state por modernidad.

`@container style(--token: value)` es distinto: Chrome 111, **Safari 18**,
Firefox 151. Ver `tailwind-v4-shadcn`.

## Reference URLs

- Official docs: https://gsap.com/docs/v3/Plugins/ScrollTrigger/
- Common mistakes & tips: https://gsap.com/resources/st-mistakes
- GSAP & React: https://gsap.com/resources/React
- 3.15.0 changelog: https://github.com/greensock/GSAP/releases/tag/3.15.0
