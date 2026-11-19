# Patrones de animación del landing de CryptoDuels

Código completo de los patrones que vive en `apps/web/src/landing/`. Las reglas de
decisión (cuándo usar cada uno, qué no hacer) están en `SKILL.md`.

## 1. Hero Reveal (on load, not scroll)

```tsx
useGSAP(() => {
  gsap.from(['.hero-title', '.hero-subtitle', '.hero-cta'], {
    y: 40, opacity: 0, duration: 0.9, stagger: 0.18, ease: 'power3.out', delay: 0.2,
  });
}, { scope: heroRef });
```

## 2. Feature Cards Stagger (ScrollTrigger.batch)

The landing does not use `ScrollTrigger.batch` today — `ScrollReveal.tsx` staggers an array of children inside a single `useGSAP` (less machinery, same effect). `batch` remains valid when the element count is unknown at authoring time:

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

## 3. Stats Counter Animation (as implemented — `StatsCounter.tsx`)

Animate `textContent` directly; no proxy object and no `this.targets()` cast:

```tsx
useGSAP(() => {
  stats.forEach((_stat, i) => {
    const [el] = gsap.utils.toArray(`[data-stat="${i}"]`, container) as Element[];
    if (!el) return;
    gsap.from(el, {
      textContent: 0,
      duration: 2,
      ease: 'power2.out',
      snap: { textContent: 1 },
      immediateRender: false,
      scrollTrigger: { trigger: container, start: 'top 85%', invalidateOnRefresh: true },
    });
  });
}, { scope: containerRef });
```

`immediateRender: false` matters here: without it the number is zeroed at creation, before the trigger ever fires.

## 4. Parallax Depth Layers

```tsx
useGSAP(() => {
  gsap.to('.hero-bg-layer', {
    y: 120, ease: 'none',
    scrollTrigger: { trigger: '.hero', start: 'top top', end: 'bottom top', scrub: true, invalidateOnRefresh: true },
  });
}, { scope: heroRef });
```

## 5. Pinned Section (scrollytelling)

The landing has **no pinned sections today**. If you add one, the rules below apply (pin changes document scroll length, so it is also the change most likely to break the `start`/`end` of every trigger below it).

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

## ScrollSmoother — effects mode

Effects mode (`data-speed` / `data-lag`) requires `effects: true` in the `ScrollSmoother.create()` config de `LandingSmoothProvider.tsx`; the landing does **not** enable it today, so those attributes are inert there:

```html
<div data-speed="0.5" class="hero-bg"></div>
<div data-lag="0.3" class="floating-element"></div>
<div data-speed="clamp(0.5)" class="hero-bg"></div>
```

## Lenis Integration — NOT installed in this repo

`lenis` is **not** a dependency of `apps/web` and the landing uses `ScrollSmoother` instead (one smooth-scroll owner per page; running both fights for the scroll position). Adopting Lenis requires an admission decision first — see `evaluate-dependency` — and would mean removing `ScrollSmoother`. Kept here only as reference for what the alternative looks like:

```typescript
import Lenis from 'lenis';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

const lenis = new Lenis({ lerp: 0.08 });
lenis.on('scroll', ScrollTrigger.update);
gsap.ticker.add((time) => { lenis.raf(time * 1000); });
gsap.ticker.lagSmoothing(0);
```

> Lenis + GSAP is fragile — get any step wrong and scrolling decouples from animation.

## Fuente

- https://gsap.com/docs/v3/Plugins/ScrollTrigger/
- https://gsap.com/docs/v3/Plugins/ScrollSmoother/
- https://gsap.com/resources/st-mistakes
