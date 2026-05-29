---
name: gsap-plugins
description: >-
  GSAP plugin catalog — ScrollToPlugin, Flip, SplitText, ScrambleText, Draggable, Observer,
  MorphSVG, DrawSVG, MotionPath, physics plugins. All plugins MIT-free since v3.12 (Webflow acquisition).
  CryptoDuels: ScrambleText for wallet addresses, Flip for state transitions, SplitText for headlines.
  Triggers: gsap plugin, SplitText, ScrambleText, Flip, Draggable, Observer, MorphSVG, DrawSVG.
trigger: "cuando uses plugins de GSAP como SplitText, Flip, ScrambleText, Draggable"
scope: frontend
auto_invoke:
  - "SplitText GSAP"
  - "ScrambleText"
  - "Flip animation"
  - "Draggable GSAP"
allowed-tools: Read, Edit, Write, Glob, Grep, Bash
metadata:
  version: "3.15.0"
  lastRefresh: "2026-05-22"
  filePattern:
    - "**/gsap*"
    - "**/animation*"
    - "**/landing/**"
  bashPattern:
    - "SplitText"
    - "ScrambleText"
    - "Flip"
    - "Draggable"
  priority: 60
---

# GSAP Plugins Reference

## All Plugins MIT-Free (v3.12+)

Since **v3.13 (released April 29, 2025)**, ALL GSAP plugins are free for everyone — including all previously "Club GSAP / bonus member" plugins.
Background: Webflow acquired GreenSock in October 2024; the full free release (including SplitText, MorphSVG, DrawSVG, ScrollSmoother, etc.) shipped with v3.13.
Private npm registry retired June 1, 2025. Everything ships in the public `gsap` npm package. Free ≠ open-source: the license allows free use but prohibits decompiling or creating competing products.

- Install: `pnpm add gsap` — includes all plugins
- Import individually: `import { SplitText } from 'gsap/SplitText'`
- Register once at module scope: `gsap.registerPlugin(SplitText)`

---

## CryptoDuels Plugin Relevance

| Plugin | CryptoDuels Use | Where |
|--------|----------------|-------|
| ScrambleText | Wallet address reveals, tx hash display | Landing hero, duel results |
| SplitText | Headline animations on landing page | Landing hero, CTA |
| Flip | State transitions (matchmaking found → duel) | Lobby → matchmaking flow |
| Observer | Swipe detection for mobile game interactions | Game screens (future) |
| ScrollToPlugin | Smooth scroll to sections on landing | Landing nav links |

---

## Plugin Registration

Always register plugins before use:

```javascript
import gsap from "gsap";
import { ScrollToPlugin } from "gsap/ScrollToPlugin";
import { Flip } from "gsap/Flip";
import { Draggable } from "gsap/Draggable";

gsap.registerPlugin(ScrollToPlugin, Flip, Draggable);
```

---

## Scroll Plugins

### ScrollToPlugin
Animates scroll position on window or scrollable containers.

```javascript
gsap.to(window, { duration: 1, scrollTo: { y: "#section", offsetY: 50 } });
gsap.to(container, { duration: 1, scrollTo: { x: "max" } });
```

| Option | Description |
|--------|-------------|
| `x`, `y` | Target position (number), selector, or `"max"` |
| `element` | Selector/element to scroll into view |
| `offsetX/Y` | Pixel offset from target |

### ScrollSmoother
Momentum-style smooth scroll built on ScrollTrigger. Uses native scrolling — no fake scrollbars.

Requires ScrollTrigger and this DOM structure:

```html
<div id="smooth-wrapper">
  <div id="smooth-content"><!-- all page content --></div>
</div>
```

```javascript
import { ScrollSmoother } from "gsap/ScrollSmoother";
import { ScrollTrigger } from "gsap/ScrollTrigger";
gsap.registerPlugin(ScrollTrigger, ScrollSmoother);

const smoother = ScrollSmoother.create({
  smooth: 1.5,          // seconds to "catch up" to native scroll (default 0.8)
  effects: true,        // enables data-speed / data-lag parallax on elements
  normalizeScroll: true // prevents mobile address bar resize; syncs to JS thread
});
```

Parallax via `data-speed`:

```html
<!-- Scrolls at half speed -->
<img data-speed="0.5" src="hero.webp" />

<!-- Auto-calculate parallax within overflow:hidden container -->
<div style="overflow:hidden">
  <img data-speed="auto" src="bg.webp" />
</div>
```

Programmatic parallax: `smoother.effects(".box", { lag: 0.5, speed: 1 })`

Pausing for modals: `smoother.paused(true)` — halts all scroll until `paused(false)`.

> Note: `normalizeScroll: true` cannot prevent iOS Safari address bar hide/show in portrait — Apple blocks that.

> ScrollTrigger has its own skill (`gsap-scrolltrigger`). Do not duplicate ScrollTrigger content here.

---

## DOM / UI Plugins

### Flip
Captures layout state, applies DOM changes, then animates the difference (FLIP technique).

```javascript
gsap.registerPlugin(Flip);
const state = Flip.getState(".item");
// make DOM changes (reorder, add/remove, class toggle)...
Flip.from(state, { duration: 0.5, ease: "power2.inOut" });
```

Key `Flip.from()` options:

| Option | Description |
|--------|-------------|
| `absolute` | `true` or selector — sets targets to `position:absolute` during flip. Solves flex/grid layout issues |
| `absoluteOnLeave` | Sets leaving elements to `position:absolute` so they can animate out before `display:none` |
| `nested` | Prevents compounding offsets when container AND children are both flipped |
| `stagger` | Staggers each target's animation; non-animating elements can be pruned via `pruneToFit` |
| `onEnter(els)` | Called with elements not present in the captured state (new items) |
| `onLeave(els)` | Called with elements that will be hidden (`display:none`) in the new state |
| `pruneToFit` | Removes unchanged targets from animation to improve stagger intuitiveness and performance |

**`Flip.batch()`** — for complex orchestration scenarios where multiple independent Flip animations need coordination (e.g., simultaneous grid reorders across separate containers). See [Flip docs](https://gsap.com/docs/v3/Plugins/Flip/) for the full API.

**`onEnter` / `onLeave` pattern:**

```javascript
Flip.from(state, {
  duration: 0.5,
  ease: "power1.inOut",
  absolute: true,
  nested: true,
  stagger: 0.1,
  absoluteOnLeave: true,
  onEnter: (els) => gsap.fromTo(els, { opacity: 0, scale: 0.8 }, { opacity: 1, scale: 1, duration: 0.4 }),
  onLeave: (els) => gsap.to(els, { opacity: 0, scale: 0.8, duration: 0.3 })
});
```

### Flip for React State Transitions

```tsx
// Capture before React update
const state = Flip.getState('.card');
// React state change triggers re-render...
// After render — run inside useGSAP or useLayoutEffect:
Flip.from(state, { duration: 0.6, ease: 'power2.inOut', stagger: 0.05 });
```

- Must use `useGSAP` or `gsap.context()` for cleanup
- `Flip.from()` does NOT auto-revert — kill tweens in `context.revert()` or `useGSAP` return

### Draggable
Makes elements draggable, spinnable, or throwable.

```javascript
gsap.registerPlugin(Draggable, InertiaPlugin);
Draggable.create(".box", { type: "x,y", bounds: "#container", inertia: true });
Draggable.create(".knob", { type: "rotation" });
```

| Option | Description |
|--------|-------------|
| `type` | `"x"`, `"y"`, `"x,y"`, `"rotation"`, `"scroll"` |
| `bounds` | Element, selector, or `{ minX, maxX, minY, maxY }` |
| `inertia` | Enables momentum (requires InertiaPlugin) |
| `edgeResistance` | 0–1 resistance at bounds |

### InertiaPlugin
Adds momentum/throw behavior. Also tracks velocity independently:

```javascript
InertiaPlugin.track(".box", "x");
gsap.to(obj, { inertia: { x: "auto" } }); // glides to stop
```

### Observer
Normalizes pointer/scroll input across devices for gesture detection.

```javascript
Observer.create({
  target: "#area",
  onUp: () => {},
  onDown: () => {},
  tolerance: 10
});
```

---

## Text Plugins

### SplitText (completely rewritten in v3.13)
Splits text into chars, words, or lines for per-unit animation. Rewrite in 3.13 is **half the size** and adds 14+ new features. `SplitText.create()` is the recommended API (vs `new SplitText()`).

```javascript
gsap.registerPlugin(SplitText);
const split = SplitText.create(".heading", { type: "words, chars" });
gsap.from(split.chars, { opacity: 0, y: 20, stagger: 0.03, duration: 0.4 });
```

**Mask reveal** (overflow clip wrapper — no extra CSS needed):

```javascript
SplitText.create(".heading", {
  type: "lines",
  mask: "lines",           // wraps each line with overflow:clip
  autoSplit: true,
  onSplit(self) {
    return gsap.from(self.lines, { y: "110%", autoAlpha: 0, stagger: 0.07, duration: 0.6, ease: "power3.out" });
  }
});
```

Key options:

| Option | Description |
|--------|-------------|
| `type` | `"chars"`, `"words"`, `"lines"` (comma-separated). Default: `"lines, words, chars"` — specify only what you need for performance |
| `mask` | `"lines"`, `"words"`, or `"chars"` — overflow:clip wrappers for mask reveals. **Only one type at a time** (cannot combine) |
| `autoSplit` | Re-splits on font load or container resize (debounced 200ms). Animations MUST be in `onSplit()` |
| `onSplit(self)` | Called on each split/re-split. Return animation for auto-cleanup and time-sync on re-split |
| `aria` | `"auto"` (default — adds aria-label + aria-hidden), `"hidden"`, or `"none"` |
| `deepSlice` | Handles nested elements spanning multiple lines (default `true`). Set `false` if CSS selectors break |
| `smartWrap` | Prevents mid-word line breaks when splitting chars only |
| `ignore` | Selector/element(s) to skip splitting |
| `propIndex` | Adds CSS `--index` variable to each split element for CSS-driven stagger |

**`masks` array:** when `mask` is set, the SplitText instance exposes a `.masks` array with all the overflow:clip wrapper elements. If `className` is set for lines/words/chars, the mask wrappers receive that class + `"-mask"` suffix for easy CSS targeting.

**Known bugs / gotchas:**
- `mask` can clip descenders (`g`, `j`, `y`, `p`) — increase line-height or padding on the wrapper if needed
- `mask: "words"` can cause layout shifts in Safari due to inline height handling — test on Safari early

> **Breaking change (3.13):** `position: "absolute"` removed. Class increment resets per-element, not globally across all targets.

> **Custom fonts:** use `autoSplit: true` or wait for `document.fonts.ready` before splitting.

### ScrambleText
Reveals text with a glitch/scramble effect.

```javascript
gsap.to(".text", {
  duration: 1,
  scrambleText: { text: "New message", chars: "01", revealDelay: 0.5 }
});
```

### ScrambleText for Web3

Hex characters make ScrambleText ideal for wallet address and tx hash reveals:

```tsx
// Wallet address reveal
gsap.to('.wallet-address', {
  duration: 1.5,
  scrambleText: {
    text: '0x7a3F...8b12',
    chars: '0123456789abcdef',
    speed: 0.3,
    revealDelay: 0.5,
  }
});

// Transaction hash scramble
gsap.to('.tx-hash', {
  scrambleText: {
    text: '0xe4b1c...2f8a',
    chars: '0123456789abcdefABCDEF',
    speed: 0.5,
  }
});
```

---

## SVG Plugins

### DrawSVGPlugin
Reveals/hides SVG strokes by animating dash offset. Value describes the **visible segment**.

```javascript
gsap.registerPlugin(DrawSVGPlugin);
gsap.from("#path", { duration: 1, drawSVG: 0 });
gsap.fromTo("#path", { drawSVG: "0% 0%" }, { drawSVG: "0% 100%", duration: 1 });
```

> Element must have `stroke` and `stroke-width` set, or nothing renders.

### MorphSVGPlugin
Morphs SVG shapes by animating path data. Start/end point counts need not match.

```javascript
MorphSVGPlugin.convertToPath("circle, rect, ellipse");
gsap.to("#diamond", {
  duration: 1,
  morphSVG: { shape: "#lightning", type: "rotational", shapeIndex: 2 }
});
```

**`smooth` option (added in v3.14):** Redistributes anchor points evenly for cleaner morphs when original artwork has awkward point placement.

```javascript
gsap.to("#shape", {
  morphSVG: {
    shape: "#target",
    smooth: "auto"  // auto-calculates point count from surface area
    // or smooth: 80 — redraws using exactly 80 evenly-spaced points
  }
});
```

> `smooth` redraws (traces) the path, so it loses some fidelity to the original anchor positions. Use `curveMode: true` for smoother bezier handle interpolation (experiment — can worsen some morphs).

| Option | Description |
|--------|-------------|
| `shape` | Target: selector, element, or path string |
| `type` | `"linear"` or `"rotational"` |
| `shapeIndex` | Offsets point mapping; use `"log"` to find best value |
| `smooth` | `"auto"`, a number, or object — redistributes anchor points for cleaner morphs (3.14+) |
| `curveMode` | Interpolates bezier handle angles instead of raw x/y to reduce kinks |

### MotionPathPlugin
Moves elements along an SVG path.

```javascript
gsap.to(".dot", {
  duration: 2,
  motionPath: { path: "#path", align: "#path", alignOrigin: [0.5, 0.5], autoRotate: true }
});
```

---

## Easing Plugins

| Plugin | Use Case |
|--------|----------|
| `CustomEase` | Custom cubic-bezier or SVG-path easing curves |
| `EasePack` | Extra named eases: SlowMo, RoughEase, ExpoScaleEase |
| `CustomWiggle` | Oscillating/shake easing |
| `CustomBounce` | Configurable bounce easing |

### `easeReverse` (v3.15, added April 2026)

New tween property that defines a different ease when the playhead moves in reverse. Replaces the deprecated `yoyoEase`.

```javascript
gsap.to(".box", {
  x: 300,
  ease: "expo.out",
  easeReverse: true          // reuses forward ease, adapted for reverse
});

gsap.to(".panel", {
  x: 300,
  ease: "expo.out",
  easeReverse: "sine.in"     // different ease on reverse
});
```

- Recalculates from the exact point of direction change — mid-animation interruptions handled cleanly
- Works at the timeline level via `defaults`
- Ideal for CryptoDuels: toggleable panels, duel result reveals, interruptible matchmaking transitions
- `yoyoEase` is **deprecated** — GSAP 3.15 maps it to `easeReverse` internally for backward compatibility

---

## Physics Plugins

### Physics2DPlugin
Simple projectile/gravity simulation.

```javascript
gsap.to(".ball", {
  duration: 2,
  physics2D: { velocity: 250, angle: 80, gravity: 500 }
});
```

### PhysicsPropsPlugin
Physics applied per property.

```javascript
gsap.to(".obj", {
  physicsProps: { x: { velocity: 100, end: 300 }, y: { velocity: -50, acceleration: 200 } }
});
```

---

## Development

### GSDevTools
Timeline scrubbing UI — development only, do not ship to production.

```javascript
gsap.registerPlugin(GSDevTools);
GSDevTools.create({ animation: tl });
```

---

## React Cleanup

All plugin instances must be cleaned up on unmount:

- **SplitText**: `split.revert()` restores original DOM
- **Flip**: kill tweens from `Flip.from()` on unmount
- **Observer**: `.kill()` on unmount
- **Draggable**: `.kill()` on instance array on unmount

Pattern — all cleanup inside `useGSAP` return:

```tsx
useGSAP(() => {
  const split = SplitText.create('.heading', { type: 'chars' });
  gsap.from(split.chars, { opacity: 0, stagger: 0.03 });

  return () => split.revert();
}, []);
```

---

## Version Notes

| Version | Date | Highlights |
|---------|------|-----------|
| 3.13 | Apr 29, 2025 | All plugins free; SplitText rewrite (−50% size, 14 new features); CSS vars as animation targets |
| 3.14 | 2025 | MorphSVG `smooth` option; various fixes |
| 3.15 | Apr 13, 2026 | `easeReverse` property; `yoyoEase` deprecated; SplitText iframe fix; ScrollTrigger+`gsap.context()` fix |

**Known bugfixes in 3.15:**
- SplitText fails to split elements inside an `<iframe>` — fixed in 3.15
- ScrollTrigger: GSAP objects created inside `snap.onStart`/`onComplete` within a `gsap.context()` (or React `useGSAP()`) weren't properly associated and could leak — fixed in 3.15
- TypeScript error on case-insensitive file systems when importing Draggable, Observer, or Flip — fixed in 3.15

---

## Key Rules

- Register every plugin with `gsap.registerPlugin()` before first use
- `SplitText.create()` is the preferred API since v3.13 (vs `new SplitText()`)
- Revert SplitText on unmount — `split.revert()`
- With `autoSplit: true`, animations MUST be created inside `onSplit()` callback
- `Flip.from()` does not auto-revert — handle cleanup manually
- Pair Draggable with InertiaPlugin for throw/momentum behavior
- Kill Observer instances on unmount
- Never ship GSDevTools to production
- No "Club GSAP" / "bonus member" restrictions — all plugins free since v3.13 (April 2025, Webflow)
- `yoyoEase` deprecated since v3.15 — use `easeReverse` instead
- SplitText in iframes: requires GSAP 3.15+ to work correctly
