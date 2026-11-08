# Evidencia medida — measured-baseline-fixes

> **Clase: X (registro)** — qué se midió y con qué, el 2026-11-08. Un registro no se corrige: si el dato
> cambia, se hace otra medición y se añade otro registro. El plan y el log viven en
> [`measured-baseline-fixes.md`](measured-baseline-fixes.md).

## Instrumentos

| Instrumento | Para qué | Comando |
|---|---|---|
| `scripts/check-bundle-size.mjs` | JS de primera carga por ruta (gzip real, del build) | `pnpm check:bundle` |
| `scripts/measure-web-vitals.mjs` | LCP/CLS/TBT/INP/bytes en Chromium real | `pnpm measure:vitals` |
| react-doctor 0.9.22 | diagnósticos de React/renders | `pnpm dlx react-doctor@latest --json` |
| vitest / node:test | contrato de cada cambio | `pnpm --filter web test:run` |

## Bundle por ruta (gzip, primera carga)

| ruta | origin/main | ahora | Δ |
|---|---|---|---|
| `/duel` | 570 KB | **540 KB** (468 sin el `+1 KB` de T13) | −30 % |
| `/wallet/withdraw` | 551 KB | 443 KB | −20 % |
| `/practica` | 526 KB | 422 KB | −20 % |
| `/history` | 498 KB | 388 KB | −22 % |
| `/` | 475 KB | 370 KB | −22 % |
| `/lobby` | 460 KB | 351 KB | −24 % |
| `/wallet`, `/games`, `/toast-demo`, `/wallet/deposit` | 457–458 KB | 347–348 KB | −24 % |
| `/matchmaking` | 446 KB | 335 KB | −25 % |
| `/privacy`, `/terms`, `/accesibilidad`, 404, offline | 408 KB | **263 KB** | **−36 %** |

Las 5 rutas legales y de utilidad pasan de estar en 408 KB a **por debajo del objetivo de 300 KB**.
Antes 16/16 rutas por encima del objetivo; ahora 11/16.

## Qué sacó cada tarea, con su número

| # | Cambio | Antes → después | Instrumento |
|---|---|---|---|
| T1 | gate de bundle real (leía 0 KB y daba PASS) | `0 KB / PASS` → 16 rutas medidas | `check:bundle` |
| T2 | tick sin `expireStale` duplicado + `p-limit(8)` | 108 → 72 comandos Redis/tick | `tick.test.ts` |
| T3 | `connection-store` sin refs en render | `refs` 4 → 0 | react-doctor |
| T4 | `useRef(new X())` → perezoso (5 sitios) | `rerender-lazy-ref-init` 5 → 1 | react-doctor |
| T3+T4 | total de la app | 75 diag / score 54 → 69 / 56 | react-doctor |
| T5 | Geist Mono fuera → pila del sistema | 13 woff2 / 189 KB → 7 / 120 KB | `node` sobre `.next/static/media` |
| T6 | zod fuera del layout y de `format.ts` | estáticas 408 → 378 KB | `check:bundle` |
| T10 | zod fuera de `src/config/env.ts` | 16 rutas con zod → **0 chunks** | `rg '$ZodError' .next/static/chunks` |
| T11 | `LazyToaster` + `LazyCommandPalette` + `m` en landing | estáticas 378 → 262 KB (−116) | `check:bundle` |
| T12 | Sileo perezoso en `toast.ts` | 10 rutas de `(app)` −52 KB cada una | `check:bundle` |
| T13 | medición en navegador real | ver registro siguiente | `measure:vitals` |

## Core Web Vitals (Chromium, 412×915, SW bloqueado, mediana de 2–3 runs)

| ruta | LCP | CLS | TBT | INP | JS transferido |
|---|---|---|---|---|---|
| `/privacy` | **96 ms** | 0 | **0 ms** | 16 ms | 391 KB |
| `/` | n/a | 0 | **0 ms** | 28 ms | 520 KB |
| `/lobby` | n/a | 0 | **0 ms** | 16 ms | 775 KB |
| `/duel` | n/a | 0 | **0 ms** | — | 902 KB |

Umbrales: LCP < 2.500 ms · CLS < 0,1 · TBT < 200 ms · INP < 200 ms.

- **TBT 0 ms en las cuatro**: ninguna tarea por encima de 50 ms. El hilo principal no se bloquea, que era
  el objetivo de todo el trabajo de bundle.
- **INP 16–28 ms** y **CLS 0**.
- **LCP solo se captura en `/privacy`.** En las otras tres el observador no ve candidato y el script
  imprime `n/a`: una métrica ausente nunca se reporta como `ok`. Causa no determinada; hipótesis, que esas
  rutas reemplazan el documento tras la hidratación. Queda como limitación declarada.
- Local, sin CDN ni compresión de borde: los bytes son cotas superiores.

## Residual (declarado, no hecho)

- **LCP sin medir en `/`, `/lobby`, `/duel`** — declarado `n/a`; pendiente averiguar si hay reemplazo de
  documento tras la hidratación.
- **`react-dom` + `scheduler` (~180 KB gz)** en toda ruta. La única palanca real es dejar de hidratar las
  páginas que no lo necesitan (legales, 404, offline): **decisión de producto**, no de ingeniería.
- **`motion` core en el suelo** — el layout necesita `LazyMotion` para `m`; las features ya son perezosas.
- **Validación de env en build** (`prebuild` con `loadWebEnv()`): haría fallar el build en vez del primer
  render. Toca el pipeline de Vercel; no se hizo sin esa decisión.
- **Duración real del tick** del matchmaking en producción: se midieron comandos (108 → 72), no milisegundos.
- **`toast.ts` sigue en todas las rutas** (~1 KB gz) por el `preloadToasts()` del montaje; se quedó porque
  el intercambio (+1 KB en 6 rutas) por (−52 KB en 10) es claramente favorable.
