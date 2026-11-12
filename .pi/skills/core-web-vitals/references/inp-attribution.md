> Source: GoogleChrome/modern-web-guidance — performance/identify-inp-causes
> Verified: 2026-11-11 (against the guide text; browser support NOT re-verified)

<!-- HARVESTED from GoogleChrome/modern-web-guidance (2026-11). Trust level: partially verified —
     motion and INP were read from the guide text; sanitize/SRI, forms and token claims came from
     a subagent survey. Validate against the upstream guide before acting on the unverified half. -->

# Atribuir INP: las tres partes

Antes de tocar código, parte el INP. El Event Timing API lo descompone en tres
tramos con causas y arreglos distintos:

| Tramo | Qué mide | Dónde está el fallo |
|---|---|---|
| **Input Delay** | trabajo ya en curso cuando llega la interacción | otro código bloqueando el hilo principal |
| **Processing Duration** | el handler de la interacción en sí | nuestro JS |
| **Presentation Delay** | renderizar el siguiente frame | estilo/layout del navegador |

Y dentro de LoAF, la distinción que evita arreglar lo que no toca:

- `forcedStyleDuration` / `forcedLayoutDuration` → **dentro del script**:
  `getComputedStyle()` tras mutar el DOM, o `getBoundingClientRect()` /
  `offsetWidth` tras escribir. Es *layout thrashing*: lee antes de escribir.
- `styleDuration` / `layoutDuration` → **en el frame**: selectores caros o
  invalidación amplia (arreglo: simplificar selectores, CSS containment) frente a
  geometría o DOM profundo (arreglo: aplanar, `content-visibility`).

```js
// web-vitals/attribution ya expone LoAF junto a la métrica: no es dependencia nueva
import { onINP } from 'web-vitals/attribution';
onINP(({ value, attribution }) => {
  // attribution.longAnimationFrameEntries -> scripts, style y layout del peor INP
});
```

Sin esta atribución, "optimizar INP" es adivinar. Con ella, o se simplifican
selectores, o se deja de leer geometría entre escrituras, o se parte el trabajo
en tareas más cortas. Ver también `break-up-long-tasks` y
`scheduler.yield()` en la sección de Next.js 16.

#
