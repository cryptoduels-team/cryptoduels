# ScrollTrigger — utilidades estáticas y observe()

APIs auxiliares de GSAP 3.13+/3.14+. La landing de CryptoDuels no las usa hoy;
están aquí como referencia antes de adoptarlas. Reglas de decisión en `SKILL.md`.

## ScrollTrigger Static Utilities (3.13+)

### `isScrolling()`

Check if any scroller is actively scrolling (returns `"down"`, `"up"`, or `false`). Useful for pausing animations while user scrolls fast:

```javascript
gsap.ticker.add(() => {
  const scrolling = ScrollTrigger.isScrolling();
  if (scrolling) { /* user is scrolling */ }
});
```

### `isInViewport()`

Check if an element is within the viewport:

```javascript
const inView = ScrollTrigger.isInViewport('.my-element');
// Returns: true/false, or an array if multiple matches
```

### `labelToScroll()`

Convert a timeline label to a scroll position — useful for creating scroll-driven timelines that sync with labeled animations:

```javascript
const scrollPos = ScrollTrigger.labelToScroll(myTimeline, 'myLabel');
// Use with scroll snap or to position a trigger precisely
```

## ScrollTrigger.observe() (3.14+)

Create a scroll event observer — lighter than a full ScrollTrigger for simple scroll tracking:

```javascript
ScrollTrigger.observe({
  container: '.scroll-container',
  wheel: true,
  drag: true,
  onMove: (y, prevY, yDiff) => {
    // y = current scroll, yDiff = delta since last call
    console.log('Moved', yDiff, 'px');
  },
});
```

Config: `container`, `wheel`, `drag`, `preventDefault`, `onMove`, `onDown`, `onUp`, `type`, `buffer`, `threshold`.

## Fuente

- https://gsap.com/docs/v3/Plugins/ScrollTrigger/
