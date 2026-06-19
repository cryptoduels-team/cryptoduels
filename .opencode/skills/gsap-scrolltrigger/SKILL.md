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
  filePattern:
    - "**/landing/**"
    - "**/scroll*"
    - "**/*parallax*"
  bashPattern:
    - "ScrollTrigger"
    - "scroll"
  priority: 65
---

# GSAP ScrollTrigger

## Version

Current stable: **GSAP 3.15.0** (May 2026). GSAP is fully free for commercial use since the Webflow acquisition (2024).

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
      y: 60,
      opacity: 0,
      duration: 0.8,
      scrollTrigger: {
        trigger: '.animated-item',
        start: 'top 80%',
        once: true,
      },
    });
  }, { scope: sectionRef }); // scope = auto-cleanup on unmount

  return <section ref={sectionRef}>...</section>;
}
```

`useGSAP` wraps `gsap.context()` internally — all ScrollTrigger instances inside it are **automatically reverted on unmount** (including React Strict Mode double-invoke).

### useGSAP Config Form

`useGSAP` also accepts a config object that returns `{ context, contextSafe }`:

```tsx
const { contextSafe } = useGSAP({
  scope: sectionRef,
  dependencies: [endX],      // recreate when these change
  revertOnUpdate: true,       // revert on every update (default: true)
});

// contextSafe wraps callbacks so GSAP objects created inside
// them are tracked by the context for cleanup:
const handleClick = contextSafe(() => {
  gsap.to('.target', { rotation: 360 });
});
```

- `scope`: React ref, DOM element, or CSS selector string — limits selector text to descendants
- `dependencies`: React-like array — recreates animations when values change
- `revertOnUpdate`: When `true` (default), reverts and re-runs on every dependency change

## CryptoDuels Landing Page Patterns

### 1. Hero Reveal (on load, not scroll)

```tsx
useGSAP(() => {
  gsap.from(['.hero-title', '.hero-subtitle', '.hero-cta'], {
    y: 40,
    opacity: 0,
    duration: 0.9,
    stagger: 0.18,
    ease: 'power3.out',
    delay: 0.2,
  });
}, { scope: heroRef });
```

No `scrollTrigger` here — triggers immediately on mount.

### 2. Feature Cards Stagger (ScrollTrigger.batch)

```tsx
useGSAP(() => {
  ScrollTrigger.batch('.feature-card', {
    onEnter: (elements) =>
      gsap.from(elements, {
        y: 60,
        opacity: 0,
        stagger: 0.15,
        duration: 0.8,
        ease: 'power2.out',
        overwrite: true,
      }),
    start: 'top 85%',
    once: true,
    interval: 0.1,  // collect elements that enter within 100ms window
    batchMax: 3,    // max elements per batch callback
  });
}, { scope: sectionRef });
```

`batch` fires one callback per viewport-pass for all matching elements — more efficient than individual triggers.

For **responsive** `batchMax` (e.g. 3 per row on desktop, 1 on mobile):

```tsx
ScrollTrigger.batch('.feature-card', {
  batchMax: () => {
    // re-evaluates on every ScrollTrigger.refresh() (resize, tab focus, etc.)
    return window.innerWidth >= 1024 ? 3 : 1;
  },
  onEnter: (elements) => gsap.from(elements, { y: 40, opacity: 0, stagger: 0.12 }),
  once: true,
});
```

### 3. Stats Counter Animation

```tsx
useGSAP(() => {
  const counters = gsap.utils.toArray<HTMLElement>('.stat-number');
  counters.forEach((el) => {
    const target = Number(el.dataset.target);
    gsap.from({ val: 0 }, {
      val: target,
      duration: 1.5,
      ease: 'power1.out',
      snap: { val: 1 },
      scrollTrigger: { trigger: el, start: 'top 85%', once: true },
      onUpdate() {
        el.textContent = String(Math.round((this as any).targets()[0].val));
      },
    });
  });
}, { scope: statsRef });
```

### 4. Parallax Depth Layers

```tsx
useGSAP(() => {
  // Background moves slower → depth illusion
  gsap.to('.hero-bg-layer', {
    y: 120,
    ease: 'none',
    scrollTrigger: {
      trigger: '.hero',
      start: 'top top',
      end: 'bottom top',
      scrub: true,
      invalidateOnRefresh: true, // recalculate on resize
    },
  });

  gsap.to('.hero-fg-layer', {
    y: -60,
    ease: 'none',
    scrollTrigger: {
      trigger: '.hero',
      start: 'top top',
      end: 'bottom top',
      scrub: true,
      invalidateOnRefresh: true,
    },
  });
}, { scope: heroRef });
```

### 5. Pinned Section (scrollytelling)

```tsx
useGSAP(() => {
  const tl = gsap.timeline({
    scrollTrigger: {
      trigger: '.pin-section',
      start: 'top top',
      end: '+=2000',
      pin: true,
      scrub: 1,
      anticipatePin: 1, // prevents visual delay on fast scroll
    },
  });

  // Animate elements INSIDE the pinned wrapper, never the wrapper itself
  tl.to('.step-1', { opacity: 1, y: 0 })
    .to('.step-1', { opacity: 0 })
    .to('.step-2', { opacity: 1, y: 0 });
}, { scope: sectionRef });
```

Put `scrollTrigger` on the **timeline**, never on child tweens.

> **Pin rule**: never animate the pinned element itself — it throws off measurements.
> Animate only children nested inside the pinned wrapper.

## Scrub

```javascript
scrollTrigger: { scrub: 1 } // 1 second catch-up lag
```

`scrub: true` = instant catch-up. `scrub: N` = N-second lag (smoother feel).

> **Performance tip**: prefer `scrub: 0.3` over `scrub: 0.1` — looks identical to the eye but costs noticeably less CPU.

## Horizontal Scroll

```javascript
const scrollTween = gsap.to(trackEl, {
  xPercent: -100,
  ease: 'none', // required — non-linear ease breaks scrub
  scrollTrigger: { trigger: trackEl, pin: true, scrub: true },
});
```

## ScrollSmoother with Effects (landing page only)

```tsx
// app/landing/layout.tsx — 'use client' wrapper
import { ScrollSmoother } from 'gsap/ScrollSmoother';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { useGSAP } from '@gsap/react';

gsap.registerPlugin(ScrollTrigger, ScrollSmoother);

export function LandingLayout({ children }: { children: React.ReactNode }) {
  useGSAP(() => {
    ScrollSmoother.create({
      wrapper: '#smooth-wrapper',
      content: '#smooth-content',
      smooth: 1.2,
      normalizeScroll: true, // consistent iOS/Android touch behavior
    });
  });

  return (
    <div id="smooth-wrapper">
      <div id="smooth-content">{children}</div>
    </div>
  );
}
```

ScrollSmoother is fully free (no Club membership needed). Only use on the landing page — not inside the app (degrades UX in game/lobby views).

### Effects Mode (automatic parallax via HTML attributes)

Since GSAP 3.12, ScrollSmoother supports `effects: true` — elements with `data-speed` or `data-lag` attributes animate automatically:

```tsx
ScrollSmoother.create({
  smooth: 1.2,
  effects: true,
  normalizeScroll: true,
});
```

```html
<!-- Parallax: moves at half scroll speed -->
<div data-speed="0.5" class="hero-bg"></div>

<!-- Lag: falls behind scroll -->
<div data-lag="0.3" class="floating-element"></div>

<!-- Clamp: prevents moving outside container bounds -->
<div data-speed="clamp(0.5)" class="hero-bg"></div>
```

Use effects mode for simple parallax layers — it's cheaper than manual ScrollTrigger tweens. For complex choreography, stick to manual ScrollTrigger.

### Lenis Integration (2026 standard)

Lenis is the dominant smooth-scroll library in 2026. If using Lenis instead of ScrollSmoother:

```typescript
import Lenis from 'lenis';
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

const lenis = new Lenis({ lerp: 0.08 });

// Synchronize Lenis scroll with ScrollTrigger calculations
lenis.on('scroll', ScrollTrigger.update);

// Add Lenis RAF to GSAP ticker
gsap.ticker.add((time) => {
  lenis.raf(time * 1000); // convert seconds → ms
});

// Disable GSAP lag smoothing to prevent scroll/animation decoupling
gsap.ticker.lagSmoothing(0);
```

> **Lenis + GSAP is fragile**: get any of the three steps wrong and scrolling decouples from animation. This pattern is solved but represents configuration debt.

## Mobile Considerations

**Use `gsap.matchMedia()` — `ScrollTrigger.matchMedia()` is deprecated since 3.11.**

```typescript
// Reduced motion — respect user preference (gsap.matchMedia, NOT ScrollTrigger.matchMedia)
const mm = gsap.matchMedia();

mm.add('(prefers-reduced-motion: no-preference)', () => {
  // full animations
  gsap.from('.feature-card', {
    y: 60,
    opacity: 0,
    stagger: 0.15,
    scrollTrigger: { trigger: '.features', start: 'top 80%' },
  });
  return () => {}; // cleanup on media query change
});

mm.add('(prefers-reduced-motion: reduce)', () => {
  // fade only, no movement
  gsap.from('.feature-card', {
    opacity: 0,
    duration: 0.4,
    scrollTrigger: { trigger: '.features', start: 'top 85%' },
  });
});
```

`gsap.matchMedia()` can also combine viewport size + motion preference in the same `add()` call:

```typescript
mm.add({
  isDesktop: '(min-width: 1024px)',
  reduceMotion: '(prefers-reduced-motion: reduce)',
}, (context) => {
  const { isDesktop, reduceMotion } = context.conditions!;
  gsap.from('.hero-title', {
    y: isDesktop && !reduceMotion ? 80 : 0,
    opacity: 0,
    duration: 0.9,
  });
});
```

- `normalizeScroll(true)` smooths inconsistent mobile scroll events
- Use `start: 'top 85%'` (not `80%`) on mobile — elements enter viewport later
- Avoid `pin` on mobile unless essential — causes layout shifts on iOS
- Test on throttled mobile (4x CPU throttle in DevTools) — if it stutters, reduce concurrent animations

## Refresh After Dynamic Content

```typescript
// After async data loads or dynamic DOM changes:
ScrollTrigger.refresh();
```

Call after route transitions or when content dimensions change (e.g. images loaded).

> **Performance tip**: debounce `ScrollTrigger.refresh()` on resize — don't call it on every pixel change.

## Performance Rules

- **Animate `transform` and `opacity` only** — these run on the compositor thread, no layout/paint
- **Use `autoAlpha` instead of `opacity`** — sets `visibility: hidden` when 0, preventing click interception
- **Use `gsap.set()` for per-frame updates** — inside scrubbed triggers, `gsap.to` creates micro-tweens every frame; `gsap.set()` writes directly
- **Use `will-change: transform`** in CSS on elements that will animate — promotes to compositor layer
- **Cache DOM references** — don't query elements inside `onUpdate` callbacks
- **Respect `prefers-reduced-motion`** — ship the reduced-motion path first, animated variant is enhancement

## Rules

- `ScrollTrigger.refresh()` after DOM/layout changes (debounced on resize)
- Place `scrollTrigger` on the **timeline**, never on child tweens
- Create triggers top-to-bottom in the DOM, or set `refreshPriority`
- `invalidateOnRefresh: true` for any animation with pixel values that depend on layout
- `once: true` on entrance animations — no need to replay on scroll-back
- Never combine `scrub` + `toggleActions` — scrub wins, toggleActions is ignored
- `anticipatePin: 1` on any pinned section to prevent visual delay on fast scroll
- `pinnedContainer` required when a pinned element is nested inside another pinned element
- **`gsap.matchMedia()` only** — `ScrollTrigger.matchMedia()` is deprecated (removed in 3.11+)
- **Prefer `gsap.set()` over `gsap.to()` inside scrub loops** — avoids micro-tween creation per frame
- **Use `clamp()` for scroll start/end values** — prevents leaking outside page bounds
- **Use `pinRevert: true`** (3.13+) to revert pinned element to original position when trigger is inactive

## Anti-Patterns

- NEVER create ScrollTrigger outside `useGSAP` or `gsap.context()` — leaks on unmount
- NEVER use ScrollTrigger in Server Components — it requires the DOM
- NEVER use ScrollTrigger for in-game/lobby animations — use Framer Motion there
- NEVER use `getAll().forEach(t => t.kill())` globally — kills unrelated triggers; use `scope` instead
- NEVER hardcode pixel offsets without `invalidateOnRefresh: true` — breaks on resize
- NEVER animate the pinned element itself — animate children inside the wrapper instead
- NEVER use `ScrollTrigger.matchMedia()` — deprecated; use `gsap.matchMedia()` instead
- NEVER use `pinReparent: true` unless truly unavoidable — expensive; fix the ancestor transform instead
- NEVER animate `width`/`height`/`top`/`left` for movement — use `x`/`y`/`scale` instead
- NEVER set `will-change` on every element — only on elements that actually animate
- NEVER create hundreds of overlapping tweens without testing on low-end devices

## Manual Cleanup (when useGSAP is not available)

```javascript
const ctx = gsap.context(() => {
  ScrollTrigger.batch('.box', { onEnter: (els) => gsap.from(els, { opacity: 0 }) });
}, containerRef);

return () => ctx.revert(); // kills all ScrollTriggers in this context
```

## When to Skip GSAP (2026)

- **Simple fade-in on scroll** → use CSS `animation-trigger` (Chrome 145+) or IntersectionObserver
- **Progress bars / basic parallax** → native CSS scroll-driven animations (`animation-timeline`)
- **Micro-interactions** → CSS transitions or Framer Motion
- **Reach for GSAP when** you need precise timing, complex sequences, or scroll-velocity reads

More: https://gsap.com/docs/v3/Plugins/ScrollTrigger/
