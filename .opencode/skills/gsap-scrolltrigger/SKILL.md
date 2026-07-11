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
  version: "3.15.0"
  filePattern:
    - "**/landing/**"
    - "**/scroll*"
    - "**/*parallax*"
  bashPattern:
    - "ScrollTrigger"
    - "scroll"
  priority: 65
references:
  - "references/scrolltrigger-patterns.mdx" — horizontal scroll, pinned containers, complex sequences
---

# GSAP ScrollTrigger

## Version

Current stable: **GSAP 3.15.0** (April 2026). GSAP is fully free for commercial use since the Webflow acquisition (2024).

**Breaking change (3.12.7 → 3.13.0):** ScrollTriggers that fire when the bottom of the page reaches the bottom of the viewport may fire earlier than expected — test after upgrading.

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
| `start` / `end` | Format: `"triggerPos viewportPos"` (e.g. `"top 80%"`) |
| `scrub` | Links animation to scroll (`true` or seconds lag) |
| `pin` | Fixes element during active range |
| `pinSpacing` | Add padding for pinned element (`false` disables) |
| `pinRevert` | Reverts pinned element to original position when inactive (3.13+) |
| `toggleActions` | Four actions: onEnter, onLeave, onEnterBack, onLeaveBack |
| `markers` | Dev-only visual debugging — remove before production |
| `once` | Kills trigger after first completion |
| `invalidateOnRefresh` | Recalculates start values on window resize |
| `containerAnimation` | For fake horizontal scroll |
| `scroller` | Custom scroll container (default: `window`) |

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

## Refresh After Dynamic Content

```typescript
ScrollTrigger.refresh(); // after route transitions or when content dimensions change
```

> Debounce `ScrollTrigger.refresh()` on resize — don't call on every pixel change.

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
- NEVER use `ScrollTrigger.matchMedia()` — deprecated
- NEVER use `pinReparent: true` unless truly unavoidable — expensive
- NEVER animate `width`/`height`/`top`/`left` for movement — use `x`/`y`/`scale`
- NEVER set `will-change` on every element — only on elements that actually animate
- NEVER create hundreds of overlapping tweens without testing on low-end devices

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

More: https://gsap.com/docs/v3/Plugins/ScrollTrigger/
