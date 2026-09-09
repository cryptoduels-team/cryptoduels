# MotionPathHelper

Interactive in-browser editor for motion paths. Create or edit SVG paths by dragging anchors and control points, then copy to clipboard.

```tsx
import { MotionPathHelper } from "gsap/MotionPathHelper";
import { MotionPathPlugin } from "gsap/MotionPathPlugin";
gsap.registerPlugin(MotionPathPlugin, MotionPathHelper);

// Edit existing tween's motion path
const tween = gsap.to("#ball", { motionPath: "#path", duration: 2 });
MotionPathHelper.create(tween);

// Create new path from scratch
MotionPathHelper.create("#ball", { pathWidth: 5, pathColor: "red", duration: 5 });
```

Config: `path`, `pathColor`, `pathWidth`, `pathOpacity`, `selected`, `start`, `end`, `duration`, `ease`.
Methods: `.kill()`, `MotionPathHelper.editPath()`.

**Keyboard shortcuts:** ALT-click to add point, ALT-click anchor to toggle smooth/corner, SHIFT-click to select multiple, DELETE to remove, CTRL-Z undo.

Requires MotionPathPlugin.

---

# Physics2DPlugin

Simulate 2D physics — velocity, angle, gravity, acceleration, friction.

```tsx
import { Physics2DPlugin } from "gsap/Physics2DPlugin";
gsap.registerPlugin(Physics2DPlugin);

// Projectile arc
gsap.to(element, { duration: 2, physics2D: { velocity: 300, angle: -60, gravity: 400 } });

// Friction decay
gsap.to(element, { duration: 2, physics2D: { velocity: 300, angle: -60, friction: 0.1 } });
```

Config: `velocity`, `angle`, `gravity`, `acceleration`, `accelerationAngle`, `friction`, `xProp`, `yProp`. Not for collision detection — for visual effects only.

---

# PhysicsPropsPlugin

Physics-based tweening for any numeric property (not just x/y).

```tsx
import { PhysicsPropsPlugin } from "gsap/PhysicsPropsPlugin";
gsap.registerPlugin(PhysicsPropsPlugin);

gsap.to(obj, { duration: 2, physicsProps: { x: { velocity: 100, acceleration: 200 }, y: { velocity: -200, friction: 0.1 } } });
```

---

# CSSRulePlugin

Animate CSS rules (not just element styles) — `@keyframes`, `font-face`, `:before`/`:after` pseudo-elements.

```tsx
import { CSSRulePlugin } from "gsap/CSSRulePlugin";
gsap.registerPlugin(CSSRulePlugin);

const rule = CSSRulePlugin.getRule(".my-element::before");
gsap.to(rule, { width: 100, duration: 1 });
```

---

# EaselPlugin

Animate properties inside a CreateJS/JSCreate application.

```tsx
import { EaselPlugin } from "gsap/EaselPlugin";
gsap.registerPlugin(EaselPlugin);

gsap.to(myCreateJSElement, { x: 200, y: 100, rotation: 45, duration: 2 });
```

---

# MorphSVG 3.14 (smooth + curveMode)

New `smooth` feature adds extra anchor points for better morph quality:

```tsx
MorphSVGPlugin.convertToPath("circle").morph({
  shape: targetElement,
  smooth: 80,                    // redraw with 80 evenly-spaced points
  smooth: "auto",                // auto-choose point count
  smooth: { redraw: false },     // don't redraw, just add points
  curveMode: true,               // avoid mid-morph kinks
});
```

`smooth: "auto"` auto-chooses based on surface area. `smooth: 80` redraws with 80 points. `redraw: false` preserves original path fidelity.

---

# GSAP Demo Hub

Official demo collection at https://demos.gsap.com/ — browse by plugin, category, or feature.

---

# GSAP AI Skills

Official AI skills repo: https://github.com/greensock/gsap-skills
Install via: `npx skills add https://github.com/greensock/gsap-skills`
