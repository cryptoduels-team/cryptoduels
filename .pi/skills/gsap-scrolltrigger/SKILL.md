---
name: gsap-scrolltrigger
description: >-
  GSAP ScrollTrigger for scroll-linked animations — trigger, scrub, pin, batch, cleanup.
  In CryptoDuels: landing page ONLY (hero reveal, feature stagger, stats counter, parallax).
  Triggers: ScrollTrigger, scroll animation, parallax, pin, scrub, scroll-linked, landing page animation.
trigger: "cuando implementes animaciones scroll con GSAP ScrollTrigger en la landing page"
scope: frontend
auto_invoke:
  - "ScrollTrigger"
  - "scroll animation landing"
  - "parallax GSAP"
  - "pin section on scroll"
allowed-tools: Read, Edit, Write, Glob, Grep, Bash
metadata:
  version: "3.15.1"
  last_verified: "2026-11-30"
  filePattern:
    - "**/landing/**"
    - "**/scroll*"
    - "**/*parallax*"
  bashPattern:
    - "ScrollTrigger"
    - "scroll"
  priority: 65
---

> Actualizado 2026-11-30: gsap **3.15.1** stable current (dist-tag `latest`); `4.0.0-beta.5` es la beta vigente (dist-tag `beta`, NO `next`) y **no se migra** [verified] https://registry.npmjs.org/gsap. 3.15.1 corrige `ScrollTrigger.refresh()` que restauraba una posicion de scroll obsoleta [verified] https://github.com/greensock/GSAP/tags. Registrar ScrollTrigger despues del `<body>`: hacerlo en `<head>` dispara un listener de `DOMContentLoaded` [verified] mismo enlace.
>
> En CryptoDuels el `refresh()` inicial lo programa `apps/web/src/landing/gsap-config.ts` una sola vez sobre `document.fonts.ready` — no anadas timers propios ni `ScrollTrigger.refresh()` en cada componente.

# GSAP ScrollTrigger

## Version

Current stable: **GSAP 3.15.1** — `apps/web/package.json` fija `^3.15.1`. GSAP es 100% free para uso comercial desde la adquisicion por Webflow (2024): https://webflow.com/blog/gsap-becomes-free

**`gsap@4.0.0-beta.5` es pre-release (dist-tag `beta`): NO migrar.** El tag `next` apunta a un `3.0.0-beta.11` obsoleto — no usarlo. No hay changelog de breaking changes publicado para 4.x y el camino estable sigue siendo 3.15.x [verified] https://registry.npmjs.org/gsap

**Breaking change (3.12.7 → 3.13.0):** ScrollTriggers that fire when the bottom of the page reaches the bottom of the viewport may fire earlier than expected — test after upgrading.

**Deprecated (3.15):** `yoyoEase` property removed — use `easeReverse: "power2.in"` on the reversed tween instead. GSAP no longer auto-inverts ease on yoyo.

**New (3.15):** `gsap.utils.easeToLinear()` converts any ease string to a linear ease for simple scroll-driven interpolation. [source](https://gsap.com/docs/v3/gsap/utils/easeToLinear/)

## Setup

Register once at module level (never inside a component):

```typescript
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { useGSAP } from '@gsap/react';

gsap.registerPlugin(ScrollTrigger, useGSAP);
```

That is exactly what the landing components do today (`ScrollReveal.tsx`, `StatsCounter.tsx`, `LandingSmoothProvider.tsx`).

### CryptoDuels wiring — `apps/web/src/landing/gsap-config.ts`

Two constraints the vanilla setup above does not cover:

1. **`gsap` touches `window` on import** → in Node/jsdom the import crashes. `gsap-config.ts` therefore loads core + plugins with `Promise.all` of dynamic imports and calls `registerPlugin` **after all of them resolve** (plugins exposed before registration = `TypeError: p is not a function` crash, prod 2026-10-02). Exports: `initGsap()` (idempotent, already invoked at module eval), `getSplitText()`, `getScrollSmoother()`, `quickTo()`. `ScrollTrigger` has no getter — components import it directly and use it as a tween config.
2. **Fonts race (F5, prod 2026-10-03).** Cached JS arrives before the webfonts, effects measure against the fallback font, then layout shifts on swap and every trigger is misaligned. `scheduleFontsReadyRefresh()` runs `ScrollTrigger.refresh()` **once**, right after registration, chained on `document.fonts.ready`.

Do not re-schedule that refresh elsewhere, and never replace it with `setTimeout(…, 100)` — a fixed delay races the webfonts instead of waiting: https://gsap.com/docs/v3/Plugins/ScrollTrigger/static.refresh()

## Core Properties

Las que se usan en la landing: `trigger`, `start`/`end` (siempre con `clamp()`
cuando el elemento ya está en viewport al cargar), `scrub`, `pin`,
`toggleActions`, `invalidateOnRefresh`, `once` (solo donde el replay se ve roto)
y `markers` (solo dev).

Catálogo completo de las 20 propiedades — `pinSpacing`, `pinReparent`, `pinType`,
`pinnedContainer`, `preventOverlaps`, `refreshPriority`, `fastScrollEnd`,
`containerAnimation`, `scroller`, `horizontal`, `id` — más `clamp()`, start/end
por función y la config completa de `snap` (3.8+): references/scrolltrigger-properties.md

## React/Next.js Pattern (REQUIRED)

**Always use `useGSAP` — never create ScrollTrigger instances outside it.**

```tsx
'use client';
import { useRef } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { useGSAP } from '@gsap/react';

gsap.registerPlugin(useGSAP, ScrollTrigger);

export function AnimatedSection() {
  const sectionRef = useRef<HTMLElement>(null);

  useGSAP(() => {
    gsap.from('.animated-item', {
      y: 60, opacity: 0, duration: 0.8,
      scrollTrigger: { trigger: '.animated-item', start: 'top 80%', once: true },
    });
  }, { scope: sectionRef }); // auto-cleanup on unmount (includes Strict Mode)
}
```

### useGSAP Config Form

```tsx
const { contextSafe } = useGSAP({
  scope: sectionRef,
  dependencies: [endX],
  revertOnUpdate: true,
});
```

- `scope`: React ref, DOM element, or CSS selector string
- `dependencies`: React-like array — recreates animations when values change
- `revertOnUpdate`: default **`false`**. `useGSAP` only defers cleanup (`deferCleanup = dependencies.length && !revertOnUpdate`), so your animations from the previous run are **not reverted** when a dependency changes → stacked tweens and stale ScrollTriggers. Pass `revertOnUpdate: true` explicitly whenever `dependencies` is non-empty. https://gsap.com/resources/React/

```tsx
// dependencies without revertOnUpdate: previous context stays alive
dependencies: [phase],
revertOnUpdate: true, // required in this repo — see HeroReveal.tsx (gsapReady flip)
```

## Start/End Values

- **`clamp()` (3.12+)** en `start`/`end` de todo trigger above-the-fold: sin él,
  dispara antes del scroll 0 y la animación arranca a medias.
- **Función, no string congelado**, cuando el valor depende del layout: `end:
  () => \`+=${card.offsetHeight}\`` recalcula en cada refresh; el string plano se
  queda con el valor del momento de creación.
- `invalidateOnRefresh: true` cuando además quieres que se recalculen los valores
  animados, no solo la posición del trigger.

Ejemplos y formatos: references/scrolltrigger-properties.md

## CryptoDuels Landing Page Patterns

1. **Hero reveal** — `gsap.from` con `stagger` dentro de `useGSAP`, sin
   ScrollTrigger (es on load, no on scroll).
2. **Feature cards** — `ScrollReveal.tsx` escalona los hijos dentro de un solo
   `useGSAP`; `ScrollTrigger.batch` queda para cuando el número de elementos no
   se conoce al escribir el código (`batchMax` responsive incluido).
3. **Stats counter** (`StatsCounter.tsx`) — anima `textContent` directo, con
   `snap: { textContent: 1 }`, `immediateRender: false` e `invalidateOnRefresh`.
4. **Parallax** — un `gsap.to` sobre la capa de fondo con `scrub: true`.
5. **Sección pineada** — la landing **no tiene ninguna hoy**; si añades una,
   `scrollTrigger` va en el **timeline**, nunca en los child tweens.

> **Pin rule**: nunca animes el elemento pineado — solo los hijos del wrapper.

Código exacto de los cinco patrones: references/landing-patterns.md

## Scrub

```javascript
scrollTrigger: { scrub: 1 } // 1 second catch-up lag
```

`scrub: true` = instant catch-up. `scrub: N` = N-second lag. Prefer `scrub: 0.3` over `0.1` — looks identical but costs less CPU.

## ScrollSmoother with Effects

Only one smoother may exist per page. In CryptoDuels it lives in `LandingSmoothProvider.tsx` and follows the vendor registration order (`ScrollSmoother` registered in `gsap-config.ts` after its chunk resolves):

```tsx
ScrollSmoother.create({
  wrapper: '#smooth-wrapper',
  content: '#smooth-content',
  smooth: 0.65,        // seconds to catch up; 1.2 reads as lag, not polish
  normalizeScroll: false,
  smoothTouch: false,
});
```

Repo-specific sequencing (all four are load-bearing):

- **Skip under `prefers-reduced-motion`** — `window.matchMedia('(prefers-reduced-motion: reduce)').matches` guard before creating.
- **Defer two `requestAnimationFrame`s** after first paint, or the full-height wrapper collapses to viewport height after paint and the landing gets a large CLS.
- **Set the wrapper height before GSAP takes over** (`style={{ height }}`) for the same reason.
- Do not add a second `ScrollSmoother.create()` anywhere else — one smoother per page (`LandingSmoothProvider` owns it).

Effects mode (`data-speed` / `data-lag`) exige `effects: true` en
`ScrollSmoother.create()`; la landing **no** lo activa, así que esos atributos
son inertes allí. `lenis` **no** es dependencia de `apps/web` y no se instala:
una sola superficie de smooth-scroll por página (`LandingSmoothProvider`), y
adoptar Lenis exigiría una decisión de admisión (`evaluate-dependency`) más
quitar `ScrollSmoother`.

Config de effects y snippet de Lenis (solo referencia): references/landing-patterns.md

## Mobile & Accessibility

**`ScrollTrigger.matchMedia()` is deprecated since 3.11** — never use it. `gsap.matchMedia()` is the vendor-recommended responsive API in general (https://gsap.com/docs/v3/GSAP/gsap.matchMedia()), **but not in this landing**: the wrapper was removed after its callback failed to fire under Turbopack/React 19 in production and animations never ran (`apps/web/src/landing/gsap-patterns.test.tsx` header note). Do not reintroduce it without reproducing the regression first.

The repo pattern is a direct `window.matchMedia` guard inside the `useGSAP` callback — zero the duration, never skip rendering:

```tsx
useGSAP(() => {
  const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const duration = prefersReduced ? 0 : 0.5;

  gsap.fromTo('.feature-card', { y: 60, autoAlpha: 0 }, {
    y: 0, autoAlpha: 1, duration,
    scrollTrigger: { trigger: '.features', start: 'top 85%', invalidateOnRefresh: true },
  });
}, { scope: sectionRef });
```

- Use `start: 'top 85%'` on mobile (repo standard — every landing trigger uses it)
- Avoid `pin` on mobile unless essential — layout shifts on iOS
- Test on 4x CPU throttle in DevTools
- Re-running triggers (no `once`) is deliberate in `ScrollReveal.tsx`: the reveal replays on scroll-back. Add `once: true` only where replay looks broken.

## ScrollTrigger Static Utilities, observe() y snap

- `ScrollTrigger.isScrolling()` / `isInViewport()` / `labelToScroll()` (3.13+)
- `ScrollTrigger.observe()` (3.14+) — observer de scroll más liviano que un trigger completo
- `snap` (3.8+) — `snapTo`, `duration`, `ease`, `directional`, `snapThreshold`, `inertia`

Ninguna de las tres se usa hoy en la landing, y ninguna autoriza a crear triggers
fuera de `useGSAP`. Firmas y opciones: references/scrolltrigger-utilities.md ·
config completa de `snap`: references/scrolltrigger-properties.md

## Refresh After Dynamic Content

```typescript
ScrollTrigger.refresh(); // after route transitions or when content dimensions change
```

`refresh()` recalculates the start/end of **all** triggers and runs on creation and on resize — it is not evaluated per scroll tick: https://gsap.com/docs/v3/Plugins/ScrollTrigger/static.refresh()

- **Debounce on resize** — don't call on every pixel change.
- **Fonts:** the initial refresh is already chained on `document.fonts.ready` in `gsap-config.ts` (F5 race). Do not add a second one, and never a `setTimeout`-based approximation.
- **Images / lazy content above a trigger:** call `refresh()` after the layout settles, otherwise every trigger below it is measured against the wrong offset.
- `invalidateOnRefresh: true` on the tween is what makes the recalculated start values actually re-read layout; `refresh()` alone only repositions the triggers.

## Known CSS Conflicts

`scroll-behavior: smooth` on `<html>` breaks ScrollTrigger on resize — the browser smooth-scrolls to 0 during `refresh()` instead of jumping instantly. Override it:

```css
html { scroll-behavior: auto !important; }
```

Some libraries (Bootstrap 5.x) set this by default.

## Performance Rules

- **Animate `transform` and `opacity` only** — compositor thread, no layout/paint
- **Use `autoAlpha` instead of `opacity`** — sets `visibility: hidden` when 0
- **Use `gsap.set()` for per-frame updates** — inside scrubbed triggers, `gsap.to` creates micro-tweens per frame; `gsap.set()` writes directly
- **Use `will-change: transform`** in CSS on elements that will animate
- **Cache DOM references** — don't query inside `onUpdate` callbacks
- **Respect `prefers-reduced-motion`** — ship reduced-motion first, animated is enhancement

## Rules

- `ScrollTrigger.refresh()` after DOM/layout changes (debounced on resize)
- Place `scrollTrigger` on the **timeline**, never on child tweens
- Create triggers top-to-bottom in DOM, or set `refreshPriority`
- `invalidateOnRefresh: true` for pixel values that depend on layout
- `once: true` only where replay looks broken — `ScrollReveal.tsx` replays by design
- `invalidateOnRefresh: true` on every landing trigger (repo standard)
- Never combine `scrub` + `toggleActions` — scrub wins
- `anticipatePin: 1` on pinned sections
- `pinnedContainer` required when a pinned element is nested inside another pinned
- **Never `ScrollTrigger.matchMedia()`** (deprecated 3.11); in the landing use a `window.matchMedia` guard, not `gsap.matchMedia()`
- **Prefer `gsap.set()` over `gsap.to()` inside scrub loops**
- **Use `pinRevert: true`** (3.13+) to revert pinned element when inactive

## Anti-Patterns

- NEVER create ScrollTrigger outside `useGSAP` or `gsap.context()` — leaks on unmount
- NEVER use ScrollTrigger in Server Components
- NEVER use ScrollTrigger for in-game/lobby animations — use Framer Motion
- NEVER use `getAll().forEach(t => t.kill())` globally — use `scope` instead
- NEVER hardcode pixel offsets without `invalidateOnRefresh: true`
- NEVER animate the pinned element itself — animate children inside wrapper
- NEVER wrap landing scroll animations in `gsap.matchMedia()` — the callback did not fire under Turbopack/React 19 in prod; guard with `window.matchMedia` instead
- NEVER use `ScrollTrigger.matchMedia()` — deprecated since 3.11
- NEVER use `pinReparent: true` unless truly unavoidable — reparenting to `<body>` is expensive and breaks CSS nesting selectors
- NEVER animate `width`/`height`/`top`/`left` for movement — use `x`/`y`/`scale`
- NEVER set `will-change` on every element — only on elements that actually animate
- NEVER create hundreds of overlapping tweens without testing on low-end devices
- NEVER nest ScrollTriggers inside multiple timeline tweens — one ScrollTrigger per timeline (parent only)
- NEVER use `scroll-behavior: smooth` on `<html>` — breaks ScrollTrigger on resize (causes scroll position to not be instant during `refresh()`)
- NEVER animate same element/property in multiple ScrollTriggers without `immediateRender: false` or `fromTo()` — starting values are cached at creation
- NEVER create pinned ScrollTriggers out of DOM order without `refreshPriority` — pinning changes scroll distance for subsequent triggers

## Manual Cleanup (when useGSAP is not available)

`gsap.context(...)` + `ctx.revert()` en el cleanup, apuntando al `containerRef`.
En el landing `useGSAP` siempre está disponible, así que esto solo aplica a
código no-React. Ejemplo: references/advanced-scenarios.md

## When to Skip GSAP (2026)

- **Simple fade-in on scroll** → CSS `animation-trigger` (Chrome 145+) or IntersectionObserver
- **Progress bars / basic parallax** → native CSS scroll-driven animations (`animation-timeline`)
- **Micro-interactions** → CSS transitions or Framer Motion
- **Reach for GSAP when** you need precise timing, complex sequences, or scroll-velocity reads

## Same Element, Multiple ScrollTriggers / Triggers Out of Order

ScrollTrigger cachea el valor inicial en el momento de creación: si dos triggers
animan la misma propiedad del mismo elemento, el segundo salta a 0 al entrar.
Tres salidas, en orden de preferencia: `immediateRender: false` en el trigger
posterior, `fromTo()` en el posterior, o ambos tweens en un timeline con un solo
ScrollTrigger.

Para pins creados fuera del orden del DOM, `refreshPriority` (mayor = se calcula
antes) — dentro del config del tween, nunca vía `ScrollTrigger.create()`.

Ninguno de los dos casos existe hoy en la landing. Código de las tres salidas y
del `refreshPriority`: references/advanced-scenarios.md

## Lo que NO se puede usar todavía (verificado 2026-11-12)

`@container scroll-state(scrollable: top)` y compañía sustituirían a los listeners
de scroll para headers que se encogen, barras de progreso y sombras de
affordance — pero según BCD están en Chrome 133 con **Safari y Firefox en
`false`**. En este producto eso es un no: el indicador simplemente no aparecería
en Safari. Mientras siga así, GSAP ScrollTrigger es la opción; no cambies a
scroll-state por modernidad.

`@container style(--token: value)` es distinto: Chrome 111, **Safari 18**,
Firefox 151. Ver `tailwind-v4-shadcn`.

## Reference URLs

- Official docs: https://gsap.com/docs/v3/Plugins/ScrollTrigger/
- `ScrollTrigger.refresh()`: https://gsap.com/docs/v3/Plugins/ScrollTrigger/static.refresh()
- `gsap.matchMedia()`: https://gsap.com/docs/v3/GSAP/gsap.matchMedia()
- Common mistakes & tips: https://gsap.com/resources/st-mistakes
- GSAP & React: https://gsap.com/resources/React
- 3.15.0 changelog: https://github.com/greensock/GSAP/releases/tag/3.15.0
- Versions (`latest` 3.15.1 / `beta` 4.0.0-beta.5; `next` = 3.0.0-beta.11 obsoleto): https://registry.npmjs.org/gsap
- Free for commercial use (Webflow, 2024): https://webflow.com/blog/gsap-becomes-free
- Security advisories (none open): https://github.com/greensock/GSAP/security/advisories
