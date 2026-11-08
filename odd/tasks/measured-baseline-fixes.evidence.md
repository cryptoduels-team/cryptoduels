# Evidencia medida — measured-baseline-fixes

> **Clase: X (registro)** — qué se midió y con qué. Un registro no se corrige: si el dato cambia, se hace
> otra medición y se añade otro registro. Por eso hay **dos** mediciones de Web Vitals: la primera estaba
> mal y se conserva para que se vea por qué. El plan y el log viven en
> [`measured-baseline-fixes.md`](measured-baseline-fixes.md).

## Instrumentos

| Instrumento | Para qué | Comando |
|---|---|---|
| `scripts/check-bundle-size.mjs` | JS de primera carga por ruta (gzip real, del build) | `pnpm check:bundle` |
| `scripts/measure-web-vitals.mjs` | FCP/LCP/CLS/TBT/INP/bytes en Chromium real | `pnpm measure:vitals` |
| `scripts/check-env.ts` | env pública malformada falla el build, no la página | parte de `pnpm --filter web build` |
| react-doctor 0.9.22 | diagnósticos de React/renders | `pnpm dlx react-doctor@latest --json` |
| vitest / node:test | contrato de cada cambio | `pnpm --filter web test:run` |

## Bundle por ruta (gzip, primera carga)

| ruta | origin/main | ahora | Δ |
|---|---|---|---|
| `/duel` | 570 KB | 468 KB | −18 % |
| `/wallet/withdraw` | 551 KB | 443 KB | −20 % |
| `/practica` | 526 KB | 422 KB | −20 % |
| `/history` | 498 KB | 388 KB | −22 % |
| `/` | 475 KB | 370 KB | −22 % |
| `/lobby` | 460 KB | 351 KB | −24 % |
| `/wallet`, `/games`, `/toast-demo`, `/wallet/deposit` | 457–458 KB | 347–348 KB | −24 % |
| `/matchmaking` | 446 KB | 335 KB | −25 % |
| `/privacy`, `/terms`, `/accesibilidad`, 404, offline | 408 KB | **263 KB** | **−36 %** |

Las cinco rutas legales y de utilidad pasan a estar **por debajo del objetivo de 300 KB**. Antes 16/16 rutas
por encima; ahora 11/16.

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
| T13 | medición en navegador real | ver mediciones siguientes | `measure:vitals` |
| T14 | guard de env pública en build | `next build` falla en vez de dejar la página en blanco | `check-env.ts` |
| T15 | sin hidratación en legales/404/offline | estáticas **263 → 137 KB** (−126 KB, −48 %) | `check:bundle` |

## Web Vitals — medición 2 (válida)

Chromium 1248, 412×915, service worker bloqueado, `next start` local, 3 runs, 2026-11-08.

| ruta | FCP | LCP | CLS | TBT | INP | JS transferido |
|---|---|---|---|---|---|---|
| `/privacy` | 84 ms | **84 ms** | 0 | **0 ms** | 16 ms | 391 KB |
| `/` | 118 ms | **118 ms** | 0 | **0 ms** | 16 ms | 520 KB |
| `/lobby` | 311 ms | **311 ms** | 0 | **0 ms** | 16 ms | 775 KB |
| `/duel` | 359 ms | 359 ms | 0 | **0 ms** | 16 ms | 902 KB |

Umbrales: LCP < 2 500 ms · CLS < 0,1 · TBT < 200 ms · INP < 200 ms.

## Web Vitals — medición 1 (inválida, se conserva)

| ruta | LCP | CLS | TBT | INP |
|---|---|---|---|---|
| `/privacy` | 96 ms | 0 | 0 ms | 16 ms |
| `/` | **n/a** | 0 | 0 ms | 28 ms |
| `/lobby` | **n/a** | 0 | 0 ms | 16 ms |
| `/duel` | **n/a** | 0 | 0 ms | — |

**Por qué estaba mal** — tres defectos del instrumento, los tres corregidos:

1. **El `Tab` llegaba antes que el candidato de LCP.** El primer input del usuario termina la recolección
   de LCP. El script pulsaba `Tab` justo tras `load` (~100 ms) y en `/`, `/lobby` y `/duel` el candidato
   llega después. Solo `/privacy` sobrevivía porque pinta a los 72 ms, antes del `load`. Ahora el script
   **espera el LCP** (sondeo con tope de 12 s) y solo entonces interactúa para medir INP.
2. **`/duel` sin sesión redirige a `/lobby`.** Lo que se medía era una redirección, no la pantalla de
   duelo, con el primer pintado a 4 999 ms por la espera previa al redirect. El script ahora registra la
   ruta final y avisa cuando difiere de la pedida.
3. **`/lobby` y `/duel` sin wallet pintan solo el esqueleto del servidor** (`textLen` ≈ 880, sin datos).
   Los bytes de JS son reales; las métricas de pintado describen una cáscara, no la experiencia de un
   usuario con sesión.

Lectura válida de la medición 2: **TBT 0 ms en las cuatro rutas** (ninguna tarea > 50 ms: el hilo
principal no se bloquea, que era el objetivo del trabajo de bundle), **INP 16 ms** frente a un umbral de
200, **CLS 0**, **LCP 84–311 ms** frente a 2 500.

## Guard de env en build (T14)

| caso | antes | después |
|---|---|---|
| `NEXT_PUBLIC_RPC_URL=no-es-una-url` | build verde, página en blanco en producción | `exit 1` nombrando la variable |
| `NEXT_PUBLIC_CHAIN_ID=abc` | build verde, excepción en el navegador | `exit 1` nombrando la variable |
| `NEXT_PUBLIC_RPC_URL` con `\n` final (bug real de `vercel env add`) | — | **pasa**: el guard recorta igual que el runtime |
| variable ausente | — | **pasa**: los 20 campos tienen valor por defecto |

Ejecutado en el build real: `pnpm --filter web build` → `✔ web env valid (20 variables)` + build verde.

## Sin hidratación en las rutas estáticas (T15)

Medido antes de tocar una sola ruta, quitando los proveedores cliente del layout raíz en un build de
prueba: **263 → 137 KB**. Los 126 KB recuperables eran React + el grafo de módulos de los proveedores; los
137 KB que quedan son el runtime del router de Next, que se envía igual porque la App Router es un router
de cliente.

| ruta | antes | después | Δ |
|---|---|---|---|
| `/privacy`, `/terms`, `/accesibilidad`, `/_not-found`, `/~offline` | 263 KB | **137 KB** | **−126 KB (−48 %)** |
| `/duel` | 468 KB | 468 KB | 0 |
| `/lobby` | 351 KB | 351 KB | 0 |
| `/matchmaking` | 335 KB | 335 KB | 0 |
| resto de rutas interactivas | sin cambio | sin cambio | 0 |

Las rutas interactivas **no cambian**: siguen con sus proveedores, ahora en `app/(interactive)/layout.tsx`.
Acumulado de la rama contra `origin/main`: legales **408 → 137 KB (−66 %)**.

Verificación funcional (Chromium, 14 rutas, con service worker activo):

- Las 14 responden 200 (404 en la ruta inexistente, como debe) con su `h1` propio y contenido.
- **La paleta ⌘K abre en `/lobby` y en `/wallet/deposit`**: el árbol cliente monta con sus proveedores, así
  que el reparto de layouts no rompió la hidratación.
- Las 5 estáticas: **cero errores de consola y cero JS de cliente**.
- Los únicos 404 son `/_vercel/insights/script.js` y `/_vercel/speed-insights/script.js`, endpoints que
  Vercel inyecta y que no existen en un build local. `/sw.js` tampoco lo sirve `next start`.

Coste aceptado, explícito: esas cinco páginas **ya no reportan Web Vitals a `/api/vitals`, no registran el
service worker y no alcanzan Vercel Analytics** hasta que el visitante abra una ruta interactiva. Un
aterrizaje directo en `/privacy` no instala la PWA.

## Residual (declarado, no hecho)

- **`/lobby` y `/duel` medidos sin sesión** (sin wallet ni WS): pintan el esqueleto. Medir la experiencia
  real exige sembrar sesión y VRF; no se hizo. `/duel` además redirige a `/lobby` sin `duelId`.
- **`react-dom` + `scheduler` (~180 KB gz)** en toda ruta. La única palanca real es dejar de hidratar las
  páginas que no lo necesitan (legales, 404, offline): **decisión de producto**.
- **`motion` core en el suelo**: el layout necesita `LazyMotion` para `m`; las features ya son perezosas.
- **Duración real del tick** del matchmaking en producción: se midieron comandos (108 → 72), no ms.
- **`toast.ts` sigue en todas las rutas** (~1 KB gz) por el `preloadToasts()` del montaje: +1 KB en 6
  rutas por −52 KB en 10.
- **Los bytes son cotas superiores**: local, sin CDN ni compresión de borde.
- **`TBT 0 ms` no garantiza INP bajo en hardware real**: el Chromium corre en este equipo, no en un
  Android de gama baja.
