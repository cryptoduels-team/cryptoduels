---
name: gsap-utils
description: >-
  GSAP utility functions — clamp, mapRange, normalize, interpolate, random, snap, distribute,
  shuffle, wrap, wrapYoyo, pipe, toArray, selector. 17 métodos oficiales de gsap.utils; los
  helper functions extra son snippets copiables (gsap/helpers NO existe).
  Mathematical helpers for animation values.
  CryptoDuels: GSAP solo en apps/web/src/landing/; mapRange/snap/distribute son patrones previstos, no implementados.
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
  verified: "2026-11-30"
  last_updated: "2026-11-30"
  filePattern:
    - "**/gsap*"
    - "**/animation*"
  bashPattern:
    - "gsap.utils"
    - "gsap/helpers"
    - "easeToLinear"
  priority: 55
---

> Actualizado 2026-11-17: gsap **3.15.1** sigue siendo `latest` (publicado 2026-11-04) https://registry.npmjs.org/gsap. `4.0.0-beta.5` es pre-release en el tag `beta` — **no migrar** (mismo registry). `@gsap/react` **2.1.2**, peerDep `react >=17` https://registry.npmjs.org/@gsap/react. Cero advisories https://github.com/greensock/GSAP/security/advisories.
>
> Re-verificado 2026-11-30 contra el registry (https://registry.npmjs.org/gsap): sin cambios en stable (3.15.1); la beta avanza 4.0.0-beta.4 → 4.0.0-beta.5. Seguimos en 3.15.x: la beta de GSAP 4 no es un destino de migración para este repo.
>
> **Corrección 2026-11-17 (breaking, afecta a runtime):** la versión anterior de esta skill afirmaba `import { ... } from "gsap/helpers"`. Ese entry point **no existe**: el tarball de gsap 3.15.1 tiene 179 archivos y ninguno es `helpers.js` / `helpers/index.js` (listado completo https://data.jsdelivr.com/v1/packages/npm/gsap@3.15.1). Los helpers son **snippets copiables** de https://gsap.com/docs/v3/HelperFunctions/ — el propio código fuente del helper se muestra en su página, p. ej. https://gsap.com/docs/v3/HelperFunctions/helpers/callAfterResize. Un `import` de `gsap/helpers` lanza module-not-found.
>
> Corrección también de: `easeToLinear()` **sí** está documentado (https://gsap.com/docs/v3/HelperFunctions/helpers/easeToLinear); la nota anterior de "no verificado" era errónea. Y `easeBy()` **no existe** (404 en la ruta de helpers): no añadirlo.

# gsap.utils

## Overview

**gsap.utils** provides pure helpers; no need to register. All are on **gsap.utils** (e.g. `gsap.utils.clamp()`). Tested against **GSAP 3.15.1**.

The official list is 17 methods — `checkPrefix, clamp, distribute, getUnit, interpolate, mapRange, normalize, pipe, random, selector, shuffle, snap, splitColor, toArray, unitize, wrap, wrapYoyo` — and all 17 are documented below. Source: https://gsap.com/docs/v3/GSAP/UtilityMethods/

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

**Dónde vive GSAP en este repo:** solo en `apps/web/src/landing/` (scrolltelling de la landing). La UI in-game usa `motion/react`. Con React Compiler activo no hay `useMemo`/`useCallback` envolviendo valores de utilidades: se calculan inline o en el módulo.

**Estado real de uso (2026-11-17):** hoy el único util en código es `toArray` (`StatsCounter.tsx:30`, `ScrollReveal.tsx:38`, ambos con scope). Los ejemplos siguientes son patrones **previstos, aún no implementados** — no los cites como comportamiento existente.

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
- ❌ `import { x } from "gsap/helpers"` ni `@gsap/utils` — no existen; el import rompe el bundle en runtime (ver sección de helpers)
- ❌ Confundir `gsap.quickTo()` con un util: **no** está en `gsap.utils`. En este repo se consume por el wrapper `quickTo()` de `apps/web/src/landing/gsap-config.ts` (skip de no-ops + prop canónica `rotationY`), doc https://gsap.com/docs/v3/GSAP/gsap.quickTo()
- ❌ Override or rely on undocumented behavior

## Helper Functions Standalone (copy-paste, NO import)

Los helpers extra de GSAP **no forman parte del paquete**: son funciones sueltas cuyo código se copia desde su página de docs. No existe `gsap/helpers`, ni `@gsap/utils`, ni un export equivalente — confirmado contra el listado del tarball 3.15.1 (https://data.jsdelivr.com/v1/packages/npm/gsap@3.15.1) y contra la ausencia de esa mención en la página índice (https://gsap.com/docs/v3/HelperFunctions/).

Procedimiento: abrir la página del helper, copiar el snippet a un módulo del landing (p. ej. `apps/web/src/landing/gsap-helpers.ts`, a crear cuando se necesite el primero) y tiparlo ahí. Cada archivo ≤400 líneas.

> Los 27 helpers del catálogo resuelven (no hay 404). Sus URLs son la fuente primaria de cada snippet. `import` de `gsap/helpers` lanza module-not-found: copiar, nunca importar.

Detalle: references/helpers-catalog.md (tabla de los 27 helpers + ejemplos de uso).

## See Also

- Utility Methods (gsap.utils): https://gsap.com/docs/v3/GSAP/UtilityMethods/
- Helper functions (snippets copiables): https://gsap.com/docs/v3/HelperFunctions/
- gsap.quickTo(): https://gsap.com/docs/v3/GSAP/gsap.quickTo()
- GSAP & React: https://gsap.com/resources/React
- Cheatsheet: https://gsap.com/cheatsheet
- AI Skills: https://github.com/greensock/gsap-skills
