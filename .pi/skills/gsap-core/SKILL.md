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
  version: "3.15.1"
  last_verified: "2026-11-05"
  filePattern:
    - "**/gsap*"
    - "**/animation*"
    - "**/scroll*"
  bashPattern:
    - "gsap"
    - "greensock"
  priority: 65
references:
      - "references/rules.yaml"
---

> Actualizado 2026-11-05: gsap **3.15.1** es el latest estable (no existe 3.16) [verified] https://registry.npmjs.org/gsap; `@gsap/react` **2.1.2** estable [verified] https://registry.npmjs.org/@gsap/react. Proyecto: `gsap ^3.15.0`, `@gsap/react ^2.1.2`. `yoyoEase` queda deprecado a favor de `easeReverse` [verified] https://gsap.com/blog/3-15/. 3.15.1 corrige el ticker que omitia frames agrupados en menos de 4ms (pantallas de alta tasa) [verified] https://github.com/greensock/GSAP/tags.

# GSAP Core API Reference

## CryptoDuels Animation Boundary

| Layer | Tool | Where |
|---|---|---|
| Landing page / marketing scrolltelling | **GSAP** | `apps/web/src/app/(marketing)/` |
| In-game UI (coin flip, dice, matchmaking, duel results) | **Framer Motion** | `apps/web/src/domains/` |

**NEVER** mix GSAP and Framer Motion in the same component tree — they both manipulate transforms and will conflict.

Install: `pnpm add gsap @gsap/react`

All plugins (SplitText, MorphSVG, DrawSVG, Flip, etc.) are **100% free since Webflow acquired GreenSock on 2024-10-15**. The private npm registry was retired on 2025-06-01. Install everything from the public registry — no tokens or Club membership required.

```bash
pnpm add gsap @gsap/react
```

---

## Core Tween Methods

Four primary methods:

- `gsap.to()` — animates from current state to target values
- `gsap.from()` — animates from specified values to current state (entrances)
- `gsap.fromTo()` — explicit start and end; reads no current values
- `gsap.set()` — instant application (zero duration)

All properties in the `vars` object use **camelCase** (e.g. `backgroundColor`, `rotationX`).

```javascript
gsap.from(".hero-title", { y: 40, autoAlpha: 0, duration: 0.8, ease: "power3.out" });
gsap.fromTo(".badge", { scale: 0, rotation: -90 }, { scale: 1, rotation: 0, duration: 0.5, ease: "back.out(1.7)" });
```

> Multiple tweens on same target with `from()` → set `immediateRender: false` on later ones to prevent the first from overriding initial values.

---

## Essential vars

| Property | Notes |
|---|---|
| `duration` | Seconds; default is 0.5 |
| `delay` | Seconds before start |
| `ease` | `"power2.out"`, `"back.out(1.7)"`, `"none"` |
| `easeReverse` | Different ease for reverse playback (3.15+) |
| `stagger` | Number or object: `{ amount: 0.3, from: "center" }` |
| `repeat` | Count or `-1` for infinite |
| `yoyo` | Alternates direction with repeat |
| `overwrite` | `false`, `true`, or `"auto"` |
| `immediateRender` | Default `true` for `from()`, `false` for `fromTo()` |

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

**`autoAlpha`** — at zero it also sets `visibility: hidden`, preventing invisible elements from blocking interactions.

---

## Timelines

Tweens are appended sequentially by default:

```javascript
const tl = gsap.timeline({ defaults: { duration: 0.5, ease: "power2.out" } });
tl.to(".a", { x: 100 }).to(".b", { y: 50 });
```

### Position Parameter

| Syntax | Meaning |
|---|---|
| `0` | Absolute time |
| `"+=0.5"` | 0.5s after previous end |
| `"-=0.2"` | 0.2s before previous end |
| `"<"` | Same start as previous |

### Playback Controls

`play()`, `pause()`, `resume()`, `reverse()`, `restart()`, `seek(2)`, `time(2)`, `progress(0.5)`, `kill()`

> `resume()` continues without changing direction; `play()` always goes forward.

### `easeReverse` — directional easing (3.15+)

Replaces deprecated `yoyoEase`. Two modes:

```javascript
// Mode 1: true → same ease adapted for reverse direction
gsap.to(".modal", {
  y: -20,
  duration: 0.4,
  yoyo: true,
  ease: "power2.out",
  easeReverse: true,  // uses power2.in for reverse (auto-adapted)
});

// Mode 2: string → completely different ease for reverse
gsap.to(".result-reveal", {
  scale: 1.2,
  duration: 0.5,
  yoyo: true,
  ease: "back.out(1.7)",
  easeReverse: "sine.in",  // different ease for reverse direction
});
```

Cascade from timeline defaults:

```javascript
const tl = gsap.timeline({
  defaults: { ease: "power2.out", easeReverse: "power1.in" },
});
// All tweens inherit easeReverse unless overridden
tl.to(".a", { x: 100 }).to(".b", { x: 100, easeReverse: "none" });
```

```javascript
tl.timeScale(0.5); // slow-motion; tl.timeScale(2) double speed
```

---

## gsap.context() — Scoped Cleanup

`gsap.context()` scopes all animations created inside it, reverts with `.revert()`.

```javascript
let ctx = gsap.context(() => {
  gsap.to(".hero", { y: -20, duration: 1 });
}, containerRef); // second arg scopes selector text

// On unmount:
ctx.revert();
```

### React — `useGSAP` hook (`@gsap/react`)

```tsx
import { useRef } from "react";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";

// Register ONCE at module scope
gsap.registerPlugin(useGSAP);

function HeroSection() {
  const container = useRef(null);

  useGSAP(() => {
    gsap.from(".hero-title", { y: 60, autoAlpha: 0, duration: 1 });
  }, { scope: container });

  return <section ref={container}><h1 className="hero-title">…</h1></section>;
}
```

### `contextSafe()` — event handler animations

```tsx
const { contextSafe } = useGSAP({ scope: container });
const handleClick = contextSafe(() => {
  gsap.to(".panel", { x: 200 }); // cleaned up on unmount
});
```

### `revertOnUpdate` — re-run on dependency change

```tsx
useGSAP(() => {
  tl.to(".badge", { scale: 1, rotation: 0, duration: 0.5 });
}, { scope: container, revertOnUpdate: true });
```

---

## High-Performance Helpers

`quickTo` and `quickSetter` (3.11+) mutate the render engine directly — no tween creation overhead:

```javascript
const setX = gsap.quickTo(".box", "x", { duration: 0.3, ease: "power3.out" });
// In scroll/mousemove handler — no tween creation overhead
window.addEventListener("mousemove", (e) => setX(e.clientX));
```

> Use when callback fires >10 times per frame. For less frequent calls, regular tweens are fine.

---

## CSS Custom Properties

Animate CSS variables directly (all modern browsers):

```javascript
gsap.to(":root", { "--accent-glow": 1, duration: 1.2, ease: "power2.out" });
gsap.to(".box", { width: "var(--target-width)", duration: 1 }); // 3.13+
```

### Tailwind v4 integration

```css
/* globals.css */
:root { --glow-opacity: 0; }
.hero-glow { box-shadow: 0 0 80px rgba(99,102,241, var(--glow-opacity)); }
```

```javascript
gsap.to(":root", { "--glow-opacity": 0.6, duration: 1.5, yoyo: true, repeat: -1 });
```

---

## SSR Safety (Next.js App Router)

```tsx
// ✅ Mandatory client-only file
"use client";

import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useGSAP } from "@gsap/react";

// ✅ Register plugins at module scope
gsap.registerPlugin(useGSAP, ScrollTrigger);

// ✅ All GSAP calls inside useGSAP — never at module top-level
```

### Next.js 16 considerations

- GSAP animations in layouts persist across client-side route transitions → use `useGSAP{ revertOnUpdate: true }` or cleanup
- `ScrollTrigger.refresh()` after dynamic content mounts (fonts loaded, data fetched). Wrap in `setTimeout(100)` if mount is delayed
- Keep GSAP code in `"use client"` files in `apps/web/src/app/(marketing)/` route group

---

## SplitText (3.13+ — rewritten, 50% smaller)

All plugins are 100% free since the Webflow acquisition.

```tsx
import { SplitText } from "gsap/SplitText";
gsap.registerPlugin(SplitText);

const split = SplitText.create(".hero-title", {
  type: "words, chars",
  autoSplit: true,          // auto-resplit on resize (3.13+)
  onSplit: (self) => {
    gsap.from(self.chars, { y: 100, autoAlpha: 0, stagger: 0.05, duration: 0.8 });
  },
  onRevert: (self) => {
    gsap.killTweensOf(self.chars);
  },
  // Accessibility (3.13+) — automatically adds aria-label / aria-hidden
});

split.revert(); // restores original text
```

**3.13 breaking changes:**
- `position: "absolute"` removed — use CSS transforms
- `lineThreshold` removed — algorithm handles lines automatically
- Function-based `specialChars` removed — use an array

---

## Responsive & Accessibility — `gsap.matchMedia()`

Automatically reverted when query stops matching:

```tsx
const mm = gsap.matchMedia();

mm.add({
  isDesktop: "(min-width: 800px)",
  reduceMotion: "(prefers-reduced-motion: reduce)",
}, (context) => {
  const { isDesktop, reduceMotion } = context.conditions!;
  gsap.to(".hero", {
    rotation: isDesktop ? 360 : 0,
    duration: reduceMotion ? 0 : 1.5,
  });
});

// On unmount:
mm.revert();
```

---

## Function-Based Values & Relative Values

```javascript
// Function-based (per-target)
gsap.to(".item", { x: (i, target, targets) => i * 50, stagger: 0.1 });

// Relative
gsap.to(".box", { x: "+=20" });   // add 20px
gsap.to(".box", { x: "*=2" });    // multiply by 2
```

`"@gsap/react": "^2.1.2"` has zero direct dependencies and peer-dep on `react >= 17` / `gsap ^3.12.5`. No breaking changes since 2.1.2. Compatible with React 19.2 and Next.js 16.2.

> Last verified against npm registry (gsap 3.15.0 latest) and GitHub tags: 2026-10-12. No breaking changes post-3.15.0. All delta claims confirmed.
> Sources: https://registry.npmjs.org/-/package/gsap/dist-tags · https://api.github.com/repos/greensock/GSAP/tags · https://webflow.com/blog/gsap-becomes-free

---

## Key Rules

✅ Use transform aliases (`x`, `y`, `scale`, `rotation`) — never layout properties (`top`, `width`, `margin`)
✅ Use `autoAlpha` for fade in/out instead of raw `opacity`
✅ Register plugins at module scope (`"use client"` file), not inside hooks
✅ Always clean up with `ctx.revert()` / `mm.revert()` / `useGSAP` (auto)
✅ Use `contextSafe()` for animations in event handlers inside `useGSAP`
✅ Use `revertOnUpdate: true` when animation depends on changing props
✅ Use `easeReverse` instead of deprecated `yoyoEase` (3.15+)
✅ Use `quickTo` / `quickSetter` for high-frequency callbacks (scroll, mousemove)
✅ `duration: 0` when `prefers-reduced-motion` is active
✅ Call `ScrollTrigger.refresh()` after dynamic content mounts

❌ Don't stack multiple `from()` tweens on the same property without `immediateRender: false` on later ones
❌ Don't mix GSAP and Framer Motion in the same component tree
❌ Don't nest timelines that contain a ScrollTrigger
❌ Don't create tweens in render body — always inside `useGSAP` or `contextSafe`

---

## Extended Easing

For detailed easing info (CustomEase paths, CustomWiggle, CustomBounce, all preset families with SVG): see `references/gsap-easing.mdx`.

## Related Skills

- `gsap-scrolltrigger` — ScrollTrigger plugin, scroll-linked animations, pinning
- `gsap-plugins` — SplitText, MorphSVG, DrawSVG, Flip (all free since 2024-10-15)
- `gsap-react` — advanced React patterns, server component boundaries
- `gsap-utils` — clamp, mapRange, snap, distribute, pipe (math helpers)
- `gsap-performance` — performance optimization, will-change, quickTo
