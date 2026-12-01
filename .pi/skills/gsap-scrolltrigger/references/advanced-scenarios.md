# Casos avanzados — misma propiedad, varios triggers / triggers fuera de orden / cleanup manual

Escenarios que hoy NO ocurren en el landing de CryptoDuels (un solo trigger por
animación, todo dentro de `useGSAP`) pero que rompen en silencio si se adoptan sin
estas reglas. Procedimiento y anti-patrones en `SKILL.md`.

## Same Element, Multiple ScrollTriggers

When animating the same element/property from different ScrollTriggers, ScrollTrigger caches the starting value at creation time. Without care, the animation jumps back to 0 between triggers:

```javascript
// PROBLEM — jumps back to x:0 between triggers
gsap.to('h1', { x: 100, scrollTrigger: { trigger: 'h1', start: 'top bottom', end: 'center center', scrub: true } });
gsap.to('h1', { x: 200, scrollTrigger: { trigger: 'h1', start: 'center center', end: 'bottom top', scrub: true } });

// FIX 1 — immediateRender: false for later triggers
gsap.to('h1', { x: 200, immediateRender: false, scrollTrigger: { ... } });

// FIX 2 — use fromTo() for later triggers
gsap.fromTo('h1', { x: 100 }, { x: 200, scrollTrigger: { ... } });

// FIX 3 — put both tweens on a timeline with a single ScrollTrigger
const tl = gsap.timeline({ scrollTrigger: { trigger: 'h1', start: 'top bottom', end: 'bottom top', scrub: true } });
tl.to('h1', { x: 100 }).to('h1', { x: 200 });
```

## Creating Triggers Out of Order (Pinning)

When multiple pinned ScrollTriggers exist, they must be created top-to-bottom in DOM order, OR use `refreshPriority` to control calculation order:

```javascript
// If you must create a pin earlier in code but lower in DOM:
ScrollTrigger.create({
  trigger: '.lower-panel',
  start: 'top top',
  pin: true,
  refreshPriority: 1,  // higher = calculated earlier
});
```

> En este repo `ScrollTrigger.create` está prohibido por `references/rules.yaml`
> (`anti-pattern-scrolltrigger-outside-usegsap`): el equivalente es pasar
> `refreshPriority` dentro del config del tween dentro de `useGSAP`.

## Manual Cleanup (when useGSAP is not available)

```javascript
const ctx = gsap.context(() => {
  ScrollTrigger.batch('.box', { onEnter: (els) => gsap.from(els, { opacity: 0 }) });
}, containerRef);
return () => ctx.revert();
```

## Fuente

- https://gsap.com/resources/st-mistakes
- https://gsap.com/docs/v3/Plugins/ScrollTrigger/
