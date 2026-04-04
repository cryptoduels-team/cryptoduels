---
name: gsap-plugins
description: >-
  GSAP plugin catalog — ScrollToPlugin, Flip, SplitText, ScrambleText, Draggable, Observer,
  MorphSVG, DrawSVG, MotionPath, physics plugins. All plugins free since v3.12.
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

## All Plugins Now Free (v3.12+)

Since v3.12 (Webflow acquisition), ALL GSAP plugins are free — no Club GSAP subscription needed.

- Install: `pnpm add gsap` includes everything
- Import individually: `import { SplitText } from 'gsap/SplitText'`
- Register once at module scope: `gsap.registerPlugin(SplitText)`

---

## CryptoDuels Plugin Relevance

| Plugin | CryptoDuels Use | Where |
|--------|----------------|-------|
| ScrambleText | Wallet address reveals, tx hash display | Landing hero, duel results |
| SplitText | Headline animations on landing page | Landing hero, CTA |
| Flip | State transitions (e.g., matchmaking found → duel) | Lobby → matchmaking flow |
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
| `x`, `y` | Target position (number) or `"max"` |
| `element` | Selector/element to scroll into view |
| `offsetX/Y` | Pixel offset from target |

### ScrollSmoother
Momentum-style smooth scroll. Requires ScrollTrigger and this DOM layout:

```html
<div id="smooth-wrapper">
  <div id="smooth-content"><!-- content --></div>
</div>
```

---

## DOM / UI Plugins

### Flip
Captures layout state, applies DOM changes, then animates between states.

```javascript
gsap.registerPlugin(Flip);
const state = Flip.getState(".item");
// make DOM changes...
Flip.from(state, { duration: 0.5, ease: "power2.inOut" });
```

### Flip for React State Transitions

```tsx
// Capture state before React update
const state = Flip.getState('.card');
// React state change happens (re-render)
// After render:
Flip.from(state, { duration: 0.6, ease: 'power2.inOut', stagger: 0.05 });
```

- MUST use with `useGSAP` or `gsap.context()` for cleanup
- `Flip.from()` does NOT auto-revert — handle cleanup in `useGSAP` return or `context.revert()`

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

### SplitText
Splits text into chars, words, or lines for per-unit animation.

```javascript
gsap.registerPlugin(SplitText);
const split = SplitText.create(".heading", { type: "words, chars" });
gsap.from(split.chars, { opacity: 0, y: 20, stagger: 0.03, duration: 0.4 });
```

With `autoSplit` for responsive re-splitting:

```javascript
SplitText.create(".split", {
  type: "lines",
  autoSplit: true,
  onSplit(self) {
    return gsap.from(self.lines, { y: 100, opacity: 0, stagger: 0.05 });
  }
});
```

Key options:

| Option | Description |
|--------|-------------|
| `type` | `"chars"`, `"words"`, `"lines"` (comma-separated) |
| `mask` | `"lines"`, `"words"`, or `"chars"` — adds overflow-clip wrappers |
| `autoSplit` | Re-splits on font load or container resize |
| `onSplit(self)` | Callback; return animation for auto-cleanup on re-split |
| `aria` | `"auto"` (default), `"hidden"`, or `"none"` |
| `smartWrap` | Prevents mid-word breaks when splitting chars only |

> **Tip:** Split only what you animate. For custom fonts, either wait for `document.fonts.ready` or use `autoSplit: true`.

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
// Wallet address reveal effect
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
Reveals/hides SVG strokes by animating dash offset. The value describes the **visible segment**, not motion direction.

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

| Option | Description |
|--------|-------------|
| `shape` | Target: selector, element, or path string |
| `type` | `"linear"` or `"rotational"` |
| `shapeIndex` | Offsets point mapping; use `"log"` to find best value |
| `smooth` | Adds smoothing points (`"auto"`, number, or object) |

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

## React Cleanup Notes for Plugins

All plugin instances must be cleaned up on unmount to prevent memory leaks and DOM corruption:

- **SplitText**: call `split.revert()` on unmount to restore original DOM
- **Flip**: tweens created by `Flip.from()` must be killed on unmount
- **Observer**: call `.kill()` on unmount
- **Draggable**: call `.kill()` on the instance array on unmount

Pattern — all plugin cleanup goes in `useGSAP` return or `context.revert()`:

```tsx
useGSAP(() => {
  const split = SplitText.create('.heading', { type: 'chars' });
  gsap.from(split.chars, { opacity: 0, stagger: 0.03 });

  return () => split.revert(); // cleanup on unmount
}, []);
```

---

## Key Rules

- Register every plugin with `gsap.registerPlugin()` before first use
- Revert SplitText instances (`split.revert()`) on unmount
- Pair Draggable with InertiaPlugin for throw/momentum behavior
- Kill Observer instances on unmount
- Never use a plugin in a tween without registering it first
- Never ship GSDevTools to production
