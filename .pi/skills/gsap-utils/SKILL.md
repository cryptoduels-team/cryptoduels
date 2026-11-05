---
name: gsap-utils
description: >-
  GSAP utility functions — clamp, mapRange, normalize, interpolate, random, snap, distribute,
  shuffle, wrap, wrapYoyo, pipe, toArray, selector. Standalone helpers from gsap/helpers.
  Mathematical helpers for animation values.
  CryptoDuels: mapRange for VRF seed → rotation/position, snap for tier amounts, distribute for stagger.
  Triggers: gsap.utils, clamp, mapRange, random, snap, distribute, toArray, wrap, pipe, easeToLinear.
trigger: "cuando uses utilidades matemáticas de GSAP para calcular valores de animación"
scope: frontend
auto_invoke:
  - "gsap.utils"
  - "mapRange animación"
  - "distribute stagger"
  - "snap valores"
  - "gsap/helpers"
allowed-tools: Read, Edit, Write, Glob, Grep, Bash
metadata:
  version: "3.15.1"
  last_updated: "2026-10-05"
  filePattern:
    - "**/gsap*"
    - "**/animation*"
  bashPattern:
    - "gsap.utils"
    - "gsap/helpers"
    - "easeToLinear"
  priority: 55
---

> Actualizado 2026-11-05: gsap **3.15.1** latest estable [verified] https://registry.npmjs.org/gsap; sin cambios en `gsap/utils` entre 3.15.0 y 3.15.1 [verified] https://github.com/greensock/GSAP/tags. Nota: `easeToLinear()` no aparece en la documentacion ni en el changelog consultados — tratar como no verificado.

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

**Docs:** https://gsap.com/docs/v3/GSAP/UtilityMethods/clamp()

### mapRange(inMin, inMax, outMin, outMax, value?)

Maps a value from one range to another. Essential for converting scroll progress or VRF seed to animation values.

```javascript
gsap.utils.mapRange(0, 100, 0, 500, 50);  // 250
gsap.utils.mapRange(0, 1, 0, 360, 0.5);   // 180 (progress → degrees)
```

**Docs:** https://gsap.com/docs/v3/GSAP/UtilityMethods/mapRange()

### normalize(min, max, value?)

Returns value normalized to 0–1. Inverse of mapping when target range is 0–1.

```javascript
gsap.utils.normalize(0, 100, 50);   // 0.5
gsap.utils.normalize(100, 300, 200); // 0.5
```

**Docs:** https://gsap.com/docs/v3/GSAP/UtilityMethods/normalize()

### interpolate(start, end, progress?)

Interpolates between two values. Handles numbers, colors, and objects with matching keys.

```javascript
gsap.utils.interpolate(0, 100, 0.5);       // 50
gsap.utils.interpolate("#ff0000", "#0000ff", 0.5); // mid color
gsap.utils.interpolate({ x: 0, y: 0 }, { x: 100, y: 50 }, 0.5); // { x: 50, y: 25 }
```

**Docs:** https://gsap.com/docs/v3/GSAP/UtilityMethods/interpolate()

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

**Docs:** https://gsap.com/docs/v3/GSAP/UtilityMethods/random()

### snap(snapTo, value?)

Snaps to nearest multiple or array element.

```javascript
gsap.utils.snap(10, 23);     // 20
gsap.utils.snap(0.25, 0.7);  // 0.75
gsap.utils.snap([0, 100, 200], 150); // 100 or 200 (nearest)
```

In tweens: `gsap.to(".x", { x: 200, snap: { x: 20 } })`.

**Docs:** https://gsap.com/docs/v3/GSAP/UtilityMethods/snap()

### shuffle(array)

```javascript
gsap.utils.shuffle([1, 2, 3, 4]); // e.g. [3, 1, 4, 2]
```

**Docs:** https://gsap.com/docs/v3/GSAP/UtilityMethods/shuffle()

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

**Docs:** https://gsap.com/docs/v3/GSAP/UtilityMethods/distribute()

## Units and Parsing

### getUnit(value)

Returns the unit string: `"px"`, `"%"`, `"deg"`.

```javascript
gsap.utils.getUnit("100px");   // "px"
gsap.utils.getUnit(42);        // ""
```

**Docs:** https://gsap.com/docs/v3/GSAP/UtilityMethods/getUnit()

### unitize(wrappedFn, unit?)

Wraps a utility to accept values with units, strips/re-adds the unit.

```javascript
const wrap = gsap.utils.wrap(0, 100);
const unitWrapped = gsap.utils.unitize(wrap);
unitWrapped("150px"); // "50px"
```

**Docs:** https://gsap.com/docs/v3/GSAP/UtilityMethods/unitize()

### checkPrefix(property)

Returns vendor-prefixed CSS property if needed, or `null`.

```javascript
gsap.utils.checkPrefix("transform");   // "transform"
gsap.utils.checkPrefix("unsupported"); // null
```

**Docs:** https://gsap.com/docs/v3/GSAP/UtilityMethods/checkPrefix()

### splitColor(color, returnHSL?)

Converts color string to `[r, g, b]` or `[h, s, l]` array.

```javascript
gsap.utils.splitColor("red");                    // [255, 0, 0]
gsap.utils.splitColor("#6fb936");                // [111, 185, 54]
gsap.utils.splitColor("rgba(204, 153, 51, 0.5)"); // [204, 153, 51, 0.5]
gsap.utils.splitColor("#6fb936", true);          // [94, 55, 47] (HSL)
```

**Docs:** https://gsap.com/docs/v3/GSAP/UtilityMethods/splitColor()

## Arrays and Collections

### selector(scope)

Returns a scoped selector function that only finds **descendants** of the given element. Accepts Element, selector string, React ref, Angular ElementRef, or Vue `$el`.

```javascript
// Vanilla — pass element directly
const q = gsap.utils.selector(myElement);
q(".box");        // array of .box inside myElement
gsap.to(q(".circle"), { x: 100 });

// React — accepts ref directly; auto-checks .current when re-rendered
const q = gsap.utils.selector(containerRef);
useGSAP(() => {
  gsap.to(q(".card"), { opacity: 1, stagger: 0.05 });
}, { scope: containerRef });

// Returns Array (not NodeList) — access .filter(), .map(), .forEach()
const items = q(".item");
items.forEach(el => gsap.from(el, { y: 20 }));
```

> **Why not `document.querySelectorAll(".class")`?** — Scoping prevents animating all elements with the same class across multiple instance renders.

**Docs:** https://gsap.com/docs/v3/GSAP/UtilityMethods/selector()

### toArray(value, scope?)

Converts selector string, NodeList, or element to a real array.

```javascript
gsap.utils.toArray(".item");           // array
gsap.utils.toArray(".item", container); // scoped
```

**Docs:** https://gsap.com/docs/v3/GSAP/UtilityMethods/toArray()

### pipe(...functions)

Composes functions: `pipe(f1, f2, f3)(value)` returns f3(f2(f1(value))). Chains reusable utility functions into a single transform pipeline.

```javascript
// Basic pipeline: clamp → map → snap
const transformer = gsap.utils.pipe(
  gsap.utils.clamp(0, 100),
  gsap.utils.mapRange(0, 100, 0, window.innerWidth),
  gsap.utils.snap(20)
);
transformer(25.874); // clamped, mapped, snapped in one call
```

**Docs:** https://gsap.com/docs/v3/GSAP/UtilityMethods/pipe()

### wrap(min, max, value?) / wrap(array, index?)

Wraps value into range or cycles through array elements.

```javascript
gsap.utils.wrap(0, 360, 370);  // 10
gsap.utils.wrap(0, 360, -10);   // 350

const colors = ["red", "green", "blue"];
gsap.utils.wrap(colors, 5); // "blue" (index 5 → index 2)
```

**Docs:** https://gsap.com/docs/v3/GSAP/UtilityMethods/wrap()

### wrapYoyo(min, max, value?) / wrapYoyo(array, index?)

Wraps with yoyo (bounces at ends).

```javascript
gsap.utils.wrapYoyo(0, 100, 150); // 50 (bounces back)
gsap.utils.wrapYoyo(states, 4); // array cycling with yoyo direction
```

**Docs:** https://gsap.com/docs/v3/GSAP/UtilityMethods/wrapYoyo()

> **Note:** `wrapYoyo()` utility is unaffected by any tween-level yoyo changes. Use for values that bounce at range limits.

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
- ✅ Use **gsap.utils.selector(scope)** in components so selectors are scoped (accepts React refs directly, checks `.current` on re-render)
- ✅ Use **pipe** to chain transforms: `clamp → mapRange → snap` (powerful data transformation pipeline)

## SplitText Compatibility Note

SplitText v3.13 breaking changes (affects if using gsap.utils with SplitText elements):

- **`position: 'absolute'` removed** — SplitText no longer wraps children in absolutely positioned elements. Use transforms (gsap.utils provides `wrap`, `snap` for positioning) rather than top/left.
- **`lineThreshold` removed** — line detection is now algorithmic, not threshold-based.
- **Class name incrementing is per-element** — auto-incremented classes like `wordsClass: 'word++'` restart per target element (not cumulative across all targets).

> **Refs:** https://gsap.com/blog/3-13#splittext-rewrite

## Do Not

- ❌ Assume **mapRange** / **normalize** handle units — they work on numbers only
- ❌ Override or rely on undocumented behavior

## Helper Functions Standalone (v3.15+)

GSAP 3.15 añadió standalone helpers que se importan con `import { name } from "gsap/helpers"` o desde CDN.

| Helper | Docs | Uso en CryptoDuels |
|--------|------|-------------------|
| `easeToLinear` | [link](https://gsap.com/docs/v3/HelperFunctions/helpers/easeToLinear) | Estima el progress lineal donde una ease alcanza un valor — timing preciso de reveals |
| `FLIP` | [link](https://gsap.com/docs/v3/HelperFunctions/helpers/FLIP) | FLIP animations para reordenar DOM sin layout thrashing — lobby grid reorden |
| `getScrollPosition` | [link](https://gsap.com/docs/v3/HelperFunctions/helpers/getScrollPosition) | Scroll a posición exacta de un ScrollTrigger — nav a sección desde CTA |
| `seamlessLoop` | [link](https://gsap.com/docs/v3/HelperFunctions/helpers/seamlessLoop) | Infinite scrolling banners sin costura — partner logos en landing |
| `stopOverscroll` | [link](https://gsap.com/docs/v3/HelperFunctions/helpers/stopOverscroll) | Previene bounce de scroll en iOS Safari — landing mobile |
| `LottieScrollTrigger` | [link](https://gsap.com/docs/v3/HelperFunctions/helpers/LottieScrollTrigger) | Anima Lottie atado a scroll — landing page (si se integra Lottie) |
| `trackDirection` | [link](https://gsap.com/docs/v3/HelperFunctions/helpers/trackDirection) | Detecta dirección del playhead sin `onReverse` — replay de animaciones |
| `getScrollLookup` | [link](https://gsap.com/docs/v3/HelperFunctions/helpers/getScrollLookup) | Mapea elementos → posición scroll (ScrollTrigger-aware) — responsive |
| `callAfterResize` | [link](https://gsap.com/docs/v3/HelperFunctions/helpers/callAfterResize) | Handler resize debounce — calcular layout responsivo de animaciones |
| `progressiveBuild` | [link](https://gsap.com/docs/v3/HelperFunctions/helpers/progressiveBuild) | Timeline builder paso a paso — revelar secciones de landing progresivamente |
| `imageSequenceScrub` | [link](https://gsap.com/docs/v3/HelperFunctions/helpers/imageSequenceScrub) | Canvas image sequence scrub al scroll — frame-by-frame animation |
| `formatNumber` | [link](https://gsap.com/docs/v3/HelperFunctions/helpers/formatNumber) | Números con comas/decimales — counters de stats (total duels, prize pool) |
| `killChildTweensOf` | [link](https://gsap.com/docs/v3/HelperFunctions/helpers/killChildTweensOf) | Mata tweens de descendientes — cleanup de componentes React al desmontar |
| `pluckRandomFrom` | [link](https://gsap.com/docs/v3/HelperFunctions/helpers/pluckRandomFrom) | Pluck aleatorios sin repetición — secuenciar elementos únicos |
| `weightedRandom` | [link](https://gsap.com/docs/v3/HelperFunctions/helpers/weightedRandom) | Select con pesaje via ease curve |
| `getDirectionalSnapFunc` | [link](https://gsap.com/docs/v3/HelperFunctions/helpers/getDirectionalSnapFunc) | Snap con eje definido — animaciones con sentido |
| `getNestedLabelTime` | [link](https://gsap.com/docs/v3/HelperFunctions/helpers/getNestedLabelTime) | Tiempo de label anidado en timeline — nesting de animaciones complejas |
| `bgSize` | [link](https://gsap.com/docs/v3/HelperFunctions/helpers/bgSize) | Cambia background-size animado — hero section transitions |
| `smoothOriginChange` | [link](https://gsap.com/docs/v3/HelperFunctions/helpers/smoothOriginChange) | Cambia transformOrigin sin salto — scale animations en elementos |
| `compensatedSkew` | [link](https://gsap.com/docs/v3/HelperFunctions/helpers/compensatedSkew) | Skew sin desplazamiento — efectos de parallax |
| `addWeightedEases` | [link](https://gsap.com/docs/v3/HelperFunctions/helpers/addWeightedEases) | Combina multiple eases con pesos — easing curves custom compuestas |
| `blendEases` | [link](https://gsap.com/docs/v3/HelperFunctions/helpers/blendEases) | Mezcla dos eases en progress — transiciones entre eases |
| `anchorsToProgress` | [link](https://gsap.com/docs/v3/HelperFunctions/helpers/anchorsToProgress) | Mapea anchor elements a progress values — scroll-linked custom |
| `alignOrigins` | [link](https://gsap.com/docs/v3/HelperFunctions/helpers/alignOrigins) | Alinea transform-origins entre elementos — grid animations |
| `nestedLinesSplit` | [link](https://gsap.com/docs/v3/HelperFunctions/helpers/nestedLinesSplit) | SplitText lines en elementos anidados — text reveals en cards |
| `splitTextAnimator` | [link](https://gsap.com/docs/v3/HelperFunctions/helpers/splitTextAnimator) | Crea SplitText con animaciones anidadas — text reveals con timeline |
| `splitArabicText` | [link](https://gsap.com/docs/v3/HelperFunctions/helpers/splitArabicText) | SplitText respetando forma de letras árabes — i18n futuro |
| `tickGSAPWhileHidden` | [link](https://gsap.com/docs/v3/HelperFunctions/helpers/tickGSAPWhileHidden) | Forz update GSAP en tab oculta — tab switch recovery |

```javascript
// Import desde gsap/helpers (3.15+)
import {
  easeToLinear, FLIP, getScrollPosition, seamlessLoop,
  stopOverscroll, trackDirection, getScrollLookup,
  callAfterResize, progressiveBuild, formatNumber,
  killChildTweensOf, pluckRandomFrom, weightedRandom,
  getDirectionalSnapFunc
} from "gsap/helpers";

// FLIP: reordenar lobby grid sin layout thrashing
FLIP(".player-card", {
  onComplete: () => {
    // animation completes, card is in new position
  }
});

// stat counter con formato (1,000 vs 1000)
gsap.to({ val: 0 }, {
  val: 15240,
  duration: 2,
  onUpdate: function() {
    this.targets()[0].textContent = formatNumber(Math.round(this.targets()[0].val).toString());
  }
});

// cleanup al desmontar componente React (React 19)
return () => { killChildTweensOf(containerRef.current); };

// infinite scroll banner (landing page)
seamlessLoop(".banner-item", { amount: "auto", x: "100%" }, (items) => {
  gsap.to(items, { x: "-50%", duration: 10, ease: "none", repeat: -1 });
});

// iOS scroll bounce (landing mobile)
stopOverscroll();

// track playhead direction para replay de animaciones
gsap.ticker.add(() => {
  if (myAnimation && trackDirection(myAnimation) !== "forward") {
    // playhead reversed — handle accordingly
  }
});

// progressiveBuild: revelar secciones de landing paso a paso
progressiveBuild([
  () => gsap.from(".hero", { opacity: 0, y: 30 }),
  () => gsap.from(".features", { opacity: 0, stagger: 0.1 }),
  () => gsap.from(".cta", { opacity: 0, scale: 0.9 })
]);
```

Referencia completa de helpers: https://gsap.com/docs/v3/HelperFunctions/

## See Also

- Utility Methods (gsap.utils): https://gsap.com/docs/v3/GSAP/UtilityMethods/
- GSAP & React: https://gsap.com/resources/React
- Cheatsheet: https://gsap.com/cheatsheet
- AI Skills: https://github.com/greensock/gsap-skills
