---
name: gsap-performance
description: >-
  GSAP animation performance optimization — transforms over layout, will-change, quickTo,
  batching, ticker, gsap.config(force3D, autoSleep, units), lagSmoothing,
  mobile perf, React 19 Compiler interaction, prefers-reduced-motion,
  easeReverse (3.15+), clamp() for ScrollTrigger start values.
  CryptoDuels: mobile gaming performance critical, stray tween prevention, RAF ticker.
  Triggers: gsap performance, jank, FPS, 60fps, will-change, quickTo, animation optimization, callAfterResize, resize debounce, easeReverse.
trigger: "cuando optimices rendimiento de animaciones GSAP o investigues jank/fps"
scope: frontend
auto_invoke:
  - "optimizar animación GSAP"
  - "jank animación"
  - "60fps animación"
  - "quickTo mouse"
allowed-tools: Read, Edit, Write, Glob, Grep, Bash
metadata:
  version: "GSAP 3.15.1 / @gsap/react 2.1.2 / React 19.3.1 / Next.js 16.4.5"
  last_verified: "2026-11-30"
  filePattern:
    - "**/gsap*"
    - "**/animation*"
    - "**/performance*"
  bashPattern:
    - "gsap"
    - "performance"
  priority: 55
---

> Actualizado 2026-11-30. gsap **3.15.1** (`latest` en npm), `@gsap/react` **2.1.2** (peerDeps `gsap ^3.12.5`, `react >=17`) [verified] https://registry.npmjs.org/gsap · https://registry.npmjs.org/@gsap/react.
> 3.15.1 corrige el ticker: en 3.15.0 con `overlap >= _gap` se sumaban 4ms extra al siguiente frame; 3.15.1 los elimina (`? 4 :` -> `? 0 :` en `_nextTime`) [verified] diff de `gsap-core.js` entre los tarballs 3.15.0 y 3.15.1 (https://registry.npmjs.org/gsap/-/gsap-3.15.1.tgz).
> `easeReverse` reemplaza a `yoyoEase`, deprecado en 3.15.0 (GSAP lo traduce internamente, es retrocompatible) [verified] https://gsap.com/blog/3-15/.
> **No migrar a 4.0.0-beta.5** (dist-tag `beta`; verificado 2026-11-30 contra https://registry.npmjs.org/gsap — el dist-tag `next` es obsoleto y apunta a 3.0.0-beta.11 de 2019): el peer `gsap ^3.12.5` de `@gsap/react` 2.1.2 no lo admite. Pin del repo: `gsap ^3.15.1` (`apps/web/package.json`).

# GSAP Performance

## When to Use This Skill

Apply when optimizing GSAP animations for smooth 60fps, reducing layout/paint cost, or when the user asks about performance, jank, or best practices for fast animations.

**Related skills:** Build animations with **gsap-core** (transforms, autoAlpha) and **gsap-timeline**; for ScrollTrigger performance see **gsap-scrolltrigger**.

## Prefer Transform and Opacity

Animating **transform** (`x`, `y`, `scaleX`, `scaleY`, `rotation`, `rotationX`, `rotationY`, `skewX`, `skewY`) and **opacity** keeps work on the compositor and avoids layout and most paint.

- ✅ Prefer: **x**, **y**, **scale**, **rotation**, **opacity**.
- ❌ Avoid: **width**, **height**, **top**, **left**, **margin**, **padding** (trigger layout → jank).

GSAP's **x** and **y** use transforms (translate) by default; use them instead of **left**/**top**.

## will-change

```css
will-change: transform;
```

**Warning:** Overuse consumes excessive GPU memory — each promoted layer takes VRAM. Apply only to elements that actually animate, and reset after completion:

```css
element.style.willChange = "auto";
```

## `gsap.config()` — Global Performance Configuration

Configure GSAP-wide behavior once at app initialization:

```typescript
gsap.config({
  force3D: "auto",      // 3D during animation, 2D at end (default)
                        // true = always 3D (keeps GPU layer, costs VRAM)
                        // false = always 2D (less VRAM, loses hardware layer)
  autoSleep: 120,       // Default: 120 frames (~2s). Lower on mobile for battery
  nullTargetWarn: false, // Silence warnings in prod when targets unmount before tween fires
  units: { left: "%", top: "%" }, // Override default px units per property
});
```

### `force3D` values

| Value | Behavior | When to use |
|-------|----------|-------------|
| `"auto"` (default) | 3D during, 2D at end | Most cases |
| `true` | Always 3D | Elements that animate repeatedly |
| `false` | Always 2D | Scrolling lists on mobile; too many GPU layers |

### `autoSleep` — Battery-aware ticker shutdown

GSAP pauses the internal RAF loop when no active tweens exist. Reduce on mobile:

```typescript
gsap.config({ autoSleep: 60 }); // ~1s idle → pause RAF to save battery
```

## `gsap.ticker` — RAF Integration

```typescript
const onTick = (time: number, deltaTime: number, frame: number) => {
  // time = segundos desde el arranque del ticker; deltaTime = MILISEGUNDOS desde el tick anterior
  customParticleUpdate(deltaTime / 1000);
};
gsap.ticker.add(onTick);
gsap.ticker.remove(onTick); // MUST remove on cleanup — leaks otherwise
```

Firma real: `gsap.ticker.add(callback, once?, prioritize?)` — solo esos dos opcionales (`once` se autoelimina, `prioritize` entra al frente de la cola). **No existe** un tercer parámetro `AbortSignal` [verified] https://gsap.com/docs/v3/GSAP/gsap.ticker/ (`src/gsap-core.js`: `add: function add(callback, once, prioritize)`). Fuente del `deltaTime` en ms: misma doc, apartado de argumentos.

### `gsap.ticker.fps()` — Cap frame rate

Still valid in GSAP 3.15 (no deprecation notice). Caps the internal RAF loop:

```typescript
gsap.ticker.fps(30); // lower CPU/GPU load on weak devices
```

### `gsap.ticker.lagSmoothing()` — Handle CPU spikes

When CPU bogs down, GSAP by default jumps time forward to catch up — causing teleport.

```typescript
// Default: threshold=500ms, adjustedLag=33ms
gsap.ticker.lagSmoothing(500, 33);

// DISABLE when using smooth-scroll libraries (Lenis, Locomotive)
gsap.ticker.lagSmoothing(0);
```

### Cleanup in React

`gsap.context()` (lo que `useGSAP` usa por dentro) **no** registra listeners del ticker: `revert()` no los elimina. Devuélvelo desde el propio hook:

```tsx
useGSAP(() => {
  gsap.ticker.add(onTick);
  return () => gsap.ticker.remove(onTick);
}, { scope: containerRef });
```

Para un callback de un solo frame no hace falta teardown: `gsap.ticker.add(onTick, true)`.

### Tick while tab is hidden (optional)

```typescript
// Helper oficial (receta copiable, no es API del core) [verified]
// https://gsap.com/docs/v3/HelperFunctions/helpers/tickGSAPWhileHidden
// CryptoDuels: NO usar en la landing mobile — fuerza ~2fps de CPU con la pestaña oculta, contra el objetivo de bateria.
function tickGSAPWhileHidden(enable: boolean) {
  if (!enable) {
    document.removeEventListener("visibilitychange", tickGSAPWhileHidden._fn);
    return clearInterval(tickGSAPWhileHidden._id);
  }
  const onChange = () => {
    clearInterval(tickGSAPWhileHidden._id);
    if (document.hidden) {
      gsap.ticker.lagSmoothing(0);
      tickGSAPWhileHidden._id = setInterval(gsap.ticker.tick, 500); // ~2fps
    } else {
      gsap.ticker.lagSmoothing(500, 33);
    }
  };
  document.addEventListener("visibilitychange", onChange);
  tickGSAPWhileHidden._fn = onChange;
  onChange();
}
```

## React 19 Compiler Interaction

**The React Compiler does NOT auto-clean GSAP side effects.** It optimizes renders and memoization, but GSAP tweens are imperative side effects.

This means `useGSAP({ scope: ref })` remains MANDATORY in React 19:

```tsx
// BAD — leaks even with React Compiler active
useEffect(() => { gsap.to(".box", { x: 100, duration: 2 }); }, []);

// GOOD — useGSAP provides gsap.context() cleanup automatically
useGSAP(() => { gsap.to(".box", { x: 100, duration: 2 }); }, { scope: containerRef });
```

### `revertOnUpdate` — Prevent redundant RAF cycles (CRITICAL for performance)

When a component re-renders with new props/dependencies, the React Compiler may re-execute `useGSAP`. Without `revertOnUpdate`, stale tweens can fire, creating overlapping animations that duplicate RAF work and cause jank.

```tsx
// BAD — con dependencies, el tween viejo sobrevive al cambio de dep → doble RAF
useGSAP(() => { gsap.to(".el", { x: position, duration: 0.5 }); },
  { dependencies: [position], scope: ref });

// GOOD — revertOnUpdate revierte el tween obsoleto antes de crear el nuevo
useGSAP(() => { gsap.to(".el", { x: position, duration: 0.5 }); },
  { dependencies: [position], revertOnUpdate: true, scope: ref });
```

- `revertOnUpdate` **por defecto es `false`**: en `@gsap/react` 2.1.2 el cleanup se difiere al unmount cuando hay `dependencies` (`deferCleanup = dependencies.length && !revertOnUpdate;`) [verified] `src/index.js` del tarball https://registry.npmjs.org/@gsap/react/-/react-2.1.2.tgz y https://gsap.com/resources/React/. Hay que ponerlo explícito o los tweens obsoletos se acumulan.
- El Compiler no infiere deps para un hook imperativo: declara `dependencies` siempre que la animación dependa de props/estado.

## React Unmount Leaks

The #1 GSAP performance bug in React is stray tweens from unmounted components:

```tsx
// BAD — tween outlives the component
useEffect(() => { gsap.to('.box', { x: 100, duration: 2 }); }, []);

// GOOD — useGSAP auto-cleans up
useGSAP(() => { gsap.to('.box', { x: 100, duration: 2 }); }, { scope: containerRef });
```

- Every `gsap.to/from/fromTo` outside `useGSAP` or `gsap.context()` leaks
- Leaked tweens animate invisible DOM nodes → wasted CPU cycles

## Frequently Updated Properties

Prefer **gsap.quickTo()** for properties updated often (mouse followers, scroll-linked):

```javascript
let xTo = gsap.quickTo("#id", "x", { duration: 0.4, ease: "power3" });
let yTo = gsap.quickTo("#id", "y", { duration: 0.4, ease: "power3" });

document.querySelector("#container").addEventListener("mousemove", (e) => {
  xTo(e.pageX);
  yTo(e.pageY);
});
```

## `callAfterResize()` — Resize Debounce

**No es API del core ni existe un paquete `@gsap/utils`** (npm devuelve 404 para ese nombre). Es una *helper function* oficial: se copia en el proyecto [verified] https://gsap.com/docs/v3/HelperFunctions/helpers/callAfterResize.

```javascript
// Helper oficial — copiar tal cual en el proyecto (no hay import)
function callAfterResize(func, delay) {
  let dc = gsap.delayedCall(delay || 0.2, func).pause(),
      handler = () => dc.restart(true);
  window.addEventListener("resize", handler);
  return handler; // para window.removeEventListener() en el cleanup
}

// Uso en la landing: recalcular medidas una vez que el usuario deja de redimensionar
const handler = callAfterResize(() => ScrollTrigger.refresh());
// cleanup: window.removeEventListener("resize", handler)
```

`gsap.config()` devuelve `undefined` y no tiene `.refresh()`: refrescar ScrollTrigger es `ScrollTrigger.refresh()` [verified] https://gsap.com/docs/v3/Plugins/ScrollTrigger/static.refresh().

## Mobile Performance

CryptoDuels targets mobile Ronin Wallet users — performance is critical:

```typescript
gsap.config({
  force3D: "auto",
  autoSleep: 60,     // 1s idle → pause RAF loop to save battery
});
```

- Reduce stagger count on mobile to limit batch sizes — read the condition with plain `window.matchMedia(...)` inside `useGSAP`, **not** the `gsap.matchMedia()` wrapper (see next section: the wrapper is retired in the landing)
- Disable parallax/scrub on low-end devices via `prefers-reduced-motion`
- `force3D: false` when animating many scroll-list items — too many GPU layers
- Cap to 30fps on battery-critical paths: `gsap.ticker.fps(30)`

### `prefers-reduced-motion` — `window.matchMedia` guard, not `gsap.matchMedia()`

`gsap.matchMedia()` is the vendor-recommended responsive API in general (https://gsap.com/docs/v3/GSAP/gsap.matchMedia/), **but this landing does not use it**: the wrapper was removed after its callback failed to fire under Turbopack/React 19 in production and the animations silently never ran (`apps/web/src/landing/gsap-patterns.test.tsx` header note: "matchMedia wrapper was removed to fix GSAP not rendering in production"). That is a repo decision, not a GSAP limitation.

The repo pattern is a direct `window.matchMedia` guard inside the `useGSAP` callback — zero the duration, never skip rendering:

```tsx
useGSAP(() => {
  const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const duration = prefersReduced ? 0 : 0.8; // zero out; no branching tweens, no skipped render

  gsap.to('.hero', { x: 200, duration, ease: 'power3.out' });
  gsap.to('.card', { y: -20, stagger: 0.05, duration });
}, { scope: containerRef });
```

- One `matchMedia` read per effect run: no media-query listener and no `mm.revert()` to manage — cheaper than the wrapper's context bookkeeping.
- `duration: 0` still creates the tween (state ends correct) without animating; that is the point of zeroing instead of `if (prefersReduced) return`.
- Do not reintroduce `gsap.matchMedia()` in the landing without reproducing the regression first. The failing case is recorded in **gsap-scrolltrigger** and **gsap-react**.
- `gsap.matchMedia()` remains the right API for responsive setups *outside* the landing (see **gsap-core** / **gsap-scrolltrigger**).

## `easeReverse` — Yoyo Performance (GSAP 3.15+)

`easeReverse` defines a different ease for the reverse direction, replacing the deprecated `yoyoEase` property.

**Mecánica real:** GSAP recalcula el easing desde el punto exacto donde cambió la dirección del playhead y lo aplica a la distancia restante, así que funciona incluso si interrumpes el tween a medias [verified] https://gsap.com/blog/3-15/.

```typescript
// GSAP 3.15+ — single tween, two easings
gsap.to(".coin", {
  rotation: 360,
  duration: 0.6,
  yoyo: true,
  ease: "power1.in",        // forward: slow start
  easeReverse: "power1.out", // reverse: fast start (coin flip feels natural)
});

// Before 3.15 — yoyoEase (deprecated)
gsap.to(".coin", {
  rotation: 360,
  duration: 0.6,
  yoyo: true,
  yoyoEase: "power1.out",   // deprecated in 3.15
});
```

**CryptoDuels use case:** toggles y drawers de la landing (menú, filtros, modal de conexión). Las animaciones de juego van con Framer Motion, no con GSAP.

## Viewport-dependent `start` / `end`

Una función en `start` se evalúa **al crear el ScrollTrigger y cada vez que el scroller se redimensiona** (refresh), no en cada tick de scroll [verified] https://gsap.com/docs/v3/Plugins/ScrollTrigger/ (propiedad `start`, tipo `Function`).

```typescript
// BAD — string cacheado: queda obsoleto tras resize/orientation change
start: "top 80%",

// GOOD — se recalcula en cada refresh; gsap.utils.clamp evita valores extremos
start: () => `top ${gsap.utils.clamp(window.innerHeight * 0.8, 50, 800)}px`,
```

- `clamp` vive en `gsap.utils`, no en el scope global [verified] https://gsap.com/docs/v3/GSAP/gsap.utils/
- Si el tween interno también cacheó valores, `invalidateOnRefresh: true` los descarta en cada refresh [verified] misma página de ScrollTrigger
- No es un anti-jank de scroll: es corrección tras resize. El coste por scroll lo quita `scrub` bien afinado, no `clamp`

## Best Practices

- ✅ Animate **transform** and **opacity**; use **will-change** only on actively animating elements
- ✅ Configure `gsap.config({ autoSleep, force3D })` once at app init
- ✅ Use `gsap.ticker.lagSmoothing(0)` when integrating smooth-scroll libraries
- ✅ Use **stagger** instead of many separate tweens with manual delays
- ✅ Use **gsap.quickTo()** for frequently updated properties
- ✅ Always use `useGSAP({ scope: ref })` in React — even with React 19 Compiler active
- ✅ Usa `revertOnUpdate: true` cuando la animación dependa de props que cambian — sin el flag (default `false` en `@gsap/react` 2.1.2) el tween viejo sobrevive al cambio de dep
- ✅ Versión: `gsap ^3.15.1` + `@gsap/react ^2.1.2`, sin tocar `4.0.0-beta.*`
- ✅ Limpia listeners del ticker con `gsap.ticker.remove(fn)` (o `gsap.ticker.add(fn, true)` para un solo frame) — `gsap.context()` no los revierte
- ✅ Recuerda: `deltaTime` del ticker va en **ms**, `time` en segundos
- ✅ Support `prefers-reduced-motion` with a `window.matchMedia('(prefers-reduced-motion: reduce)')` guard inside `useGSAP` — in the landing never the `gsap.matchMedia()` wrapper
- ✅ Usa la helper `callAfterResize()` (copiada, no importada) para trabajo caro post-resize, y `ScrollTrigger.refresh()` para recalcular posiciones
- ✅ Use `easeReverse` (3.15+) instead of `yoyoEase` for direction-specific easing — single tween, less RAF overhead
- ✅ Use `clamp()` for ScrollTrigger start values to prevent extreme reflow on resize

## Extra

- GSAP 3.13+ is **100% free** — no Club GSAP, all plugins on npm free ([GSAP Blog 3.13](https://gsap.com/blog/3-13), [Webflow Blog](https://webflow.com/blog/gsap-becomes-free))

## Do Not

- ❌ Animate **width**/**height**/**top**/**left** for movement when **x**/**y**/**scale** achieve the same
- ❌ Set **will-change** or **force3D: true** on every element "just in case" — excessive GPU layers
- ❌ `import { callAfterResize } from "@gsap/utils"` — ese paquete no existe; la helper se copia al proyecto
- ❌ Pasar un `AbortSignal` a `gsap.ticker.add()` — la firma es `(callback, once?, prioritize?)`; el tercer argumento se interpreta como `prioritize`
- ❌ Tratar `deltaTime` como segundos — son milisegundos
- ❌ Create hundreds of overlapping tweens or ScrollTriggers without testing on low-end devices
- ❌ Ignore cleanup; stray tweens and ticker listeners keep running
- ❌ Assume the React Compiler handles GSAP cleanup — it doesn't
- ❌ Omitir `revertOnUpdate: true` con props cambiantes — `false` es el default y los tweens obsoletos se acumulan → jank
- ❌ Use `gsap.ticker.lagSmoothing()` while using scroll-synced libraries without first calling `lagSmoothing(0)`
- ❌ Use deprecated `yoyoEase` — use `easeReverse` (3.15+) instead
- ❌ Wrap landing animations in `gsap.matchMedia()` — the callback did not fire under Turbopack/React 19 in prod; guard with `window.matchMedia` instead
- ❌ Use cached viewport values in ScrollTrigger `start` — use `clamp()` or function-based values
