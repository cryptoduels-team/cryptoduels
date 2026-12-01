# Helper Functions GSAP 3.15.1 — catálogo completo (27 helpers)

> Extraído de `SKILL.md` (gate `check-staged-token-size`). Contenido íntegro: tabla de los 27 helpers verificados y los ejemplos de uso. El procedimiento (no existe `gsap/helpers`, se copia el snippet a un módulo propio) vive en `../SKILL.md`. Fuente de cada snippet: la URL de su fila. Índice: https://gsap.com/docs/v3/HelperFunctions/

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
// ❌ NO compila: no existe el entry point
// import { callAfterResize } from "gsap/helpers";

// ✅ copiar el snippet del docs a nuestro módulo y exportarlo
// apps/web/src/landing/gsap-helpers.ts (crear al necesitar el primero)
// fuente: https://gsap.com/docs/v3/HelperFunctions/helpers/callAfterResize
import { gsap } from "gsap";

export function callAfterResize(func, delay) {
  const dc = gsap.delayedCall(delay || 0.2, func).pause();
  const handler = () => dc.restart(true);
  window.addEventListener("resize", handler);
  return handler; // para window.removeEventListener() al desmontar
}
// Los demás helpers de la tabla se copian igual, uno por uno, desde su URL.
```

```javascript
// Uso (el resto de ejemplos de esta sección asume el módulo anterior)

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
// useGSAP(() => { ... return () => killChildTweensOf(containerRef.current); }, { scope: containerRef });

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
