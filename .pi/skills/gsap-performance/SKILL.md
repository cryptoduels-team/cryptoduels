---
name: gsap-performance
description: >-
  GSAP animation performance optimization — transforms over layout, will-change, quickTo,
  batching, ticker, gsap.config(force3D, autoSleep, units), lagSmoothing,
  mobile perf, React 19 Compiler interaction, prefers-reduced-motion,
  easeReverse (3.15+), clamp() for ScrollTrigger start values.
  CryptoDuels: mobile gaming performance critical, stray tween prevention, RAF ticker.
  Triggers: gsap performance, jank, FPS, 60fps, will-change, quickTo, animation optimization, callAfterResize, resize debounce, easeReverse.
trigger: "cuando optimices rendimiento de animaciones GSAP o investigues jank/fps"
scope: frontend
auto_invoke:
  - "optimizar animación GSAP"
  - "jank animación"
  - "60fps animación"
  - "quickTo mouse"
allowed-tools: Read, Edit, Write, Glob, Grep, Bash
metadata:
  version: "GSAP 3.15.1 / @gsap/react 2.1.2 / React 19.3.1 / Next.js 16.4.5"
  filePattern:
    - "**/gsap*"
    - "**/animation*"
    - "**/performance*"
  bashPattern:
    - "gsap"
    - "performance"
  priority: 55
---

> Actualizado 2026-11-05: gsap **3.15.1** latest; corrige el ticker que omitia frames agrupados en menos de 4ms (>250Hz), relevante en moviles de alta tasa [verified] https://github.com/greensock/GSAP/tags. `easeReverse` reemplaza a `yoyoEase` (deprecado en 3.15.0) [verified] https://gsap.com/blog/3-15/.

# GSAP Performance

## When to Use This Skill

Apply when optimizing GSAP animations for smooth 60fps, reducing layout/paint cost, or when the user asks about performance, jank, or best practices for fast animations.

**Related skills:** Build animations with **gsap-core** (transforms, autoAlpha) and **gsap-timeline**; for ScrollTrigger performance see **gsap-scrolltrigger**.

## Prefer Transform and Opacity

Animating **transform** (`x`, `y`, `scaleX`, `scaleY`, `rotation`, `rotationX`, `rotationY`, `skewX`, `skewY`) and **opacity** keeps work on the compositor and avoids layout and most paint.

- ✅ Prefer: **x**, **y**, **scale**, **rotation**, **opacity**.
- ❌ Avoid: **width**, **height**, **top**, **left**, **margin**, **padding** (trigger layout → jank).

GSAP's **x** and **y** use transforms (translate) by default; use them instead of **left**/**top**.

## will-change

```css
will-change: transform;
```

**Warning:** Overuse consumes excessive GPU memory — each promoted layer takes VRAM. Apply only to elements that actually animate, and reset after completion:

```css
element.style.willChange = "auto";
```

## `gsap.config()` — Global Performance Configuration

Configure GSAP-wide behavior once at app initialization:

```typescript
gsap.config({
  force3D: "auto",      // 3D during animation, 2D at end (default)
                        // true = always 3D (keeps GPU layer, costs VRAM)
                        // false = always 2D (less VRAM, loses hardware layer)
  autoSleep: 120,       // Default: 120 frames (~2s). Lower on mobile for battery
  nullTargetWarn: false, // Silence warnings in prod when targets unmount before tween fires
  units: { left: "%", top: "%" }, // Override default px units per property
});
```

### `force3D` values

| Value | Behavior | When to use |
|-------|----------|-------------|
| `"auto"` (default) | 3D during, 2D at end | Most cases |
| `true` | Always 3D | Elements that animate repeatedly |
| `false` | Always 2D | Scrolling lists on mobile; too many GPU layers |

### `autoSleep` — Battery-aware ticker shutdown

GSAP pauses the internal RAF loop when no active tweens exist. Reduce on mobile:

```typescript
gsap.config({ autoSleep: 60 }); // ~1s idle → pause RAF to save battery
```

## `gsap.ticker` — RAF Integration

```typescript
const onTick = (time: number, deltaTime: number) => {
  // deltaTime is in seconds (not ms!)
  customParticleUpdate(deltaTime);
};
gsap.ticker.add(onTick);
gsap.ticker.remove(onTick); // MUST remove on cleanup — leaks otherwise
```

### `gsap.ticker.fps()` — Cap frame rate

Still valid in GSAP 3.15 (no deprecation notice). Caps the internal RAF loop:

```typescript
gsap.ticker.fps(30); // lower CPU/GPU load on weak devices
```

### `gsap.ticker.lagSmoothing()` — Handle CPU spikes

When CPU bogs down, GSAP by default jumps time forward to catch up — causing teleport.

```typescript
// Default: threshold=500ms, adjustedLag=33ms
gsap.ticker.lagSmoothing(500, 33);

// DISABLE when using smooth-scroll libraries (Lenis, Locomotive)
gsap.ticker.lagSmoothing(0);
```

### Cleanup with `signal` (modern pattern)

`gsap.ticker.add()` accepts a third `signal` (AbortSignal) parameter. Use an `AbortController` for declarative cleanup:

```typescript
const controller = new AbortController();
gsap.ticker.add(onTick, 0, controller.signal);

// Cleanup:
controller.abort();
```

This avoids manual `gsap.ticker.remove(fn)` calls and works well with React's `useGSAP` pattern.

### Tick while tab is hidden (optional)

```typescript
function tickGSAPWhileHidden(enable: boolean) {
  if (!enable) {
    document.removeEventListener("visibilitychange", tickGSAPWhileHidden._fn);
    return clearInterval(tickGSAPWhileHidden._id);
  }
  const onChange = () => {
    clearInterval(tickGSAPWhileHidden._id);
    if (document.hidden) {
      gsap.ticker.lagSmoothing(0);
      tickGSAPWhileHidden._id = setInterval(gsap.ticker.tick, 500); // ~2fps
    } else {
      gsap.ticker.lagSmoothing(500, 33);
    }
  };
  document.addEventListener("visibilitychange", onChange);
  tickGSAPWhileHidden._fn = onChange;
  onChange();
}
```

## React 19 Compiler Interaction

**The React Compiler does NOT auto-clean GSAP side effects.** It optimizes renders and memoization, but GSAP tweens are imperative side effects.

This means `useGSAP({ scope: ref })` remains MANDATORY in React 19:

```tsx
// BAD — leaks even with React Compiler active
useEffect(() => { gsap.to(".box", { x: 100, duration: 2 }); }, []);

// GOOD — useGSAP provides gsap.context() cleanup automatically
useGSAP(() => { gsap.to(".box", { x: 100, duration: 2 }); }, { scope: containerRef });
```

### `revertOnUpdate` — Prevent redundant RAF cycles (CRITICAL for performance)

When a component re-renders with new props/dependencies, the React Compiler may re-execute `useGSAP`. Without `revertOnUpdate`, stale tweens can fire, creating overlapping animations that duplicate RAF work and cause jank.

```tsx
// BAD — stale tween runs alongside new one → double RAF overhead
useGSAP(() => { gsap.to(".el", { x: position, duration: 0.5 }); }, { scope: ref });

// GOOD — reverts stale tween, prevents race on RAF (default since @gsap/react 2.1+)
useGSAP(
  () => { gsap.to(".el", { x: position, duration: 0.5 }); },
  { dependencies: [position], revertOnUpdate: true, scope: ref }
);
```

- `revertOnUpdate: true` is the default in `@gsap/react` 2.1+ — but **always explicit** in CryptoDuels for code review clarity
- On React Compiler, the hook re-runs on dependency changes; without revert, old tweens keep racing with new ones → wasted CPU + frame drops
- The `dependencies` array tells React exactly what to watch (Compiler needs this — it cannot infer deps)

## React Unmount Leaks

The #1 GSAP performance bug in React is stray tweens from unmounted components:

```tsx
// BAD — tween outlives the component
useEffect(() => { gsap.to('.box', { x: 100, duration: 2 }); }, []);

// GOOD — useGSAP auto-cleans up
useGSAP(() => { gsap.to('.box', { x: 100, duration: 2 }); }, { scope: containerRef });
```

- Every `gsap.to/from/fromTo` outside `useGSAP` or `gsap.context()` leaks
- Leaked tweens animate invisible DOM nodes → wasted CPU cycles

## Frequently Updated Properties

Prefer **gsap.quickTo()** for properties updated often (mouse followers, scroll-linked):

```javascript
let xTo = gsap.quickTo("#id", "x", { duration: 0.4, ease: "power3" });
let yTo = gsap.quickTo("#id", "y", { duration: 0.4, ease: "power3" });

document.querySelector("#container").addEventListener("mousemove", (e) => {
  xTo(e.pageX);
  yTo(e.pageY);
});
```

## `callAfterResize()` — Resize Debounce

GSAP ships a built-in debounced resize handler for expensive post-resize calculations (e.g. reflowing ScrollTrigger instances, measuring layout):

```javascript
// `@gsap/utils` package (GSAP 3.14+) — `npx gsap --install utils`
import { callAfterResize } from "@gsap/utils";

// Returns a function, callable at most once per resize event
const handler = gsap.callAfterResize(() => {
  // expensive reflow — debounced, runs once after user stops resizing
  gsap.context(() => { gsap.config({ force3D: "auto" }).refresh(); });
});

window.addEventListener("resize", handler);
```

**Key trait:** handler can be removed without extra teardown — it's just a regular listener.

## Mobile Performance

CryptoDuels targets mobile Ronin Wallet users — performance is critical:

```typescript
gsap.config({
  force3D: "auto",
  autoSleep: 60,     // 1s idle → pause RAF loop to save battery
});
```

- Reduce stagger count on mobile via `gsap.matchMedia()` to limit batch sizes
- Disable parallax/scrub on low-end devices via `prefers-reduced-motion`
- `force3D: false` when animating many scroll-list items — too many GPU layers
- Cap to 30fps on battery-critical paths: `gsap.ticker.fps(30)`

### `prefers-reduced-motion` via `gsap.matchMedia()`

```typescript
const mm = gsap.matchMedia();

mm.add("(prefers-reduced-motion: no-preference)", () => {
  gsap.to(".hero", { x: 200, duration: 0.8, ease: "power3.out" });
  gsap.to(".card", { y: -20, stagger: 0.05, duration: 0.5 });
});

mm.add("(prefers-reduced-motion: reduce)", () => {
  gsap.set(".hero", { x: 200 });
  gsap.set(".card", { y: -20 });
});
```

## `easeReverse` — Yoyo Performance (GSAP 3.15+)

`easeReverse` defines a different ease for the reverse direction, replacing the deprecated `yoyoEase` property.

**Performance benefit:** Eliminates the need for separate yoyo tweens — one tween handles both directions with optimized interpolation, reducing RAF overhead on mobile.

```typescript
// GSAP 3.15+ — single tween, two easings
gsap.to(".coin", {
  rotation: 360,
  duration: 0.6,
  yoyo: true,
  ease: "power1.in",        // forward: slow start
  easeReverse: "power1.out", // reverse: fast start (coin flip feels natural)
});

// Before 3.15 — yoyoEase (deprecated)
gsap.to(".coin", {
  rotation: 360,
  duration: 0.6,
  yoyo: true,
  yoyoEase: "power1.out",   // deprecated in 3.15
});
```

**CryptoDuels use case:** Coin flip, dice roll, and higher/lower reveal animations benefit from direction-specific easing without the overhead of managing two separate tweens.

## clamp() for ScrollTrigger Start Values

When using viewport-dependent values in ScrollTrigger `start`, wrap them in `clamp()` to prevent layout thrashing on resize:

```typescript
// BAD — recalculates on every scroll event
start: () => `top+=${window.innerHeight * 0.2}`,

// GOOD — clamp prevents extreme values on resize
start: () => `top+=${clamp(window.innerHeight * 0.2, 50, 800)}`,
```

Source: [GSAP 3.15 — Common Mistakes Guide](https://gsap.com/resources/st-mistakes)

## Function-based start/end for Viewport-Dependent Values

When `start` or `end` depend on dynamic viewport measurements (scroll height, element size), use function-based values instead of cached strings:

```typescript
// BAD — cached at creation time, stale after resize
start: "top 80%",

// GOOD — re-evaluated on each scroll tick
start: () => `top ${window.innerHeight * 0.8}px`,
```

Source: [GSAP 3.15 — Common Mistakes Guide](https://gsap.com/resources/st-mistakes)

## Best Practices

- ✅ Animate **transform** and **opacity**; use **will-change** only on actively animating elements
- ✅ Configure `gsap.config({ autoSleep, force3D })` once at app init
- ✅ Use `gsap.ticker.lagSmoothing(0)` when integrating smooth-scroll libraries
- ✅ Use **stagger** instead of many separate tweens with manual delays
- ✅ Use **gsap.quickTo()** for frequently updated properties
- ✅ Always use `useGSAP({ scope: ref })` in React — even with React 19 Compiler active
- ✅ Use `revertOnUpdate: true` when animations depend on changing props — prevents overlapping RAF cycles
- ✅ Clean up ticker listeners with `gsap.ticker.remove(fn)`
- ✅ Support `prefers-reduced-motion` via `gsap.matchMedia()`
- ✅ Use `gsap.callAfterResize()` for expensive post-resize work
- ✅ Use `easeReverse` (3.15+) instead of `yoyoEase` for direction-specific easing — single tween, less RAF overhead
- ✅ Use `clamp()` for ScrollTrigger start values to prevent extreme reflow on resize

## Extra

- GSAP 3.13+ is **100% free** — no Club GSAP, all plugins on npm free ([GSAP Blog 3.13](https://gsap.com/blog/3-13), [Webflow Blog](https://webflow.com/blog/gsap-becomes-free))

## Do Not

- ❌ Animate **width**/**height**/**top**/**left** for movement when **x**/**y**/**scale** achieve the same
- ❌ Set **will-change** or **force3D: true** on every element "just in case" — excessive GPU layers
- ❌ Create hundreds of overlapping tweens or ScrollTriggers without testing on low-end devices
- ❌ Ignore cleanup; stray tweens and ticker listeners keep running
- ❌ Assume the React Compiler handles GSAP cleanup — it doesn't
- ❌ Use `revertOnUpdate: false` with changing props — stale tweens race with new ones → jank
- ❌ Use `gsap.ticker.lagSmoothing()` while using scroll-synced libraries without first calling `lagSmoothing(0)`
- ❌ Use deprecated `yoyoEase` — use `easeReverse` (3.15+) instead
- ❌ Use cached viewport values in ScrollTrigger `start` — use `clamp()` or function-based values
