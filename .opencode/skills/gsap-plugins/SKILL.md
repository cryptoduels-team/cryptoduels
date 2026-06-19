---
name: gsap-plugins
description: >-
  GSAP plugin catalog Ã¢â‚¬â€ ScrollToPlugin, Flip, SplitText, ScrambleText, Draggable, Observer,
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
  lastRefresh: "2026-06-17"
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

Since v3.12 (Webflow acquisition 2024-10-15), ALL GSAP plugins are MIT-licensed Ã¢â‚¬â€ no Club GSAP / "bonus member" subscription needed.
Private npm registry retired 2025-06-01. Everything ships in the public `gsap` npm package.
Standard license effective 2025-04-30 covers commercial use for all plugins.

- Install: `pnpm add gsap` Ã¢â‚¬â€ includes all plugins
- Import individually: `import { SplitText } from 'gsap/SplitText'`
- Import all at once: `import { gsap, SplitText, Flip } from 'gsap/all'`
- Register once at module scope: `gsap.registerPlugin(SplitText)`

---

## CryptoDuels Plugin Relevance

| Plugin | CryptoDuels Use | Where |
|--------|----------------|-------|
| ScrambleText | Wallet address reveals, tx hash display | Landing hero, duel results |
| SplitText | Headline animations on landing page | Landing hero, CTA |
| Flip | State transitions (matchmaking found Ã¢â€ â€™ duel) | Lobby Ã¢â€ â€™ matchmaking flow |
| Observer | Swipe detection for mobile game interactions | Game screens (future) |
| ScrollToPlugin | Smooth scroll to sections on landing | Landing nav links |
| MotionPath | Thumbnail flow animations, path-based movement | Landing (future) |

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
Momentum-style smooth scroll built on ScrollTrigger. Uses native scrolling Ã¢â‚¬â€ no fake scrollbars.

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

Pausing for modals: `smoother.paused(true)` Ã¢â‚¬â€ halts all scroll until `paused(false)`.

> Note: `normalizeScroll: true` cannot prevent iOS Safari address bar hide/show in portrait Ã¢â‚¬â€ Apple blocks that.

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
| `absolute` | `true` or selector Ã¢â‚¬â€ sets targets to `position:absolute` during flip. Solves flex/grid layout issues |
| `absoluteOnLeave` | Sets leaving elements to `position:absolute` so they can animate out before `display:none` |
| `nested` | Prevents compounding offsets when container AND children are both flipped |
| `stagger` | Staggers each target's animation; non-animating elements can be pruned via `pruneToFit` |
| `onEnter(els)` | Called with elements not present in the captured state (new items) |
| `onLeave(els)` | Called with elements that will be hidden (`display:none`) in the new state |
| `pruneToFit` | Removes unchanged targets from animation to improve stagger intuitiveness and performance |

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
// After render Ã¢â‚¬â€ run inside useGSAP or useLayoutEffect:
Flip.from(state, { duration: 0.6, ease: 'power2.inOut', stagger: 0.05 });
```

- Must use `useGSAP` or `gsap.context()` for cleanup
- `Flip.from()` does NOT auto-revert Ã¢â‚¬â€ kill tweens in `context.revert()` or `useGSAP` return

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
| `edgeResistance` | 0Ã¢â‚¬â€œ1 resistance at bounds |
| `hitTest` | Element or function to test collision against |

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
  type: "wheel,touch,scroll,pointer", // comma-delimited event types
  onUp: () => {},
  onDown: () => {},
  tolerance: 10
});
```

| Option | Description |
|--------|-------------|
| `target` | Element or selector to listen on |
| `type` | `"wheel,touch,scroll,pointer"` Ã¢â‚¬â€ which events to normalize |
| `onUp/onDown` | Fired when swipe detected |
| `onLeft/onRight` | Fired when horizontal swipe detected |
| `tolerance` | Minimum movement (px) before onUp/onDown fire |
| `dragMinThreshold` | Min drag distance before drag fires (prevents click interference) |

---

## Text Plugins

### SplitText (completely rewritten in v3.13)
Splits text into chars, words, or lines for per-unit animation. Rewrite in 3.13 is **half the size** and adds 14+ new features. `SplitText.create()` is the recommended API (vs `new SplitText()`).

```javascript
gsap.registerPlugin(SplitText);
const split = SplitText.create(".heading", { type: "words, chars" });
gsap.from(split.chars, { opacity: 0, y: 20, stagger: 0.03, duration: 0.4 });
```

**Mask reveal** (overflow clip wrapper Ã¢â‚¬â€ no extra CSS needed):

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
| `type` | `"chars"`, `"words"`, `"lines"` (comma-separated) |
| `mask` | `"lines"`, `"words"`, or `"chars"` Ã¢â‚¬â€ overflow:clip wrappers for mask reveals |
| `autoSplit` | Re-splits on font load or container resize (debounced 200ms). Animations MUST be in `onSplit()` |
| `onSplit(self)` | Called on each split/re-split. Return animation for auto-cleanup on re-split |
| `onRevert(self)` | Called after revert (v3.14+) Ã¢â‚¬â€ useful for cleanup |
| `aria` | `"auto"` (default Ã¢â‚¬â€ adds aria-label + aria-hidden), `"hidden"`, or `"none"` |
| `deepSlice` | Handles nested elements spanning multiple lines (default `true`). Set `false` if CSS selectors break |
| `smartWrap` | Prevents mid-word line breaks when splitting chars only |
| `ignore` | Selector/element(s) to skip splitting |
| `propIndex` | Adds CSS `--index` variable to each split element for CSS-driven stagger |
| `wordDelimiter` | Custom RegExp or string for word boundaries (v3.14+) |
| `linesClass` | Class added to line wrapper elements |

**Methods:**
- `split.revert()` Ã¢â‚¬â€ restores original DOM (v3.13+)
- `split.kill()` Ã¢â‚¬â€ stops autoSplit behavior (v3.14+)
- `split.split()` Ã¢â‚¬â€ manually re-splits (v3.13+)

> **Breaking change (3.13):** `position: "absolute"` removed. Class increment resets per-element, not globally across all targets.

> **Custom fonts:** use `autoSplit: true` or wait for `document.fonts.ready` before splitting.

> SplitText can be used standalone (without GSAP core) since v3.13.

### ScrambleText
Reveals text with a glitch/scramble effect.

```javascript
gsap.to(".text", {
  duration: 1,
  scrambleText: { text: "New message", chars: "01", revealDelay: 0.5 }
});
```

| Option | Description |
|--------|-------------|
| `text` | Target text (or `"{original}"` to reveal original) |
| `chars` | Character set: `"upperCase"`, `"lowerCase"`, `"upperAndLowerCase"`, or custom string |
| `tweenLength` | Tween character count if lengths differ (default `true`) |
| `revealDelay` | Seconds to wait before reveal begins |
| `speed` | Character refresh frequency (default `1`) |
| `delimiter` | Word delimiter for word-by-word reveal (default `""`) |
| `rightToLeft` | Reveal from right to left (default `false`) |
| `newClass` / `oldClass` | CSS classes for styling new/old text |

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

**`smooth` option (v3.14+):** Redistributes anchor points evenly for cleaner morphs.

```javascript
gsap.to("#shape", {
  morphSVG: {
    shape: "#target",
    smooth: "auto"  // auto-calculates point count from surface area
    // or smooth: 80 Ã¢â‚¬â€ redraws using exactly 80 evenly-spaced points
  }
});
```

> `smooth` redraws (traces) the path, so it loses some fidelity to the original anchor positions. Use `curveMode: true` for smoother bezier handle interpolation.

| Option | Description |
|--------|-------------|
| `shape` | Target: selector, element, or path string |
| `type` | `"linear"` or `"rotational"` |
| `shapeIndex` | Offsets point mapping; use `"log"` to find best value |
| `smooth` | `"auto"`, a number, or object Ã¢â‚¬â€ redistributes anchor points (3.14+) |
| `curveMode` | Interpolates bezier handle angles instead of raw x/y to reduce kinks (3.14+) |

### MotionPathPlugin
Moves elements along an SVG path.

```javascript
gsap.to(".dot", {
  duration: 2,
  motionPath: { path: "#path", align: "#path", alignOrigin: [0.5, 0.5], autoRotate: true }
});
```

| Option | Description |
|--------|-------------|
| `path` | SVG path, selector, or `{x, y}` points array |
| `align` | Element/selector to align the path to |
| `alignOrigin` | `[x, y]` origin point on the element (default `[0.5, 0.5]`) |
| `autoRotate` | Rotates element to match path angle |
| `curviness` | Bezier curve smoothness (default `1`) |
| `offset` | Distance along path to start from |
| `lookAhead` | How far ahead to look for rotation (default `1`) |

---

## Easing Plugins

| Plugin | Use Case |
|--------|----------|
| `CustomEase` | Custom cubic-bezier or SVG-path easing curves |
| `EasePack` | Extra named eases: SlowMo, RoughEase, ExpoScaleEase |
| `CustomWiggle` | Oscillating/shake easing |
| `CustomBounce` | Configurable bounce easing |

### `easeReverse` (v3.15+)
Define a different ease for reverse playback. Replaces the deprecated `yoyoEase`.

```javascript
gsap.to(".box", {
  x: 200,
  duration: 1,
  ease: "power2.out",       // forwards
  easeReverse: "power2.in",  // backwards Ã¢â‚¬â€ different feel
  yoyo: true,
  repeat: -1
});
```

- `easeReverse: true` Ã¢â‚¬â€ reuse the same ease forwards and backwards
- Works in timelines, cascades from `timeline.defaults`
- Recalculates easing from the direction-change point (works mid-tween)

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
Timeline scrubbing UI Ã¢â‚¬â€ development only, do not ship to production.

```javascript
gsap.registerPlugin(GSDevTools);
GSDevTools.create({ animation: tl });
```

---

## React Cleanup

All plugin instances must be cleaned up on unmount:

- **SplitText**: `split.revert()` restores original DOM, `split.kill()` stops autoSplit
- **Flip**: kill tweens from `Flip.from()` on unmount
- **Observer**: `.kill()` on unmount
- **Draggable**: `.kill()` on instance array on unmount

Pattern Ã¢â‚¬â€ all cleanup inside `useGSAP` return:

```tsx
useGSAP(() => {
  const split = SplitText.create('.heading', { type: 'chars' });
  gsap.from(split.chars, { opacity: 0, stagger: 0.03 });

  return () => split.revert();
}, []);
```

---

## Key Rules

- Register every plugin with `gsap.registerPlugin()` before first use
- `SplitText.create()` is the preferred API since v3.13 (vs `new SplitText()`)
- Revert SplitText on unmount Ã¢â‚¬â€ `split.revert()`, stop autoSplit Ã¢â‚¬â€ `split.kill()`
- With `autoSplit: true`, animations MUST be created inside `onSplit()` callback
- `Flip.from()` does not auto-revert — handle cleanup manually
- Pair Draggable with InertiaPlugin for throw/momentum behavior
- Kill Observer instances on unmount
- Never ship GSDevTools to production
- No "Club GSAP" / "bonus member" restrictions — all plugins MIT-free since v3.12
- `easeReverse` (v3.15+) replaces deprecated `yoyoEase` for directional easing control
- `SplitText.onRevert()` (v3.14+) for post-revert cleanup
- `SplitText.wordDelimiter` (v3.14+) for custom word boundary regex
