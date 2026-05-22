---
name: gsap-performance
description: >-
  GSAP animation performance optimization — transforms over layout, will-change, quickTo,
  batching, ticker, gsap.config(force3D, autoSleep, units), lagSmoothing, mobile perf,
  React 19 Compiler interaction, prefers-reduced-motion, INP / Core Web Vitals.
  CryptoDuels: mobile gaming performance critical, stray tween prevention, RAF ticker.
  Triggers: gsap performance, jank, FPS, 60fps, will-change, quickTo, animation optimization, INP.
trigger: "cuando optimices rendimiento de animaciones GSAP o investigues jank/fps/INP"
scope: frontend
auto_invoke:
  - "optimizar animación GSAP"
  - "jank animación"
  - "60fps animación"
  - "quickTo mouse"
  - "INP animación"
allowed-tools: Read, Edit, Write, Glob, Grep, Bash
metadata:
  version: "GSAP 3.15.0 / React 19.2.6 / Next.js 16.2.6"
  updated: "2026-05"
  filePattern:
    - "**/gsap*"
    - "**/animation*"
    - "**/performance*"
  bashPattern:
    - "gsap"
    - "performance"
  priority: 55
---

# GSAP Performance

## When to Use This Skill

Apply when optimizing GSAP animations for smooth 60fps, reducing layout/paint cost, or when the user asks about performance, jank, or best practices for fast animations.

**Related skills:** Build animations with **gsap-core** (transforms, autoAlpha) and **gsap-timeline**; for ScrollTrigger performance see **gsap-scrolltrigger**.

## Prefer Transform and Opacity

Animating **transform** (`x`, `y`, `scaleX`, `scaleY`, `rotation`, `rotationX`, `rotationY`, `skewX`, `skewY`) and **opacity** keeps work on the compositor and avoids layout and most paint. Avoid animating layout-heavy properties when a transform can achieve the same effect.

- ✅ Prefer: **x**, **y**, **scale**, **rotation**, **opacity**.
- ❌ Avoid when possible: **width**, **height**, **top**, **left**, **margin**, **padding** (they trigger layout and can cause jank).

GSAP's **x** and **y** use transforms (translate) by default; use them instead of **left**/**top** for movement.

## will-change

Use **will-change** in CSS on elements that will animate. It hints the browser to promote the layer.

```css
will-change: transform;
```

**Warning:** Overuse hurts performance by consuming excessive GPU memory — each promoted layer takes VRAM. Apply only to elements that actually animate, and remove it after the animation completes if the element rarely animates again.

```css
/* After animation ends, reset via JS to free GPU memory */
element.style.willChange = "auto";
```

## `gsap.config()` — Global Performance Configuration

Configure GSAP-wide behavior once at app initialization. These are not tween-specific — they affect all animations globally.

```typescript
// apps/web — call once in your root layout or providers file
gsap.config({
  force3D: "auto",      // default: switches translate3d → translate2d after animation ends
                        // true = always 3D (keeps GPU layer, costs VRAM)
                        // false = always 2D (less GPU memory, loses hardware layer)
  autoSleep: 120,       // default: 120 frames (~2s). Lower on mobile for battery savings
  nullTargetWarn: false, // silence warnings in prod when targets unmount before tween fires
  units: { left: "%", top: "%" }, // override default px units per property
});
```

### `force3D` values

| Value | Behavior | When to use |
|-------|----------|-------------|
| `"auto"` (default) | 3D during animation, 2D at end | Most cases |
| `true` | Always 3D | Elements that animate repeatedly — skip the switch cost |
| `false` | Always 2D | Scrolling lists on mobile; too many GPU layers causes stutter |

### `autoSleep` — Battery-aware ticker shutdown

GSAP checks every `autoSleep` frames whether there are active tweens. If none, it pauses the internal RAF loop to save battery. Reduce on mobile for more aggressive power saving:

```typescript
// Mobile baseline — shut down ticker after ~1s of idle
gsap.config({ autoSleep: 60 });
```

## `gsap.ticker` — RAF Integration

GSAP's ticker is the internal `requestAnimationFrame` loop. Hook into it for custom per-frame logic (particle systems, physics, real-time updates).

```typescript
// Run custom logic synchronized with GSAP's RAF loop
// callback receives: time (s), deltaTime (ms), frame (counter)
const onTick = (time: number, deltaTime: number, frame: number) => {
  customParticleUpdate(deltaTime);
};

gsap.ticker.add(onTick);

// Remove on cleanup — do NOT omit or it leaks
gsap.ticker.remove(onTick);
```

**`once` and `prioritize` options** (added 3.10.0):

```typescript
// Run once — auto-removed after first tick
gsap.ticker.add(initCallback, true);

// Fire BEFORE the global timeline (highest priority)
// Useful for physics or input capture that must precede GSAP's own update
gsap.ticker.add(inputCaptureCallback, false, true);
```

`prioritize: true` inserts the callback at the **top** of the queue — it runs before GSAP's own global timeline update. Use this for physics integrators or pointer-capture logic that must feed into tweens.

### `gsap.ticker.deltaRatio()` — Frame-rate-independent loops

When running custom per-frame logic (physics, game state), use `deltaRatio` instead of raw `deltaTime` to keep motion consistent regardless of actual FPS:

```typescript
gsap.ticker.add(() => {
  // Moves at a consistent real-world rate even if FPS fluctuates
  obj.x += 3 * gsap.ticker.deltaRatio(60); // target: 60fps baseline
});
```

`deltaRatio(60)` returns `elapsed / (1000/60)`. At 60fps it returns `1`; at 30fps it returns `2` — so the value doubles, keeping movement consistent. Default target is `60` if omitted. Source: [gsap.ticker docs](https://gsap.com/docs/v3/GSAP/gsap.ticker/).

---

### `gsap.ticker.fps()` — Cap frame rate

Limit to 30fps on low-end devices or battery-saving mode. Cannot exceed the browser's native RAF frequency (~60fps).

```typescript
gsap.ticker.fps(30); // lower CPU/GPU load on weak devices
```

### `gsap.ticker.lagSmoothing()` — Handle CPU spikes

When the CPU bogs down and a tick fires late, GSAP by default jumps time forward to catch up — which can cause animations to teleport. `lagSmoothing` caps the time jump.

```typescript
// Default: threshold=500ms, adjustedLag=33ms
// "If >500ms elapsed since last tick, act as if only 33ms passed"
gsap.ticker.lagSmoothing(500, 33);

// Tighter: only allow 16ms jump when lag >1s (smoother recovery)
gsap.ticker.lagSmoothing(1000, 16);

// DISABLE when using smooth-scroll libraries (Lenis, Locomotive)
// to prevent scroll desync
gsap.ticker.lagSmoothing(0);
```

Default is already active (500/33). You only need to call it to override or disable.

### Tick while tab is hidden (optional helper)

Browsers suspend RAF when a tab is hidden. To keep animations progressing (e.g. for audio-sync or multiplayer state in CryptoDuels):

```typescript
function tickGSAPWhileHidden(enable: boolean) {
  if (!enable) {
    document.removeEventListener("visibilitychange", tickGSAPWhileHidden._fn);
    return clearInterval(tickGSAPWhileHidden._id);
  }
  const onChange = () => {
    clearInterval(tickGSAPWhileHidden._id);
    if (document.hidden) {
      gsap.ticker.lagSmoothing(0); // don't jump time while hidden
      tickGSAPWhileHidden._id = setInterval(gsap.ticker.tick, 500); // ~2fps
    } else {
      gsap.ticker.lagSmoothing(500, 33); // restore
    }
  };
  document.addEventListener("visibilitychange", onChange);
  tickGSAPWhileHidden._fn = onChange;
  onChange();
}
```

## React 19 Compiler Interaction

**The React Compiler does NOT auto-clean GSAP side effects.** It optimizes renders and memoization, but GSAP tweens are imperative side effects — the Compiler has no visibility into them.

This means `useGSAP({ scope: ref })` remains MANDATORY in React 19, even with the Compiler active:

```tsx
// BAD — leaks even with React Compiler active
useEffect(() => {
  gsap.to(".box", { x: 100, duration: 2 });
}, []);

// GOOD — useGSAP provides gsap.context() cleanup automatically
const containerRef = useRef<HTMLDivElement>(null);

useGSAP(() => {
  gsap.to(".box", { x: 100, duration: 2 });
}, { scope: containerRef, dependencies: [someValue] });
```

The `dependencies` array in `useGSAP` mirrors React's `useEffect` dependency array — it re-runs and re-cleans when values change, which the Compiler respects.

## React Unmount Leaks

The #1 GSAP performance bug in React is stray tweens from unmounted components:

```tsx
// BAD — tween outlives the component
useEffect(() => {
  gsap.to('.box', { x: 100, duration: 2 }); // still running after unmount!
}, []);

// GOOD — useGSAP auto-cleans up
useGSAP(() => {
  gsap.to('.box', { x: 100, duration: 2 });
}, { scope: containerRef });
```

- Every `gsap.to/from/fromTo` outside `useGSAP` or `gsap.context()` leaks
- Leaked tweens animate invisible DOM nodes → wasted CPU cycles
- In CryptoDuels: landing page components mount/unmount on route changes

## Batch Reads and Writes

GSAP batches updates internally. When mixing GSAP with direct DOM reads/writes or layout-dependent code, avoid interleaving reads and writes in a way that causes repeated layout thrashing. Prefer doing all reads first, then all writes (or let GSAP handle the writes in one go).

## Many Elements (Stagger, Lists)

- Use **stagger** instead of many separate tweens with manual delays when the animation is the same; it's more efficient.
- For long lists, consider **virtualization** or animating only visible items; avoid creating hundreds of simultaneous tweens if it causes jank.
- Reuse timelines where possible; avoid creating new timelines every frame.

## Frequently Updated Properties (e.g. mouse followers)

Prefer **gsap.quickTo()** for properties that are updated often (e.g. mouse-follower x/y). It reuses a single tween instead of creating new tweens on each update.

```javascript
let xTo = gsap.quickTo("#id", "x", { duration: 0.4, ease: "power3" }),
    yTo = gsap.quickTo("#id", "y", { duration: 0.4, ease: "power3" });

document.querySelector("#container").addEventListener("mousemove", (e) => {
  xTo(e.pageX);
  yTo(e.pageY);
});
```

## ScrollTrigger and Performance

- **pin: true** promotes the pinned element; pin only what's needed.
- **scrub** with a small value (e.g. `scrub: 1`) can reduce work during scroll; test on low-end devices.
- Call **ScrollTrigger.refresh()** only when layout actually changes (e.g. after content load), not on every resize; debounce when possible.
- Put `ScrollTrigger` on the **timeline**, not on child tweens — attaching to child tweens breaks sequencing.

### Advanced ScrollTrigger perf patterns

Full documentation for these is in the **gsap-scrolltrigger** skill. Quick reference for performance decisions:

- **`ScrollTrigger.batch(".card", { onEnter })`** — replaces one ScrollTrigger per element with a single coordinated group. Mandatory when animating 10+ elements in a list.
- **`fastScrollEnd: true`** — forces animation to its end state when the user leaves the trigger area at >2500 px/s. Prevents overlapping enter/leave animations on fast mobile scroll. Accepts a number for a custom threshold.
- **`preventOverlaps: "group"`** — forces preceding triggers in the same group to their end state before starting a new one. Use a string key to scope it to a logical section.
- **`anticipatePin: 1`** — applies the pin slightly early to compensate for browsers painting scroll on a separate thread. Eliminates the visible flash on fast scroll over pinned sections.
- **`ScrollTrigger.normalizeScroll(true)`** — routes scrolling through the JS thread. Eliminates mobile address-bar show/hide and keeps scroll-synced animations frame-perfect. Trade-off: disables native browser momentum; test UX before enabling.

## Reduce Simultaneous Work

- Pause or kill off-screen or inactive animations when they're not visible (e.g. when the user navigates away).
- Avoid animating huge numbers of properties on many elements at once; simplify or sequence if needed.

## Mobile Performance

CryptoDuels targets mobile Ronin Wallet users — performance is critical. Baseline config:

```typescript
// One-time setup, e.g. in providers.tsx
gsap.config({
  force3D: "auto",   // let GSAP decide per animation
  autoSleep: 60,     // 1s idle → pause RAF loop to save battery
});
```

- Reduce stagger count on mobile via `gsap.matchMedia()` to limit batch sizes
- Disable parallax/scrub on low-end devices via `prefers-reduced-motion`
- `force3D: false` when animating many scroll-list items — too many GPU layers on mobile causes stutter
- Cap to 30fps on battery-critical paths: `gsap.ticker.fps(30)`

### `prefers-reduced-motion` via `gsap.matchMedia()`

```typescript
const mm = gsap.matchMedia();

mm.add("(prefers-reduced-motion: no-preference)", () => {
  gsap.to(".hero", { x: 200, duration: 0.8, ease: "power3.out" });
  gsap.to(".card", { y: -20, stagger: 0.05, duration: 0.5 });
});

mm.add("(prefers-reduced-motion: reduce)", () => {
  // Instant state change, no motion
  gsap.set(".hero", { x: 200 });
  gsap.set(".card", { y: -20 });
});
```

## INP and Core Web Vitals

INP (Interaction to Next Paint) replaced FID as a Core Web Vital in March 2024. It measures the time from user interaction (tap, click, key) to the next painted frame. **Target: < 200 ms.**

GSAP animations directly affect INP by competing for main-thread time. Key connection points:

- **transform + opacity → GPU compositor → main thread freed.** This is the single most important INP protection in a GSAP codebase. When GSAP animates `x`/`y`/`opacity`, the browser offloads composite work to the GPU and the main thread remains available for input handling.
- **`scrub: true` on heavy props saturates the main thread** — every scroll event triggers a recalculation. Reserve scrubbed ScrollTriggers for transform/opacity only; never scrub layout properties.
- **Avoid long-running `onUpdate`/`onComplete` callbacks.** Heavy JS inside tween callbacks blocks the main thread during the same frame as a user interaction.
- **INP on mobile is tighter:** mobile CPUs are slower; 200 ms that passes on desktop can easily fail on mid-range Android. Test with DevTools CPU throttle (4×) before shipping animated interactions.

For deeper INP guidance, see the **core-web-vitals** skill. For CryptoDuels specifically, pay attention to button/tap handlers that trigger animations — the animation should not delay the response visual by more than one frame.

## `easeReverse` — Reusable Toggle Animations (GSAP 3.15)

Build one timeline for open + close instead of two separate ones. `easeReverse` makes the reverse motion feel intentional rather than mechanically mirrored.

```typescript
// One timeline, open + close — no second tween needed
const tl = gsap.timeline({ paused: true, defaults: { ease: "back.out(1.7)", easeReverse: "sine.in" } });
tl.to(".modal", { scale: 1, opacity: 1 });

openBtn.addEventListener("click", () => tl.timeScale(1).play());
closeBtn.addEventListener("click", () => tl.timeScale(1.5).reverse()); // faster close = snappier UX
```

**`yoyoEase` is deprecated as of 3.15.0** — use `easeReverse` instead. Backwards-compatible: GSAP internally maps `yoyoEase` to `easeReverse` when it encounters old code. Source: [GSAP 3.15 release blog](https://gsap.com/blog/3-15/).

## Best Practices Summary

- ✅ Animate **transform** and **opacity**; use **will-change** only on actively animating elements.
- ✅ Configure `gsap.config({ autoSleep, force3D })` once at app init.
- ✅ Use `gsap.ticker.lagSmoothing(0)` when integrating smooth-scroll libraries.
- ✅ Use **stagger** instead of many separate tweens with manual delays.
- ✅ Use **gsap.quickTo()** for frequently updated properties (e.g. mouse followers).
- ✅ Always use `useGSAP({ scope: ref })` in React — even with React 19 Compiler active.
- ✅ Clean up ticker listeners with `gsap.ticker.remove(fn)`.
- ✅ Support `prefers-reduced-motion` via `gsap.matchMedia()`.
- ✅ Use `gsap.ticker.deltaRatio(60)` in custom per-frame loops for frame-rate-independent math.
- ✅ Use `easeReverse` for toggleable UIs; one timeline instead of two.
- ✅ Use `ScrollTrigger.batch()` for lists of 10+ animated elements.
- ✅ Animate only transform/opacity under `scrub` — never layout props.

## Do Not

- ❌ Animate **width**/**height**/**top**/**left** for movement when **x**/**y**/**scale** achieve the same look.
- ❌ Set **will-change** or **force3D: true** on every element "just in case" — excessive GPU layers consume VRAM and stutter on mobile.
- ❌ Create hundreds of overlapping tweens or ScrollTriggers without testing on low-end devices.
- ❌ Ignore cleanup; stray tweens and ticker listeners keep running and hurt performance.
- ❌ Assume the React Compiler handles GSAP cleanup — it doesn't.
- ❌ Use `gsap.ticker.lagSmoothing()` while using scroll-synced libraries without first calling `lagSmoothing(0)`.
- ❌ Use `scrub: true` on layout-heavy properties — saturates the main thread and degrades INP.
- ❌ Use `yoyoEase` (deprecated 3.15) — use `easeReverse` instead.
- ❌ Run heavy JS inside `onUpdate`/`onComplete` callbacks on interaction-triggered animations — blocks the main thread and spikes INP.
