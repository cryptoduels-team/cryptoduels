---
name: gsap-utils
description: >-
  GSAP utility functions — clamp, mapRange, normalize, interpolate, random, snap, distribute,
  shuffle, wrap, wrapYoyo, pipe, toArray, selector. Mathematical helpers for animation values.
  CryptoDuels: mapRange for VRF seed → rotation/position, snap for tier amounts, distribute for stagger.
  Triggers: gsap.utils, clamp, mapRange, random, snap, distribute, toArray, wrap, pipe.
trigger: "cuando uses utilidades matemáticas de GSAP para calcular valores de animación"
scope: frontend
auto_invoke:
  - "gsap.utils"
  - "mapRange animación"
  - "distribute stagger"
  - "snap valores"
allowed-tools: Read, Edit, Write, Glob, Grep, Bash
metadata:
  version: "3.15.0"
  filePattern:
    - "**/gsap*"
    - "**/animation*"
  bashPattern:
    - "gsap.utils"
  priority: 55
---

# gsap.utils

## Overview

**gsap.utils** provides pure helpers; no need to register. All are on **gsap.utils** (e.g. `gsap.utils.clamp()`). Tested against **GSAP 3.15.0**.

**Function form:** Many utils accept the value as the **last** argument. Omit it to get a reusable function: `clamp(min, max)(value)` or `mapRange(...)(value)`. **Exception: random()** — pass **true** as the last arg to get a function.

```javascript
// With value: returns the result
gsap.utils.clamp(0, 100, 150); // 100

// Without value: returns a function
let c = gsap.utils.clamp(0, 100);
c(150);  // 100
c(-10);  // 0
```

## Clamping and Ranges

### clamp(min, max, value?)

```javascript
gsap.utils.clamp(0, 100, 150); // 100
gsap.utils.clamp(0, 100, -10); // 0
```

### mapRange(inMin, inMax, outMin, outMax, value?)

Maps a value from one range to another. Essential for converting scroll progress or VRF seed to animation values.

```javascript
gsap.utils.mapRange(0, 100, 0, 500, 50);  // 250
gsap.utils.mapRange(0, 1, 0, 360, 0.5);   // 180 (progress → degrees)
```

### normalize(min, max, value?)

Returns value normalized to 0–1. Inverse of mapping when target range is 0–1.

```javascript
gsap.utils.normalize(0, 100, 50);   // 0.5
gsap.utils.normalize(100, 300, 200); // 0.5
```

### interpolate(start, end, progress?)

Interpolates between two values. Handles numbers, colors, and objects with matching keys.

```javascript
gsap.utils.interpolate(0, 100, 0.5);       // 50
gsap.utils.interpolate("#ff0000", "#0000ff", 0.5); // mid color
gsap.utils.interpolate({ x: 0, y: 0 }, { x: 100, y: 50 }, 0.5); // { x: 50, y: 25 }
```

## Random and Snap

### random(min, max[, snap, returnFunction]) / random(array[, returnFunction])

Returns a random number or array element. **Pass `true` as last arg** to get a reusable function.

```javascript
gsap.utils.random(-100, 100);        // e.g. 42.7
gsap.utils.random(0, 500, 5);        // 0–500, snapped to nearest 5
gsap.utils.random(["red", "blue", "green"]);  // one of them

// Reusable function:
let r = gsap.utils.random(-200, 500, 10, true);
r();  // random value snapped to 10
```

**String form in tween vars:** `"random(-100, 100)"`, `"random([red, blue, green])"`.

### snap(snapTo, value?)

Snaps to nearest multiple or array element.

```javascript
gsap.utils.snap(10, 23);     // 20
gsap.utils.snap(0.25, 0.7);  // 0.75
gsap.utils.snap([0, 100, 200], 150); // 100 or 200 (nearest)
```

In tweens: `gsap.to(".x", { x: 200, snap: { x: 20 } })`.

### shuffle(array)

```javascript
gsap.utils.shuffle([1, 2, 3, 4]); // e.g. [3, 1, 4, 2]
```

### distribute(config)

Returns a function that assigns values across targets. Use for advanced staggers, scale distributions, grid layouts.

| Property | Type | Description |
|----------|------|-------------|
| `base` | Number | Starting value. Default `0`. |
| `amount` | Number | Total to distribute across all targets. |
| `each` | Number | Fixed step per target. |
| `from` | Number/String | `"start"`, `"center"`, `"edges"`, `"random"`, `"end"`. Default `0`. |
| `grid` | Array | `[rows, columns]` for grid position distribution. |
| `axis` | String | `"x"` or `"y"` for grid. |
| `ease` | Ease | Distribute along an ease curve. |

```javascript
gsap.to(".class", {
  scale: gsap.utils.distribute({ base: 0.5, amount: 2.5, from: "center" })
});
```

## Units and Parsing

### getUnit(value)

Returns the unit string: `"px"`, `"%"`, `"deg"`.

```javascript
gsap.utils.getUnit("100px");   // "px"
gsap.utils.getUnit(42);        // ""
```

### unitize(wrappedFn, unit?)

Wraps a utility to accept values with units, strips/re-adds the unit.

```javascript
const wrap = gsap.utils.wrap(0, 100);
const unitWrapped = gsap.utils.unitize(wrap);
unitWrapped("150px"); // "50px"
```

### checkPrefix(property)

Returns vendor-prefixed CSS property if needed, or `null`.

```javascript
gsap.utils.checkPrefix("transform");   // "transform"
gsap.utils.checkPrefix("unsupported"); // null
```

### splitColor(color, returnHSL?)

Converts color string to `[r, g, b]` or `[h, s, l]` array.

```javascript
gsap.utils.splitColor("red");                    // [255, 0, 0]
gsap.utils.splitColor("#6fb936");                // [111, 185, 54]
gsap.utils.splitColor("rgba(204, 153, 51, 0.5)"); // [204, 153, 51, 0.5]
gsap.utils.splitColor("#6fb936", true);          // [94, 55, 47] (HSL)
```

## Arrays and Collections

### selector(scope)

Returns a scoped selector function:

```javascript
const q = gsap.utils.selector(containerRef);
q(".box");        // array of .box inside container
gsap.to(q(".circle"), { x: 100 });
```

### toArray(value, scope?)

Converts selector string, NodeList, or element to a real array.

```javascript
gsap.utils.toArray(".item");           // array
gsap.utils.toArray(".item", container); // scoped
```

### pipe(...functions)

Composes functions: `pipe(f1, f2, f3)(value)` returns f3(f2(f1(value))).

```javascript
const fn = gsap.utils.pipe(
  gsap.utils.clamp(0, 100),
  gsap.utils.mapRange(0, 100, 0, window.innerWidth),
  gsap.utils.snap(20)
);
fn(25.874); // clamped, mapped, snapped in one call
```

### wrap(min, max, value?) / wrap(array, index?)

Wraps value into range or cycles through array elements.

```javascript
gsap.utils.wrap(0, 360, 370);  // 10
gsap.utils.wrap(0, 360, -10);   // 350

const colors = ["red", "green", "blue"];
gsap.utils.wrap(colors, 5); // "blue" (index 5 → index 2)
```

### wrapYoyo(min, max, value?) / wrapYoyo(array, index?)

Wraps with yoyo (bounces at ends).

```javascript
gsap.utils.wrapYoyo(0, 100, 150); // 50 (bounces back)
gsap.utils.wrapYoyo(states, 4); // array cycling with yoyo direction
```

## CryptoDuels Patterns

### VRF seed → coin rotation

```javascript
const mapToSpin = gsap.utils.mapRange(0, 1, 0, 1800); // 5 full rotations max
gsap.to(".coin", { rotation: mapToSpin(vrfProgress), duration: 2, ease: "power2.out" });
```

### Snap to USDC tier amounts

```javascript
const TIERS = [1, 5, 10, 25, 50];
const snapTier = gsap.utils.snap(TIERS);
snapTier(7); // 5
snapTier(18); // 10
```

### Distribute stagger for result cards

```javascript
gsap.to(".result-card", {
  scale: gsap.utils.distribute({ base: 0.8, amount: 0.4, from: "center", ease: "power1.inOut" }),
  opacity: gsap.utils.distribute({ base: 0.5, amount: 0.5, from: "center" }),
  duration: 0.6, stagger: { amount: 0.3, from: "center" }
});
```

## Best Practices

- ✅ Omit the value argument to get a reusable function when reusing the same config
- ✅ Use **snap** for grid-aligned or step-based values
- ✅ Use **gsap.utils.selector(scope)** in components so selectors are scoped
- ✅ Use **pipe** to chain transforms: `clamp → mapRange → snap`

## Do Not

- ❌ Assume **mapRange** / **normalize** handle units — they work on numbers only
- ❌ Override or rely on undocumented behavior

## Nuevas Helpers en v3.15 (separadas de gsap.utils)

GSAP 3.15 añadió ~30 helper functions *standalone* (no en `gsap.utils`). Las relevantes para CryptoDuels:

- **pluckRandomFrom(array)** — pluck valores aleatorios sin repetición hasta agotar el array. Útil para seleccionar oponentes únicos por ronda.
```javascript
// helper standalone (no gsap.utils)
function pluckRandomFrom(arr) {
  return (arr.eligible && arr.eligible.length
    ? arr.eligible
    : (arr.eligible = gsap.utils.shuffle(arr.slice(0)))
  ).pop();
}
const opponents = ["alice.ron", "bob.ron", "charlie.ron"];
const pluck = pluckRandomFrom(opponents);
pluck(); // "bob.ron", luego "alice.ron"... hasta agotar y reiniciar
```
- **weightedRandom(values, ease)** — pluck aleatorio con curva de ponderación via ease.
- **getDirectionalSnapFunc(from, to, snap)** — snap a un valor en dirección específica (útil para animaciones con eje definido).
- **trackDirection(animation)** — rastrea dirección del playhead (forwards/reverse) sin onReverse().

Referencia completa de helpers: https://gsap.com/docs/v3/HelperFunctions/

## See Also

- Utility Methods (gsap.utils): https://gsap.com/docs/v3/GSAP/UtilityMethods/
- GSAP & React: https://gsap.com/resources/React
- Cheatsheet: https://gsap.com/cheatsheet
- AI Skills: https://github.com/greensock/gsap-skills
