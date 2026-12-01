---
name: gsap-plugins
description: >-
  GSAP plugins — SplitText, MorphSVG, DrawSVG, Flip, MotionPath, Draggable, Observer, ScrollSmoother, CustomEase,
  CustomWiggle, CustomBounce, PixiPlugin, InertiaPlugin, TextPlugin, ScrambleText, DrawSVG, ScrollToPlugin.
  All 100% FREE since Webflow acquisition (2024-10-15). No Club membership or tokens needed.
  Triggers: SplitText, MorphSVG, DrawSVG, Flip, MotionPath, Draggable, Observer, ScrollSmoother, ScrollToPlugin, scrollTo, plugin.
trigger: "cuando trabajes con plugins GSAP como SplitText, Flip, DrawSVG, MorphSVG, MotionPath"
scope: frontend
auto_invoke:
  - "SplitText"
  - "MorphSVG"
  - "DrawSVG"
  - "Flip plugin"
  - "MotionPath"
  - "ScrollSmoother"
  - "Draggable GSAP"
  - "Observer GSAP"
  - "TextPlugin"
  - "ScrambleText"
  - "ScrollToPlugin"
  - "scrollTo GSAP"
allowed-tools: Read, Edit, Write, Glob, Grep, Bash
metadata:
  version: "3.15.1"
  last_verified: "2026-11-30"
  filePattern:
    - "**/gsap*"
    - "**/*plugin*"
    - "**/animation*"
  bashPattern:
    - "gsap"
  priority: 60
---

> Actualizado 2026-11-30: gsap **3.15.1** latest, `beta` dist-tag = **4.0.0-beta.5** (cross-check en vivo este run: `next` sigue apuntando a 3.0.0-beta.11 de 2019) [verified] https://registry.npmjs.org/gsap — NO migrar a 4.0 (pre-release, sin docs de migracion). `@gsap/react` **2.1.2** estable (peer react >=17) [verified] https://registry.npmjs.org/@gsap/react. 3.14.0 anadio `SplitText.kill()` (detiene autoSplit, compatible con `gsap.context()` revert) y MorphSVG `smooth`/`curveMode` [verified] https://github.com/greensock/GSAP/tags; 3.15.1 corrige SplitText en texto RTL y el uso de `Intl.Segmenter` para specialChars [verified] mismo enlace.
>
> Corregido en esta pasada: **no existe `gsap/UIPlugin`** (404 en el paquete publicado; el listado de `src/` de 3.15.1 no lo incluye). Lo que anima `scrollTo` es **ScrollToPlugin** [verified] https://unpkg.com/gsap@3.15.1/UIPlugin.js vs https://unpkg.com/gsap@3.15.1/ScrollToPlugin.js. `CustomWiggle`/`CustomBounce` son modulos propios, no se importan desde `gsap/CustomEase` [verified] https://raw.githubusercontent.com/greensock/GSAP/refs/tags/3.15.1/src/all.js.

# GSAP Plugins

## Status: 100% Free

Since Webflow acquired GreenSock on **2024-10-15**, ALL GSAP plugins are free for commercial use. The private npm registry was retired on **2025-06-01**. Install everything from the public npm registry — no tokens, no Club membership, no `.npmrc` required.

```bash
pnpm add gsap @gsap/react
```

All plugins ship with the `gsap` npm package. Import from subpath:

```javascript
import { Flip } from "gsap/Flip";
import { Draggable } from "gsap/Draggable";
import { MotionPathPlugin } from "gsap/MotionPathPlugin";
import { ScrollSmoother } from "gsap/ScrollSmoother";
import { SplitText } from "gsap/SplitText";
// ... etc
```

Or import all public plugins at once:

```javascript
import { gsap, ScrollTrigger, Draggable, MotionPathPlugin, Flip } from "gsap/all";
gsap.registerPlugin(ScrollTrigger, Draggable, MotionPathPlugin, Flip);
```

---

## easeReverse (3.15 — NEW)

Defines a different ease for when the playhead moves backwards. Replaces `yoyoEase` (deprecated in 3.15).

**Verified:** Available in GSAP 3.15+ — check `package.json` before using.

```javascript
// Same ease adapted for reverse
gsap.to(".box", { x: 300, ease: "expo.out", easeReverse: true });

// Different ease for reverse
gsap.to(".box", { scale: 1, ease: "back.out(1.7)", easeReverse: "sine.in" });

// In timelines — cascades from defaults
let tl = gsap.timeline({ defaults: { ease: "back.out", easeReverse: "expo.in" } });
tl.to(".hero", { y: -100 });           // ease: "back.out", easeReverse: "expo.in"
tl.to(".overlay", { opacity: 1, easeReverse: "power4.out" });
tl.reverse();
```

Use for toggleable UI (modals, menus, drawers), interruptible animations, or any `reverse()` where default backwards easing looks wrong.

---

## ScrollTrigger (3.12+ enhancements)

**Verified:** `clamp()`, `preventOverlaps`, `snap` object syntax, `getVelocity()` all present in GSAP 3.15+.

### `clamp()` for start/end values

Wrap start/end in `"clamp(...)"` to keep calculated values between 0 (top of page) and max scroll — prevents partially-scrubbed animations for above-the-fold triggers:

```javascript
ScrollTrigger.create({
  trigger: ".hero",
  start: "clamp(top bottom)",    // never starts above top of page
  end: "clamp(20px 80%)",        // clamped between 20px and 80%
  scrub: true,
});
```

### `preventOverlaps` grouping

Force preceding animations to their end state before a new one starts:

```javascript
// Group 1: cards animate sequentially
ScrollTrigger.create({
  trigger: ".card",
  start: "top 80%",
  animation: cardTween,
  preventOverlaps: "cards",
});

// Group 2: text animations
ScrollTrigger.create({
  trigger: ".text",
  start: "top 70%",
  animation: textTween,
  preventOverlaps: "text",
});
```

### Enhanced `snap` config

Full object syntax for snap with duration range based on velocity:

```javascript
scrollTrigger: {
  snap: {
    snapTo: "labels",
    duration: { min: 0.2, max: 3 },  // velocity-based duration
    delay: 0.2,
    ease: "power1.inOut",
    directional: true,                // snap in scroll direction
    inertia: true,                    // factor in scroll velocity
  },
}
```

### `getVelocity()`

Get current scroll velocity in px/s:

```javascript
scrollTrigger: {
  onUpdate: (self) => {
    console.log("velocity:", self.getVelocity(), "px/s");
  },
}
```

### `ScrollTrigger.observe()` (3.14+)

Lightweight scroll event observer — lighter than full ScrollTrigger when you only need scroll/pointer direction and velocity:

```javascript
import { ScrollTrigger } from "gsap/ScrollTrigger";
ScrollTrigger.observe({
  target: window,
  type: "scroll,touch",           // event types to listen for
  onUp: (self) => {},             // scrolling up
  onDown: (self) => {},           // scrolling down
  onLeft: (self) => {},           // scrolling left
  onRight: (self) => {},          // scrolling right
  onDrag: (self) => {},           // any drag/scroll movement
  onPress: (self) => {},          // pointer down
  onRelease: (self) => {},        // pointer up
  tolerance: 10,                  // minimum px before firing
  preventDefault: true,
});
// self.direction: -1 (up/left) or 1 (down/right)
// self.deltaX / self.deltaY: px since last event
// self.velocityX / self.velocityY: current velocity
```

Use when a full ScrollTrigger is overkill — e.g., detecting scroll direction for header show/hide, or touch gestures on mobile.

---

## SplitText (3.13+ — rewritten)

Splits text into characters, words, or lines for per-element animation. Half the size, 14 new features than 3.12.

```tsx
import { SplitText } from "gsap/SplitText";
gsap.registerPlugin(SplitText);

const split = SplitText.create(".hero-title", {
  type: "words, chars",
  autoSplit: true,        // auto-resplit on font load / resize (3.13+)
  mask: "lines",          // add clipping wrapper for reveal effects (3.13+)
  deepSlice: true,        // nested elements spanning multiple lines (3.13+)
  onSplit: (self) => {
    gsap.from(self.chars, { y: 100, autoAlpha: 0, stagger: 0.05 });
  },
  aria: "auto",           // auto aria-label + aria-hidden (3.13+)
  smartWrap: true,        // keep words grouped when splitting chars (3.13+)
  ignore: "sup",          // skip certain nested elements (3.13+)
});
split.revert();

// 3.14+ — kill autoSplit behavior:
split.kill();

// 3.14.2+ — duplicate-split guard:
// If targets were already split by another SplitText instance,
// auto-restores original content before re-splitting.
// Set overwrite: false to disable this behavior.
```

**3.13 breaking changes (verified):**

- `position: "absolute"` removed — code that relied on absolute positioning for layout will break [[gsap.com/blog/3-13](https://gsap.com/blog/3-13)]
- `lineThreshold` option removed — new algorithm based on vertical position [[gsap.com/blog/3-13](https://gsap.com/blog/3-13)]
- Function-based `specialChars` removed — still accepts `Array` [[gsap.com/blog/3-13](https://gsap.com/blog/3-13)]
- Class name incrementing now resets per element (was global) [[gsap.com/blog/3-13](https://gsap.com/blog/3-13)]

**Key options:** `type: "chars,words,lines"`, `charsClass/wordsClass/linesClass` (use `++` for auto-increment), `tag: "span"`, `reduceWhiteSpace` (honors `<br>` since 3.13), `prepareText()` for custom text transform (3.13+), `propIndex: true` adds `--word: N` CSS variable (3.13+), `deepSlice` for nested elements spanning multiple lines (3.13+), `kill()` to stop autoSplit (3.14+), duplicate-split guard auto-restores originals (3.14.2+, `overwrite: false` to disable).

**Gotchas:** Set `font-kerning: none` to avoid character shift. Wait for web fonts (`document.fonts.ready`) or use `autoSplit: true`. SplitText can work standalone without GSAP core. Not designed for SVG `<text>` nodes.

---

## Flip

**Verified:** Available in GSAP 3.15+. `Flip.batch()` for multiple simultaneous FLIP animations confirmed.

FLIP: First, Last, Invert, Play. Animate elements between two states.

```tsx
import { Flip } from "gsap/Flip";
gsap.registerPlugin(Flip);
const state = Flip.getState(".card");
// ... DOM changes
Flip.from(state, { duration: 0.4, ease: "power2.inOut", absolute: true });
```

3.10+ `Flip.batch()` for multiple simultaneous FLIP animations.

---

## Draggable

**Verified:** Available in GSAP 3.15+. `inertia: true`, `lockAxis: true` (3.11+) confirmed.

Make elements draggable. Supports `inertia: true`, `lockAxis: true` (3.11+).

```tsx
import { Draggable } from "gsap/Draggable";
gsap.registerPlugin(Draggable);
Draggable.create(".handle", { type: "x,y", bounds: "#container", inertia: true });
```

Config: `type: "x,y,top,left"`, `bounds`, `inertia`, `edgeResistance`, `trigger`, `onPress/onDrag/onRelease`, `lockAxis: true` (3.11+).

---

## MotionPathPlugin

**Verified:** Available in GSAP 3.15+ via `gsap/MotionPathPlugin`.

Animate elements along SVG paths or motion paths.

```tsx
import { MotionPathPlugin } from "gsap/MotionPathPlugin";
gsap.registerPlugin(MotionPathPlugin);

gsap.to(".ball", {
  motionPath: {
    path: "#myPath",
    align: "#myPath",
    alignOrigin: [0.5, 0.5],
    autoRotate: true,
  },
  duration: 2,
  ease: "power1.inOut",
});
```

---

## ScrollSmoother

**Verified:** Available in GSAP 3.15+. `clamp()` support for 3.12+.

Smooth scrolling leveraging native scroll. Landing page only — never inside the app.

```tsx
import { ScrollSmoother } from "gsap/ScrollSmoother";
import { ScrollTrigger } from "gsap/ScrollTrigger";
gsap.registerPlugin(ScrollTrigger, ScrollSmoother);

ScrollSmoother.create({
  wrapper: "#smooth-wrapper", content: "#smooth-content",
  smooth: 1.2, normalizeScroll: true,
  effects: true,  // 3.12+ — data-speed / data-lag HTML attributes
  speed: 1.0,     // 3.12+ — global scroll speed multiplier
});
```

3.12+ `clamp()` support: `data-speed="clamp(0.3 0.8)"` prevents above-fold elements from starting mid-animation.

---

## CustomEase / CustomWiggle / CustomBounce

Define custom easing curves from SVG path strings, or composable wiggle/bounce presets.

Each one is a separate module in the published package — importing all three from `gsap/CustomEase` fails [verified] https://raw.githubusercontent.com/greensock/GSAP/refs/tags/3.15.1/src/all.js:

```tsx
import { CustomEase } from "gsap/CustomEase";
import { CustomWiggle } from "gsap/CustomWiggle";
import { CustomBounce } from "gsap/CustomBounce";
gsap.registerPlugin(CustomEase, CustomWiggle, CustomBounce);

CustomEase.create("heroEntrance", "M0,0 C0.25,0.46 0.45,0.94 1,1");
CustomWiggle.create("spooky", { oscillations: 4, intensity: 20 });
CustomBounce.create("softBounce", { bounce: 4, amplitude: 40 });
```

EasePack exports `RoughEase`, `SlowMo`, `ExpoScaleEase` [verified] https://raw.githubusercontent.com/greensock/GSAP/refs/tags/3.15.1/src/EasePack.js:

```tsx
import { RoughEase, SlowMo, ExpoScaleEase } from "gsap/EasePack";
gsap.registerPlugin(RoughEase, SlowMo, ExpoScaleEase);
// registered names: "rough" | "slow" | "expoScale"
```

---

## Observer

Normalizes mouse, touch, pointer, keyboard events.

```tsx
import { Observer } from "gsap/Observer";
gsap.registerPlugin(Observer);

Observer.create({ target: ".el", type: "touch,pointer", onPress: () => {}, onDrag: () => {}, lockAxis: true });
```

3.11+ `lockAxis: true` locks into first drag direction. `Observer.getById()` for retrieval.

---

## TextPlugin

Animate text content character by character: `gsap.to(".el", { text: "New!", duration: 2 })`.

---

## ScrambleTextPlugin (3.13+)

**Verified:** Available in GSAP 3.15+.

```tsx
import { ScrambleTextPlugin } from "gsap/ScrambleTextPlugin";
gsap.registerPlugin(ScrambleTextPlugin);
gsap.to(".el", { scrambleText: "NEW TEXT", duration: 2, delay: 0.5, ease: "power2.inOut" });
```

---

## PixiPlugin (v3.12+)

**Verified:** Available in GSAP 3.15+.

```tsx
import { PixiPlugin } from "gsap/PixiPlugin";
gsap.registerPlugin(PixiPlugin);
PixiPlugin.registerPIXI(PIXI);
gsap.to(sprite, { pixi: { alpha: 0, tint: 0xff0000 }, duration: 2 });
```

---

## InertiaPlugin

```tsx
import { InertiaPlugin } from "gsap/InertiaPlugin";
gsap.registerPlugin(InertiaPlugin);
gsap.to(el, { inertia: { y: { velocity: 500, deceleration: -500 } }, duration: 1 });
```

---

## ScrollToPlugin

Animates scroll position on `window` or a scroll container. There is **no** `UIPlugin` in GSAP — `scrollTo` belongs to this plugin [verified] https://raw.githubusercontent.com/greensock/GSAP/refs/tags/3.15.1/src/ScrollToPlugin.js.

```tsx
import { ScrollToPlugin } from "gsap/ScrollToPlugin";
gsap.registerPlugin(ScrollToPlugin);

// numeric with offset, released as soon as the user scrolls
gsap.to(window, { duration: 0.6, scrollTo: { y: 500, offsetY: 80, autoKill: true } });
gsap.to(window, { duration: 0.6, scrollTo: "#bottom" }); // selector or element
gsap.to("#panel", { duration: 0.6, scrollTo: { y: 200 } }); // scroll container
```

Options: `x`/`y`, `offsetX`/`offsetY`, `autoKill` (abort if the user scrolls), `onAutoKill`. Global kill threshold: `gsap.config({ autoKillThreshold: 7 })`. If the container has CSS `scroll-snap-type`, the plugin disables it for the duration and restores it — don't rely on snap points mid-tween.

Avoid pairing it with ScrollSmoother on the same page: ScrollSmoother owns the scroll position, so animate the smoother (`smoother.scrollTo(...)`) instead.

---

## GSDevTools (v3.12+)

```tsx
import { GSDevTools } from "gsap/GSDevTools";
GSDevTools.create();
```

Interactive timeline scrubber and keyframe visualization.

---

## MorphSVG 3.14

**Verified:** 3.14+ `smooth` and `curveMode` options confirmed.

See `references/extra-plugins.md` for: MorphSVG 3.14 `smooth`/`curveMode` details, MotionPathHelper, Physics2DPlugin, PhysicsPropsPlugin, CSSRulePlugin, EaselPlugin, GSAP Demo Hub, GSAP AI Skills.

---

## DrawSVGPlugin

Reveals or hides SVG strokes by animating `stroke-dasharray`/`stroke-dashoffset` [verified] https://raw.githubusercontent.com/greensock/GSAP/refs/tags/3.15.1/src/DrawSVGPlugin.js. The element needs a real stroke (`stroke`, `stroke-width`) — fill-only shapes are not affected.

```tsx
import { DrawSVGPlugin } from "gsap/DrawSVGPlugin";
gsap.registerPlugin(DrawSVGPlugin);

gsap.from("#route-line", { drawSVG: "0%", duration: 1.2, ease: "power2.inOut" });
gsap.to("#route-line", { drawSVG: "20% 80%" }); // keep middle segment
```

Value syntax: `"A B"` = stroke visible from A to B (`"20% 80%"`), `"0%"` shorthand becomes `"0 0%"`, `"true"` means `"0 100%"`. `live` re-measures the path length on every render and is auto-enabled for `vector-effect="non-scaling-stroke"`. `DrawSVGPlugin.getPosition(el)` returns `[start, end]`. On the Ronin landing, this is the cheapest way to "draw" network/roadmap lines under ScrollTrigger scrub — Framer Motion has no equivalent without hand-written dash math.

---

## MotionPathHelper, Physics2D, PhysicsProps, CSSRule, Easel

See `references/extra-plugins.md` for full details.

---

## Deprecations & Sunset

**Club GSAP / paid plugins sunset (3.13):** All plugins now free via npm, no private repo needed. The private npm registry was retired on **2025-06-01** [[gsap.com/blog/3-13](https://gsap.com/blog/3-13), [webflow.com/blog/gsap-becomes-free](https://webflow.com/blog/gsap-becomes-free)].

**`yoyoEase` deprecated (3.15):** Use `easeReverse` instead.

---

## CryptoDuels Usage

| Plugin | Where | Purpose |
|--------|-------|---------|
| SplitText | Landing hero | Character entrance animation |
| ScrollTrigger | Landing page | Scroll-linked reveals, parallax, pinning |
| ScrollSmoother | Landing page only | Smooth scroll |
| Flip | Landing / lobby | Layout transitions |
| CustomEase | Landing | Signature brand curves |
| CustomWiggle/Bounce | Landing | Micro-interactions |
| DrawSVG | Landing | Draw SVG route/roadmap lines (scrubbed) |
| ScrollToPlugin | Landing | Anchor "Ver duelos" → scroll to section |

**NEVER** use GSAP plugins for in-game animations — use Framer Motion.

## Key Rules

✅ Free — public npm, no tokens. Import subpath: `import { Flip } from "gsap/Flip"`
✅ Register at module scope (`"use client"`), not inside hooks
✅ Use `gsap.context()` or `useGSAP` for cleanup
✅ SplitText `autoSplit: true` (3.13+); `kill()` (3.14+); duplicate-split guard (3.14.2+); `clamp()` for ScrollTrigger start/end (3.12+)
✅ `ScrollTrigger.observe()` for lightweight scroll/pointer tracking (3.14+) — it is `new Observer(vars)` underneath [verified] https://raw.githubusercontent.com/greensock/GSAP/refs/tags/3.15.1/src/ScrollTrigger.js
✅ `scrollTo` lives in `gsap/ScrollToPlugin`; there is no `gsap/UIPlugin`
✅ `easeReverse` replaces deprecated `yoyoEase` (3.15+); MorphSVG `smooth`/`curveMode` (3.14+)
✅ All plugins free — no Club membership, no private npm registry (sunset 2025-06-01)

❌ Never use GSAP plugins for in-game animations — use Framer Motion
❌ ScrollSmoother landing page only — degrades UX in game/lobby views
❌ Don't register plugins inside hooks or component functions
❌ Don't mix GSAP plugins with Framer Motion in the same component tree
❌ Don't import `CustomWiggle`/`CustomBounce` from `gsap/CustomEase` (separate modules)
❌ Don't migrate to gsap 4.x while only `4.0.0-beta.5` exists on the `beta` tag

---

## Related Skills

- `gsap-core` — tweens, timelines, easing, context
- `gsap-react` — useGSAP hook, React integration
- `gsap-scrolltrigger` — ScrollTrigger, ScrollSmoother, Lenis
- `gsap-performance` — performance optimization
