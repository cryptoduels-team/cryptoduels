---
name: gsap-core
description: >-
  GSAP core animation engine — tweens, timelines, easing, stagger, context cleanup, CSS variable animation, SSR safety.
  In CryptoDuels: GSAP for landing page scrolltelling ONLY (Framer Motion for in-game UI).
  Triggers: gsap.to, gsap.from, gsap.timeline, gsap.context, tween, stagger, easing, ScrollTrigger setup.
trigger: "cuando uses GSAP tweens, timelines, o animaciones scroll en la landing page"
scope: frontend
auto_invoke:
  - "animar con GSAP"
  - "timeline GSAP"
  - "gsap.to, gsap.from, gsap.fromTo"
  - "landing page animation"
allowed-tools: Read, Edit, Write, Glob, Grep, Bash
metadata:
  version: "3.15.0"
  filePattern:
    - "**/gsap*"
    - "**/animation*"
    - "**/scroll*"
  bashPattern:
    - "gsap"
    - "greensock"
  priority: 65
---

# GSAP Core API Reference

## CryptoDuels Animation Boundary

| Layer | Tool | Where |
|---|---|---|
| Landing page / marketing scrolltelling | **GSAP** | `apps/web/app/(marketing)/` |
| In-game UI (coin flip, dice, matchmaking, duel results) | **Framer Motion** | `apps/web/app/(game)/` |

**NEVER** mix GSAP and Framer Motion in the same component tree — they both manipulate transforms and will conflict.

Install: `pnpm add gsap@3.15.0 @gsap/react@2.1.2`

All plugins (SplitText, MorphSVG, DrawSVG, etc.) are **100% free**. Timeline:
- **Oct 2024** — Webflow acquires GreenSock.
- **Apr 29, 2025** — GSAP 3.13 ships; all bonus plugins added to the public npm package. Club GSAP deprecated.
- **Jun 1, 2025** — Private npm registry retired. Only `gsap` (public) from this date.

No tokens or Club membership required. Install everything from the public registry.

```bash
pnpm add gsap@3.15.0 @gsap/react@2.1.2
```

---

## Core Tween Methods

Four primary methods drive GSAP animations:

- `gsap.to()` — animates from current state to target values
- `gsap.from()` — animates from specified values to current state (great for entrances)
- `gsap.fromTo()` — explicit start and end; reads no current values
- `gsap.set()` — instant application (zero duration)

All properties in the `vars` object use **camelCase** (e.g. `backgroundColor`, `rotationX`).

```javascript
// Entrance animation
gsap.from(".hero-title", { y: 40, autoAlpha: 0, duration: 0.8, ease: "power3.out" });

// Explicit start and end (multiple tweens on same target → set immediateRender: false on later ones)
gsap.fromTo(
  ".badge",
  { scale: 0, rotation: -90 },
  { scale: 1, rotation: 0, duration: 0.5, ease: "back.out(1.7)" }
);

// Store and control
const tween = gsap.to(".box", { x: 300, duration: 2, repeat: -1, yoyo: true });
tween.pause();
tween.play();
tween.reverse();
tween.progress(0.5);
tween.kill();
```

---

## Essential vars

| Property | Notes |
|---|---|
| `duration` | Seconds; default is 0.5 |
| `delay` | Seconds before start |
| `ease` | String like `"power2.out"`, `"back.out(1.7)"`, `"none"` |
| `easeReverse` | Different ease for reverse playback (3.15+); replaces deprecated `yoyoEase` |
| `stagger` | Number or object: `{ amount: 0.3, from: "center" }` |
| `repeat` | Count or `-1` for infinite |
| `yoyo` | Alternates direction with repeat |
| `overwrite` | `false`, `true`, or `"auto"` |
| `onComplete` | Callback when done |

---

## Transform Aliases

Prefer these over raw CSS `transform` strings:

| GSAP | CSS Equivalent |
|---|---|
| `x`, `y`, `z` | translateX/Y/Z (px) |
| `xPercent`, `yPercent` | translateX/Y (%) |
| `scale`, `scaleX`, `scaleY` | scale |
| `rotation` | rotate (deg default) |
| `skewX`, `skewY` | skew |
| `transformOrigin` | transform-origin |

**`autoAlpha`** is preferred over `opacity` — at zero it also sets `visibility: hidden`, preventing invisible elements from blocking interactions.

---

## Timelines

Tweens are appended sequentially by default:

```javascript
const tl = gsap.timeline({ defaults: { duration: 0.5, ease: "power2.out" } });
tl.to(".a", { x: 100 })
  .to(".b", { y: 50 });
```

### Position Parameter

The third argument controls tween placement:

| Syntax | Meaning |
|---|---|
| `0` | Absolute time (0s) |
| `"+=0.5"` | 0.5s after previous end |
| `"-=0.2"` | 0.2s before previous end |
| `"<"` | Same start as previous |
| `"labelName"` | At that label |

### Labels and Nesting

```javascript
const tl = gsap.timeline();
tl.addLabel("intro", 0);
tl.to(".scene1", { opacity: 1, duration: 2 }, "intro");
tl.addLabel("outro", "+=1");

// Seek to label and play
tl.play("outro");

// Animate between two labels (useful for step-by-step reveals)
tl.tweenFromTo("intro", "outro");

// Nesting: add child timeline into master
const childTl = gsap.timeline();
childTl.to(".a", { x: 100 }).to(".b", { y: 50 });
master.add(childTl, 0);
```

### Event-triggered sequences — `paused: true` + `.play()`

```javascript
const tl = gsap.timeline({
  paused: true,
  onComplete: () => console.log("done"),
  onUpdate: () => console.log(tl.progress()),
});
tl.from(".hero", { y: -60, autoAlpha: 0 })
  .from(".cta", { scale: 0.8, autoAlpha: 0 }, "-=0.2");

button.addEventListener("click", () => tl.play());
```

### Time scale and repeat

```javascript
tl.timeScale(0.5); // half speed — slow-motion reveal
tl.timeScale(2);   // double speed

const loop = gsap.timeline({ repeat: -1, yoyo: true });
```

### Playback Controls

`play()`, `pause()`, `resume()`, `reverse()`, `restart()`, `seek(2)`, `time(2)`, `progress(0.5)`, `kill()`

> `resume()` continues without changing direction (forward or reverse). `play()` always goes forward.

---

## gsap.context() — Scoped Cleanup

`gsap.context()` scopes all animations and ScrollTriggers created inside it to a container, then reverts them all with a single `.revert()` call.

### Vanilla cleanup pattern

```javascript
let ctx = gsap.context(() => {
  gsap.to(".hero", { y: -20, duration: 1 });
  gsap.to(".card", { autoAlpha: 1, stagger: 0.1 });
}, containerRef); // second arg scopes selector text

// On unmount / teardown:
ctx.revert();
```

### React — `useGSAP` hook (`@gsap/react`)

`useGSAP` wraps `gsap.context()` and auto-reverts on unmount:

```javascript
import { useRef } from "react";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";

gsap.registerPlugin(useGSAP); // once, at module scope

function HeroSection() {
  const container = useRef(null);

  useGSAP(() => {
    // selector text is scoped to container — safe
    gsap.from(".hero-title", { y: 60, autoAlpha: 0, duration: 1 });
  }, { scope: container });

  return <section ref={container}><h1 className="hero-title">…</h1></section>;
}
```

### `contextSafe()` — animations in event handlers

Animations created outside the `useGSAP` callback (event handlers, timeouts) must be wrapped:

```javascript
const { contextSafe } = useGSAP({ scope: container });

const handleClick = contextSafe(() => {
  gsap.to(".panel", { x: 200 }); // will be cleaned up on unmount
});
```

---

## CSS Custom Properties

GSAP can animate CSS variables directly (all modern browsers):

```javascript
// Animate the variable VALUE (numeric interpolation)
gsap.to(":root", { "--accent-glow": 1, duration: 1.2, ease: "power2.out" });

// Or on a specific element
gsap.to(".hero", { "--progress": 100, duration: 2 });
```

**3.13+: Animate a CSS property TO a CSS variable** (distinct from animating the variable itself):

```javascript
// Transition color to whatever --my-color holds at that moment
gsap.to(".target", { color: "var(--my-color)", duration: 0.6 });
```

### Tailwind v4 integration

Tailwind v4 exposes design tokens as CSS custom properties (`--color-*`, `--spacing-*`). You can animate these directly for glow/pulse effects on the landing page:

```css
/* globals.css */
:root { --glow-opacity: 0; }
.hero-glow { box-shadow: 0 0 80px rgba(99,102,241, var(--glow-opacity)); }
```

```javascript
// Animate the CSS variable — Tailwind utility re-reads it automatically
gsap.to(":root", { "--glow-opacity": 0.6, duration: 1.5, yoyo: true, repeat: -1 });
```

---

## SSR Safety (Next.js App Router)

GSAP touches the DOM — it must never run on the server.

```javascript
// ✅ Mark the file as client-only
"use client";

import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

// ✅ Register plugins at module scope (not inside hooks)
gsap.registerPlugin(ScrollTrigger);

// ✅ All GSAP calls inside useGSAP / useEffect — never at module top-level
```

If you share a module between server and client components, guard with:

```javascript
if (typeof window !== "undefined") {
  gsap.registerPlugin(ScrollTrigger);
}
```

### 3.15 bug fixes (relevant to React)

- **ScrollTrigger snap + gsap.context/useGSAP**: Tweens created inside `onStart`/`onComplete` of a ScrollTrigger `snap` callback are now properly associated with the enclosing `gsap.context()` and cleaned up on unmount. Was silently leaking before 3.15.
- **SplitText inside iframes**: Fixed failure to split when the element was inside an `<iframe>`.

---

## React Compiler Compatibility

CryptoDuels has React Compiler active (`no useMemo/useCallback` rule). `useGSAP` wraps `useLayoutEffect`/`useEffect` internally — the Compiler's automatic dep-rewriting can cause it to fire unexpectedly or not at all.

**Symptom**: animations duplicate, don't run, or stagger at wrong intervals after enabling the Compiler.

**Escape hatch — `"use no memo"`**:

```javascript
"use client";

function HeroSection() {
  "use no memo"; // ← opts this component out of React Compiler optimization

  const container = useRef(null);
  useGSAP(() => {
    gsap.from(".hero-title", { y: 60, autoAlpha: 0, duration: 1 });
  }, { scope: container });

  return <section ref={container}><h1 className="hero-title">…</h1></section>;
}
```

> `"use no memo"` is a **temporary escape hatch**, not a permanent directive. Diagnose the root cause and remove it once the component is stable with the Compiler.

The Compiler normally **skips** components it can't safely optimize, so most `useGSAP` components should work without the directive. Only add it when you observe real misbehavior.

---

## Easing

```javascript
ease: "power1.out"          // gentle default
ease: "power3.inOut"        // stronger curve
ease: "back.out(1.7)"       // overshoot
ease: "elastic.out(1, 0.3)"
ease: "none"                // linear
```

Built-in families: `power1–4`, `back`, `bounce`, `circ`, `elastic`, `expo`, `sine` — each with `.in`, `.out`, `.inOut` variants.

### easeReverse (3.15+)

Define a different ease for reverse playback — useful for landing-page reveals that bounce in and ease out smoothly. Works even mid-tween if the user changes direction.

```javascript
// Option A: same ease adapted for reverse (true = mirror)
gsap.to(".box", { x: 300, ease: "expo.out", easeReverse: true });

// Option B: completely different ease for reverse
gsap.to(".card", {
  y: -40,
  duration: 0.8,
  ease: "back.out(1.7)",
  easeReverse: "power2.in", // plays this ease when going backwards
  repeat: -1,
  yoyo: true,
});
```

Also works in timeline `defaults` — cascades to all child tweens:

```javascript
const tl = gsap.timeline({ defaults: { ease: "back.out", easeReverse: "expo.in" } });
tl.to(".hero", { y: -100 }).to(".cta", { scale: 1 });
tl.reverse(); // each child uses expo.in going back
```

> `yoyoEase` is deprecated. Use `easeReverse` instead from 3.15+.

### CustomEase

For landing-page signature curves, define a reusable ease from an SVG path string (use the [GSAP Ease Visualizer](https://gsap.com/docs/v3/Eases/CustomEase)):

```javascript
import { CustomEase } from "gsap/CustomEase";
gsap.registerPlugin(CustomEase);

CustomEase.create("heroEntrance", "M0,0 C0.25,0.46 0.45,0.94 1,1");

gsap.from(".hero-title", { y: 60, autoAlpha: 0, duration: 1.2, ease: "heroEntrance" });
```

---

## Stagger

```javascript
gsap.to(".card", { y: -20, stagger: 0.1 });

// Advanced:
gsap.to(".card", { y: -20, stagger: { amount: 0.4, from: "center" } });
```

`from` options: `"random"`, `"start"`, `"center"`, `"end"`, `"edges"`, or an index.

---

## Responsive & Accessibility — `gsap.matchMedia()`

Animations inside a `matchMedia` handler are **automatically reverted** when the query stops matching:

```javascript
const mm = gsap.matchMedia();

mm.add(
  {
    isDesktop: "(min-width: 800px)",
    reduceMotion: "(prefers-reduced-motion: reduce)",
  },
  (context) => {
    const { isDesktop, reduceMotion } = context.conditions;
    gsap.to(".hero", {
      rotation: isDesktop ? 360 : 0,
      duration: reduceMotion ? 0 : 1.5,
    });
  }
);

// On component unmount:
mm.revert();
```

Setting `duration: 0` when `reduceMotion` is true is the required accessibility pattern.

---

## Project Defaults

```javascript
gsap.defaults({ duration: 0.6, ease: "power2.out" });
```

---

## Function-Based Values

```javascript
gsap.to(".item", {
  x: (i, target, targetsArray) => i * 50,
  stagger: 0.1,
});
```

---

## Relative Values

```javascript
gsap.to(".box", { x: "+=20" });  // add 20px
gsap.to(".box", { x: "-=20" });  // subtract 20px
gsap.to(".box", { x: "*=2"  });  // multiply by 2
```

---

## Key Rules

✅ Use transform aliases (`x`, `y`, `scale`, `rotation`) — never layout properties (`top`, `width`, `margin`)
✅ Use `autoAlpha` for fade in/out instead of raw `opacity`
✅ Register plugins at module scope (`"use client"` file), not inside hooks
✅ Always clean up with `ctx.revert()` / `mm.revert()` / `useGSAP` (auto)
✅ Use `contextSafe()` for animations in event handlers inside `useGSAP`
✅ Use timelines for sequencing; position parameter instead of chaining `delay`
✅ `duration: 0` when `prefers-reduced-motion` is active
✅ Use `easeReverse` instead of deprecated `yoyoEase` (3.15+)

❌ Don't stack multiple `from()` tweens on the same property without `immediateRender: false` on later ones
❌ Don't combine `svgOrigin` and `transformOrigin` on the same SVG element
❌ Don't mix GSAP and Framer Motion in the same component tree
❌ Don't nest timelines that contain a ScrollTrigger

---

## Plugin Version Notes

| Plugin | Notable changes |
|---|---|
| **SplitText 3.13** | Complete rewrite: aria accessibility, responsive `autoSplit`, `deepSlice`, masking. **Breaking**: `position:"absolute"` removed, class-name counters reset per element, `lineThreshold` removed. See `references/gsap-splittext-3-13.md`. |
| **MorphSVG 3.14** | New `smooth` option (numeric or `"auto"`) and `curveMode: true` for smoother morphs. See `gsap-plugins` skill. |

---

## Related Skills

- `gsap-scrolltrigger` — ScrollTrigger plugin, scroll-linked animations, pinning
- `gsap-plugins` — SplitText, MorphSVG, DrawSVG, Flip (all free since Apr 2025)
- `gsap-react` — advanced React patterns, server component boundaries
