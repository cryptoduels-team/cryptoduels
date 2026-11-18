# ScrollTrigger — catálogo completo de propiedades de configuración

Referencia de propiedades del objeto `scrollTrigger` (GSAP 3.15.1). En CryptoDuels
esto aplica al landing (`apps/web/src/landing/`); las reglas de decisión y los
anti-patrones viven en `SKILL.md`.

| Property | Purpose |
|----------|---------|
| `trigger` | Element defining scroll position |
| `start` / `end` | Format: `"triggerPos viewportPos"` (e.g. `"top 80%"`). Use `clamp()` (3.12+) to prevent off-screen start. Use function `() => \`+=${elem.offsetHeight}\`` for dynamic values |
| `scrub` | Links animation to scroll (`true` or seconds lag) |
| `pin` | Fixes element during active range |
| `pinSpacing` | Add padding for pinned element (`false` disables, `"margin"` uses margin instead of padding) |
| `pinReparent` | Reparents pinned element to `<body>` for correct `position: fixed` when ancestor has `transform`/`will-change` (3.5+, expensive — avoid unless necessary) |
| `pinRevert` | Reverts pinned element to original position when inactive (3.13+) |
| `pinType` | `"fixed"` (default for body scroller) or `"transform"` (for nested scenarios) |
| `pinnedContainer` | Parent element that is also pinned — offsets start/end positions (3.7+) |
| `preventOverlaps` | Forces preceding ScrollTriggers to their end state to avoid overlaps (string groups allowed) |
| `refreshPriority` | Higher values calculated first during refresh — use when creating out-of-order pinned triggers |
| `toggleActions` | Four actions: onEnter, onLeave, onEnterBack, onLeaveBack |
| `toggleClass` | Adds/removes CSS class when trigger toggles active/inactive |
| `fastScrollEnd` | Forces animation to completion on fast leave (default 2500px/s) |
| `markers` | Dev-only visual debugging — remove before production |
| `once` | Kills trigger after first completion (3.15+ batch+pin fix). Prevents replay on SPA back-navigation |
| `invalidateOnRefresh` | Recalculates start values on window resize |
| `containerAnimation` | For fake horizontal scroll |
| `scroller` | Custom scroll container (default: `window`) |
| `horizontal` | `true` for horizontal scrolling setups |
| `id` | Unique identifier for `ScrollTrigger.getById()` |

## Start/end avanzados

### `clamp()` for above-the-fold triggers (3.12+)

Wrap start/end in `clamp()` to prevent off-screen firing when the trigger is already in viewport on load:

```javascript
scrollTrigger: {
  trigger: '.hero',
  start: 'clamp(top bottom)',  // won't fire before scroll position 0
  end: 'clamp(bottom top)',
  scrub: true,
}
```

Any normal string goes inside: `clamp(20px 80%)`. Prevents partially-scrubbed animations at page top.

### Function-based start/end for dynamic values

When start/end depends on element height or viewport size, use a function so it recalculates on refresh:

```javascript
// BAD — hardcoded at creation time, won't update on resize
end: `+=${card.offsetHeight}`;

// GOOD — recalculates on every refresh
end: () => `+=${card.offsetHeight}`;
```

Also set `invalidateOnRefresh: true` on the animation when you want the animated values themselves to recalculate.

## Snap configuration (3.8+)

Full Snap object config:

```javascript
scrollTrigger: {
  trigger: '.snap-section',
  snap: {
    snapTo: 'labels',           // 'labels', 'labels directional', or array of values
    duration: { min: 0.2, max: 3 },  // animation duration bounds
    delay: 0,                    // delay before snap starts
    ease: 'power1',              // easing for snap animation
    directional: false,          // animate in scroll direction
    snapInterval: 100,           // divide section into segments
    snapThreshold: 0.5,          // distance to activate nearest snap point
    inertia: false,              // disable inertia-based snapping
  },
}
```

La landing no hace scroll-snapping hoy. `StatsCounter.tsx` sí usa `snap: { textContent: 1 }`
para redondear el contador — mismo objeto, otro uso (`snap` sobre una propiedad del
tween, no sobre el scroll).

## Fuente

- https://gsap.com/docs/v3/Plugins/ScrollTrigger/
- https://gsap.com/resources/st-mistakes
