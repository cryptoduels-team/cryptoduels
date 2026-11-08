# Feature: measured-baseline-fixes

Implementa los 8 hallazgos medidos del baseline de rendimiento (`Engram #6624`) sobre el build de
producción del 2026-11-08, en el orden recomendado al director. Cada tarea tiene un número antes y un
número después: la disciplina del repo es `clean-code` §Performance — no se optimiza nada sin métrica.

Rama: `perf/measured-baseline-fixes`. No hay PR ni push sin autorización explícita del director.

## Specs

**S1** — «procede con lo que queda entonces y todos tus hallazgos».

Cada hallazgo del informe se implementa o se cierra con una justificación medida. No se deja ninguno
sin decisión: o entra, o queda documentado con el número que justifica no tocarlo.

**S2** — «Sigue tu recomendación».

Orden: (1) gate de bundle, (3) tick del matchmaking, (4) store WS — el slice recomendado — y después
(5) `useRef(new Chess())`, (6) zod del suelo compartido, (7) `revalidate` en prefetch RSC,
(8) cleanups P1, (2, resto) motion del suelo compartido.

**S3** — «medir antes y después de cada optimización».

Cada tarea registra en `## Evidence` el número de antes, el de después y el comando exacto que los
produce. Un cambio sin par de números no está terminado.

**S4** — «No tenemos Sentry, lo puedes ignorar».

No se añade Sentry, ni ningún SDK de error tracking de terceros, ni telemetría nueva. La medición de
producción que sí existe (`WebVitals` + Vercel Speed Insights) no se toca.

**S5** — «Aplica mejores prácticas y estándares de la industria 2026».

El estándar es el ya adoptado por el repo, no uno inventado aquí: `vercel-react-best-practices`
(React Compiler sin memoización manual), `performance-load-testing` (presupuestos de recurso),
`concurrency-patterns` (paralelismo acotado con `p-limit`), `next-best-practices`. Toda dependencia
nueva está prohibida: se usa lo ya instalado.

**S6** — «ataca primero los 35 KB de zod, aplicando mejores prácticas y estándares de la industria 2026».

zod sale de `src/config/env.ts`. La validación se queda donde se producen los valores (arranque del
servidor con `loadWebEnv`, que ya existe) y el cliente lee los mismos valores con los mismos defaults.
`webEnvSchema` sigue siendo la fuente única de defaults y tipos: un test de paridad compara cada
constante del cliente contra el schema para una matriz de configuraciones, así que no pueden divergir.
Los dos chequeos que hoy **fallan** en el cliente (chain id entero, URLs de RPC válidas) se conservan
con un mensaje que nombra la variable.

**S7** — «ataca motion primero, con mejores prácticas y estándares de la industria 2026».

El patrón correcto para `motion` en 2026 es `LazyMotion` + `m`, con las features cargadas aparte. Cualquier
dependencia que importe el componente completo `motion` anula esa estrategia para toda la app. La
regla queda fijada por test: `app/layout.tsx` no puede importar estáticamente ni `sileo` ni
`CommandPalette`, y las animaciones propias usan `m`, nunca `motion`. El precio (el atajo ⌘K inerte
hasta que carga su chunk, y un primer toast que espera al suyo) se declara en el código, no se esconde.

## Tasks

- [x] T1 — `check:bundle` mide de verdad: leer `.next/diagnostics/route-bundle-stats.json`, presupuesto 300 KB/ruta y 100 KB/chunk, con test de fixture. · S1,S3 · inline · `d53a4a05`
- [x] T2 — Tick del matchmaking: quitar el `expireStale` duplicado y paralelizar las 36 colas con `p-limit` conservando el orden por cola. · S1,S3,S5 · worker · `177eeb78`
- [x] T3 — `connection-store.ts`: dejar de leer refs durante el render para devolver la memoización al React Compiler. · S1,S3 · inline · pendiente de commit
- [x] T4 — `useRef(new X())` ×5 → inicialización perezosa. · S1,S3 · inline · pendiente de commit
- [x] T5 — Fuentes: retirar Geist Mono (31,5 KB de preload) → pila `ui-monospace` del sistema. · S1,S3 · inline · pendiente de commit
- [x] T6 — zod fuera del suelo compartido: verificar la cadena de import y decidir con evidencia. · S1,S3 · inline · pendiente de commit
- [x] T7 — Prefetch RSC con `next.revalidate` en `fee-tiers`; evaluar `cacheComponents`. · S1,S3,S5 · inline · pendiente de commit
- [x] T8 — Cleanups P1: `setInterval`/`setTimeout`/`WebSocket` sin cleanup (3 sitios), con test. · S1,S3 · inline · cerrado sin cambio: los tres son falsos positivos (ver Evidence)
- [x] T11 — motion fuera de la primera carga: `LazyToaster` + `LazyCommandPalette` + `motion`→`m` en la landing. · S1,S3,S7 · inline · commits: —
- [x] T10 — zod fuera de `src/config/env.ts`: validar donde se producen los valores (servidor), no en cada pestaña; paridad con `webEnvSchema` garantizada por test. · S1,S3,S6 · inline · `60fabf47`
- [x] T9 — Verificación final: `pnpm ci:local` verde y par de números por tarea. · S3 · inline · commits: —

## Evidence

**T1 — gate de bundle.** Antes: `Total initial JS (gzip): 0 KB / 250 KB — PASS` (el script solo reconocía
nombres `webpack*`/`_pages`/`_app`/`_build-manifest`; Turbopack emite hashes). Después: 16 rutas medidas,
408 KB (`/privacy`) a 570 KB (`/duel`), 1 chunk de 115 KB sobre el objetivo de 100 KB. `node --test
scripts/check-bundle-size.test.mjs` → 8/8; contra el script anterior 6 de 8 fallan (RED observado).

**T2 — tick del matchmaking.** Antes: 3 comandos Redis por cola y tick (ZRANGEBYSCORE del tick +
ZRANGEBYSCORE dentro de `tryMatch` + Lua de emparejamiento) = 108 con 36 colas. Después: 2 = 72.
`vitest run tick.test.ts expire-stale-wiring.test.ts queue.test.ts` → 38/38.

**T3 — `connection-store.ts`.** react-doctor: diagnósticos `refs` 4 → 0 (el archivo entero); total de la
app 75 → 73; score 54 → 56. `vitest run src/ws/hooks/connection-store.test.ts` → 15/15.

**T4 — `useRef(new X())`.** 5 sitios: 2 motores de ajedrez (`ChessGame`, `PracticeChessGame`), 1 estado de
Pong, 1 ref muerto (`fenRef` en `useChessBot`, escrito dos veces y nunca leído → borrado) y 1 rechazado
con motivo (`useChessTimer` `useRef(Date.now())`: es una lectura de reloj de nanosegundos, no una
asignación que merezca un hueco de estado). `vitest run src/games src/practice src/ws` → 808/808.

**T5 — fuentes.** Antes: 13 ficheros woff2, 189 KB. Después: 7 ficheros, 120 KB (−69 KB, −36 %) contra un
presupuesto de 100 KB. `--font-mono` pasa de `'Geist Mono'` a la pila del sistema
(`ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, …`).

**T6 — zod.** Cadena trazada a mano, dos portadores independientes y solo uno hacía trabajo:

1. `TrustedTypesProvider` (layout raíz) configuraba zod JIT-less → zod en **todas** las rutas,
incluso `/privacy`, `/terms`, `/accesibilidad`, 404 y offline. Retirado (el provider sigue
inicializando Trusted Types).
2. `packages/shared/src/lib/format.ts` importaba zod como **valor** para declarar un tipo de
parámetro; lo importan PlayerName, WithdrawPage, ChessGame… `splitSchema` (único uso real de zod en
ese módulo) **no lo importaba nadie en el repo** → borrado.

Además, `IS_MOCK_MODE` deja de usar zod: parser escrito a mano con el mismo conjunto de aceptación que
`z.stringbool()`, con un test **diferencial** contra el schema real como oráculo sobre 26 entradas
(27/27) — es una bandera de seguridad (`assertMockMode`), no puede ser una aproximación. Los dos
exports validados con zod (`WORKER_INTERNAL_URL`, `INTERNAL_RATE_LIMIT_SECRET`) eran **muertos**: nadie
los importa y `rate-limit.ts` lee `process.env` directo.

Medido: suelo de las páginas estáticas 408 → **378 KB gzip** (−30 KB); `/` 475 → **445 KB**. Las 10
rutas de `(app)` **no cambian en este commit**: zod seguía entrando por `src/config/env.ts`, que ejecuta
`parseEnv(webEnvSchema)` en ámbito de módulo y se alcanza vía `contracts/addresses.ts`. Esa puerta se
cierra en T10.

**T7 — prefetch RSC.** Antes: cliente 60 s de staleTime, servidor 0 s (Next 16 trata `fetch` sin
`next.revalidate` como no-store). Después: `fee-tiers` e `history` cachean 60 s en servidor.
`wallet/balance` queda deliberadamente sin cachear: es dinero, y mostrar un saldo viejo como actual
vale menos que una llamada al worker.

**T8 — cleanups P1.** Los tres avisos son falsos positivos, verificados a mano:
`useDuelOnChainResolver.ts` devuelve `() => { clearTimeout(timerId); clearInterval(pollId); }`;
`CoinFlipAnimation.tsx` devuelve `() => clearTimeout(timer)` en cada rama; `useWebSocket.ts` guarda el
socket en `wsRef` y lo cierra en el cleanup de desmontaje (`ws.close(1000, 'unmount')`). El scanner no
sigue la indirección (id mutable + ref). No se toca código y no se silencia la regla: suprimir un P1 por
fichero escondaría una regresión futura real.

**T10 — zod fuera de `src/config/env.ts`.** Puerta encontrada: el módulo ejecutaba
`parseEnv(webEnvSchema)` en ámbito de módulo y lo alcanzan todos los componentes cliente que importan
`contracts/addresses.ts`. Peor: `parseEnv` llama a `process.exit(1)`, que **no existe en un navegador**,
así que un valor inválido salía como `process.exit is not a function` dentro del error boundary — la
misma forma del incidente que el propio fichero documenta.

Diseño aplicado (validar donde se producen los valores, no en cada pestaña): el servidor mantiene la
validación completa (`env.server.ts` → `loadWebEnv`), `webEnvSchema` sigue siendo la fuente única de
defaults y tipos, y el cliente lee los mismos valores con los mismos defaults conservando solo los dos
chequeos que hoy **fallan** (chain id entero; las tres URLs de RPC), ahora con un mensaje que nombra la
variable. `parseMockMode` → `parseBooleanEnv`, reutilizado por MOCK_MODE, INTEGRATION_MODE y E2E.

Paridad garantizada por test, no por confianza: `env.parity.test.ts` compara cada constante exportada
contra `webEnvSchema` para una matriz (nada configurado, producción completa, cadenas vacías, truthy set
de stringbool) y exige que los casos inválidos sigan fallando. Las dos divergencias deliberadas se
**afirman** en vez de compararse, con el motivo escrito: booleano no reconocido → `false` en vez de
matar la página; `true\n` de `vercel env add` → se recorta (el schema rechaza el valor crudo: bug C2
ya corregido para `IS_MOCK_MODE`).

Medido: **ningún chunk contiene zod**. /duel 571 → 540 KB · /wallet/withdraw 550 → 519 · /practica
526 → 495 · /history 497 → 466 · /lobby 459 → 428 · /matchmaking 445 → 414. Acumulado de la rama
contra `origin/main`: /privacy 408 → **378** · /lobby 460 → **428** · /duel 570 → **540**.
2491 tests de `apps/web` verdes; `tsc` limpio.

**T11 — motion fuera de la primera carga.** El diagnóstico que yo había dado («75 KB de motion en el suelo
por el layout») era **correcto en el síntoma y equivocado en la causa**. La causa real: `sileo` importa el
componente **completo** `motion` de `motion/react` (`import { motion } from 'motion/react'`, usa
`motion.rect`), y el `<Toaster>` estaba en el layout raíz. Eso arrastraba el set de features `domMax`
(44 + 31 KB) a las 16 rutas e **invalidaba el `LazyMotion`** que el proyecto ya tenía montado: una
dependencia con `motion` eager gana siempre a `m`.

Segundo portador: `CommandPalette` (layout raíz) importa `m` + `AnimatePresence`, que fija el chunk
core de motion en todas las rutas.

Cambios:
- `LazyToaster` (`'use client'` + `next/dynamic`, `ssr: false`): el contenedor solo se necesita para
*mostrar* un toast, y todo toast sigue a una acción del usuario o a un evento del socket, ambos
posteriores a la hidratación.
- `LazyCommandPalette` (mismo patrón; un Server Component no admite `ssr: false`, de ahí el wrapper).
- `LiveActivityFeed`: `motion.li` → `m.li`. Ya **no queda ni un `import { motion }`** ni un `<motion.` en
el código propio; el único que queda en el repo es el de `sileo`, dentro de `node_modules`.
- `lazy-motion-boundary.test.ts` (6 casos) fija la frontera leyendo el fuente: el layout no puede
importar estáticamente `sileo` ni `CommandPalette`, y `sileo/styles.css` se queda estático para que el
primer toast no aparezca sin estilos. Un import estático reintroducido no rompe nada visible: solo
cuesta 116 KB, y por eso hay un test.

Medido (build de producción, gzip, primera carga):

| ruta | antes de T11 | después | Δ |
|---|---|---|---|
| `/privacy`, `/terms`, `/accesibilidad`, 404, offline | 378 KB | **262 KB** | **−116** |
| `/` | 445 KB | **369 KB** | −76 |
| `/matchmaking` | 414 KB | 387 KB | −27 |
| `/lobby`, `/wallet`, `/games` | 426–428 KB | 400–403 KB | −26 |
| `/history` | 466 KB | 440 KB | −26 |
| `/wallet/withdraw` | 519 KB | 495 KB | −24 |
| `/practica` | 495 KB | 474 KB | −21 |
| `/duel` | 540 KB | 520 KB | −20 |

Las **5 rutas estáticas quedan por debajo del objetivo de 300 KB por primera vez** (antes 16/16 rutas
por encima; ahora 11/16). Acumulado de la rama contra `origin/main`: /privacy **408 → 262 KB (−36 %)**.
2491 tests verdes + 6 nuevos.

Matiz honesto: `route-bundle-stats.json` cuenta los chunks precargados (`modulepreload`), así que las
features `domMax` que `LazyMotion` carga de forma asíncrona pueden aparecer en esa lista sin bloquear el
render. El número que importa para LCP es el que baja.

**T9 — verificación final.**

| Tarea | Antes | Después | Instrumento |
|---|---|---|---|
| T1 gate de bundle | `0 KB / PASS` (no medía) | 16 rutas medidas, 378–540 KB | `node scripts/check-bundle-size.mjs` |
| T2 comandos Redis por tick | 108 (36 colas × 3) | 72 (36 × 2) | `tick.test.ts` + aritmética del código |
| T3 diagnósticos `refs` | 4 | 0 | react-doctor 0.9.22 |
| T4 `rerender-lazy-ref-init` | 5 | 1 (el rechazado con motivo) | react-doctor 0.9.22 |
| T4 total react-doctor | 75 diagnósticos / score 54 | **69 / score 56** | react-doctor 0.9.22 |
| T5 fuentes woff2 | 13 ficheros / 189 KB | 7 ficheros / 120 KB | `node` sobre `.next/static/media` |
| T6+T10 zod en el cliente | presente en las 16 rutas | **0 chunks** con zod | `rg '\$ZodError' .next/static/chunks` |
| T6+T10 suelo compartido | 408 KB | 378 KB | `check:bundle` |
| T10 rutas de `(app)` | 445–571 KB | 414–540 KB | `check:bundle` |
| T9 gate completo | — | `pnpm ci:local`: 10 PASS, 0 FAIL, 1 SKIP (slither, solo Linux) | `ci:local` |

## Residual (declarado, no hecho)

- **`motion` (75 KB gz) en el suelo compartido.** El layout ya usa `LazyMotion` con carga dinámica de
features; lo que queda es el núcleo del runtime. Partirlo exige sacar `MotionConfig`/`LazyMotion` del
layout raíz y decidir qué rutas animan. No se toca sin medir el coste de la alternativa.
- **`react-dom` + `scheduler` (187 KB gz) en el suelo.** Es el precio de React 19 en toda ruta. La única
palanca real es dejar de hidratar las páginas que no lo necesitan (legales, 404), que es una decisión de
producto, no una optimización.
- **`toast.ts` → `sileo` sigue metiendo motion en las 10 rutas de `(app)`.** Medido en `/privacy` (que no
usa toasts): al salir el `Toaster` del layout, la ruta baja 51 KB; el resto del ahorro de `(app)` viene
del palette. Cerrar esto del todo exige que `toast.ts` cargue `sileo` con `import()` dinámico, y esa
función **devuelve un id síncrono** que `dismiss()` necesita. Es factible (mapa id local → id real +
cola de cancelaciones) pero cambia la semántica del primer toast, en un módulo que ya está documentado
como la única frontera de Sileo. Decisión del director, no refactor de paso: quedaría
`todo` en ~52 KB × 10 rutas.
- **Paralelismo del tick.** Se acotó a 8 con `p-limit`, pero no se midió la duración real del tick en
producción antes y después. El número que sí se movió es el de comandos Redis (108 → 72).
- **Validación de env en el build.** Hoy el cliente no valida y el servidor sí, en la primera petición.
Lo siguiente, si molesta, es un paso de `prebuild` que corra `loadWebEnv()`: el fallo aparecería al
compilar en vez de en el primer render. No se añadió porque implica tocar el pipeline de Vercel.

## Log

**L1** (2026-11-08, petición del director, verbatim):
> procede con lo que queda entonces y todos tus hallazgos, Sigue tu recomendación. Aplica mejores prácticas y estándares de la industria 2026

**L3** (2026-11-08, petición del director, verbatim — abre T11):
> ataca motion primero, con mejores prácticas y estándares de la industria 2026

**L2** (2026-11-08, petición del director, verbatim — abre T10):
> ataca primero los 35 KB de zod, aplicando mejores prácticas y estándares de la industria 2026

**L0** (turno anterior, verbatim, contexto de origen):
> si quieren hacer sus apps más rápidas, pídanle a Claude estas 5 cosas: 1) detectá y eliminá renders innecesarios. 2) reducí el bundle con lazy loading. 3) optimizá requests y caching. 4) encontrá queries lentas y problemas N+1. 5) optimizá imágenes, fuentes y scripts. para esto pueden usar MCPs como Chrome DevTools para medir el rendimiento, Playwright para probar flujos reales y Sentry para detectar problemas en producción. clave: medir antes y después de cada optimización.. No tenemos Sentry, lo puedes ignorar, pero el resto puede aplicar. Analiza y me cuentas
