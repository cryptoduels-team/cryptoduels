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

Current stable: **GSAP 3.15.0** (April 2026). GSAP — including **all plugins** (ScrollSmoother, SplitText, MorphSVG, etc.) — is 100% free after the Webflow acquisition.

**Bug fix 3.15.0 (critical for React):** If GSAP objects were created inside a ScrollTrigger's `snap` `onStart`/`onComplete` callback, and that ScrollTrigger was created inside `gsap.context()` or `useGSAP()`, those objects were not associated with the context and would not be cleaned up on unmount. **Upgrade to 3.15.0 if you use snap callbacks inside `useGSAP`.**

**Bug fix 3.15.0 (pin on resize):** If ScrollTrigger was loaded *after* the GSAP core, Observer would not integrate properly — breaking pin behavior on window resize. Always import ScrollTrigger before the first `gsap.*` call, or use a centralized registration module.

**Bug fix 3.14.2:** If the `<html>` element had `scroll-behavior: smooth`, it would not be properly removed during ScrollTrigger's `refresh()`, breaking pin on resize. Affects sites that set smooth scrolling via CSS.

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
| `toggleActions` | Four actions: onEnter, onLeave, onEnterBack, onLeaveBack |
| `markers` | Dev-only visual debugging — remove before production |
| `once` | Kills trigger after first completion |
| `invalidateOnRefresh` | Recalculates start values on window resize |
| `containerAnimation` | For fake horizontal scroll |
| `fastScrollEnd` | Completes animation if user exits trigger zone above velocity threshold (default 2500 px/s) |
| `preventOverlaps` | Forces preceding animations to complete before a new one triggers |
| `onScrubComplete` | Callback fired when a numeric scrub finishes catching up; receives the ST instance |
| `callbackScope` | Sets `this` context for all callback functions on the trigger |

**`clamp()` on start/end (3.12+):** Wrap any start/end value in `"clamp(...)"` to keep the calculated position between 0 and the max scroll, preventing partially-scrubbed animations for elements near the page bottom:

```javascript
scrollTrigger: {
  trigger: '.last-section',
  start: 'top 80%',
  end: 'clamp(bottom top)',
  scrub: true,
}
```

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

### `contextSafe` — event handlers and delayed callbacks

Animations created **after** `useGSAP()` executes (click handlers, setTimeout, etc.) are **not** auto-cleaned up. Wrap them with `contextSafe`:

```tsx
export function AnimatedSection() {
  const containerRef = useRef<HTMLDivElement>(null);

  const { contextSafe } = useGSAP({ scope: containerRef });

  // ✅ Safe — associated with gsap.context(), reverted on unmount
  const handleClick = contextSafe(() => {
    gsap.to('.box', { rotation: 360, duration: 0.6 });
  });

  return <div ref={containerRef}><button onClick={handleClick}>Animate</button></div>;
}
```

### `revertOnUpdate` — reactive animations tied to state

By default, `useGSAP` only reverts on unmount. If the animation depends on state and must recreate on change:

```tsx
useGSAP(() => {
  gsap.to('.target', { x: endX, duration: 0.5 });
}, { dependencies: [endX], scope: containerRef, revertOnUpdate: true });
```

> See `references/react-patterns.md` for centralized plugin registration and advanced dependency patterns.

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

In scrubbed timelines, **tween durations act as proportions** of scroll distance, not literal time. A 1s tween in a 5s timeline covers 20% of the scroll range.

> **3.15.0:** Use `easeReverse` instead of `yoyoEase` if you need a different ease on reverse playback (e.g., when scrubbing back). `yoyoEase` is deprecated.

## Horizontal Scroll

```javascript
const scrollTween = gsap.to(trackEl, {
  xPercent: -100,
  ease: 'none', // required — non-linear ease breaks scrub
  scrollTrigger: { trigger: trackEl, pin: true, scrub: true },
});
```

## ScrollSmoother (landing page only)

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

ScrollSmoother is free (all GSAP plugins are free post-Webflow acquisition). Only use on the landing page — not inside the app (degrades UX in game/lobby views).

> **2026 alternative:** Use **Lenis** (`lenis/react`) + ScrollTrigger for smooth scrolling in Next.js App Router. Lighter (~3 kB), no wrapper divs required, and pairs naturally with ScrollTrigger without scroll proxy setup. See `references/smooth-scroll.md`.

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

## CSS Scroll-Driven Animations vs. ScrollTrigger (2026)

Native CSS scroll-driven animations (`animation-timeline: view()`) are production-ready in Chrome/Edge and Safari 18+. Firefox support is still experimental (behind a flag as of May 2026).

**Decision framework:**

| Scenario | Use |
|---|---|
| Simple fade-in on scroll, modern-only audience | CSS (`animation-timeline: view()`) |
| Fade-in, broad browser support (Firefox) | ScrollTrigger with `once: true` |
| Scrubbed progress / scroll-linked values | ScrollTrigger (`scrub`) |
| Pinned storytelling sections | ScrollTrigger (`pin`) |
| Staggered multi-element entrance sequences | ScrollTrigger (`batch`, `stagger`) |
| Parallax depth layers | ScrollTrigger (`scrub`, `invalidateOnRefresh`) |
| React dynamic content / conditional DOM | ScrollTrigger (JS control) |

**Rule for CryptoDuels:** Use ScrollTrigger for all landing page animations — the audience spans all browsers, and the sequences (hero stagger, feature batch, pinned sections) require coordinated JS-driven timing that CSS cannot express cleanly. Use CSS transitions only for hover/focus states.

The hybrid approach is valid: CSS hover/focus transitions + ScrollTrigger for scroll sequences + no `window.addEventListener('scroll')` ever.

## Refresh After Dynamic Content

```typescript
// After async data loads or dynamic DOM changes:
ScrollTrigger.refresh();
```

Call after route transitions or when content dimensions change (e.g. images loaded).

## Rules

- `ScrollTrigger.refresh()` after DOM/layout changes
- Place `scrollTrigger` on the **timeline**, never on child tweens
- Create triggers top-to-bottom in the DOM, or set `refreshPriority`
- `invalidateOnRefresh: true` for any animation with pixel values that depend on layout
- `once: true` on entrance animations — no need to replay on scroll-back
- Never combine `scrub` + `toggleActions` — scrub wins, toggleActions is ignored
- `anticipatePin: 1` on any pinned section to prevent visual delay on fast scroll
- `pinnedContainer` required when a pinned element is nested inside another pinned element
- **`gsap.matchMedia()` only** — `ScrollTrigger.matchMedia()` is deprecated (removed in 3.11+)
- Avoid `scroll-behavior: smooth` on `<html>` — breaks pin on resize (fixed in 3.14.2, but avoid mixing CSS smooth scroll with ScrollTrigger anyway)
- Register `gsap.registerPlugin(ScrollTrigger)` **after** `<body>` is available — registering in `<head>` before `<body>` exists can break `scrollerProxy()` calls
- Wrap event-handler animations with `contextSafe()` from `useGSAP` — bare handlers are not associated with `gsap.context()` and leak on unmount

## Anti-Patterns

- NEVER create ScrollTrigger outside `useGSAP` or `gsap.context()` — leaks on unmount
- NEVER use ScrollTrigger in Server Components — it requires the DOM
- NEVER use ScrollTrigger for in-game/lobby animations — use Framer Motion there
- NEVER use `getAll().forEach(t => t.kill())` globally — kills unrelated triggers; use `scope` instead
- NEVER hardcode pixel offsets without `invalidateOnRefresh: true` — breaks on resize
- NEVER animate the pinned element itself — animate children inside the wrapper instead
- NEVER use `ScrollTrigger.matchMedia()` — deprecated; use `gsap.matchMedia()` instead
- NEVER use `pinReparent: true` unless truly unavoidable — expensive; fix the ancestor transform instead

## Manual Cleanup (when useGSAP is not available)

```javascript
const ctx = gsap.context(() => {
  ScrollTrigger.batch('.box', { onEnter: (els) => gsap.from(els, { opacity: 0 }) });
}, containerRef);

return () => ctx.revert(); // kills all ScrollTriggers in this context
```

More: https://gsap.com/docs/v3/Plugins/ScrollTrigger/
