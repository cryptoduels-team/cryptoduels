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

**S8** — «procede con lo que queda, aplicando mejores prácticas y estándares de la industria 2026».

Cerrar la última fuente de motion eager en las rutas de `(app)`: `@/shared/lib/toast` importaba `sileo` de
forma estática y con él su `motion` completo. El módulo pasa a cargar Sileo en el primer uso sin cambiar
la firma pública (sigue devolviendo un id síncrono), y el contenedor calienta el chunk al montarse, de
forma que el primer toast no espera. Lo que no se hace queda declarado en «Residual».

**S9** — «procede con lo que queda, aplicando mejores prácticas y estándares de la industria 2026».

Lo declarado como pendiente era **medir en el navegador**, no en bytes: un bundle más pequeño que sigue
bloqueando el hilo principal no es una página más rápida. Se entrega una herramienta reutilizable
(`pnpm measure:vitals`) y su registro. Donde una métrica no se puede capturar se reporta `n/a`, nunca un
verde sobre un dato ausente. Las decisiones que no son de ingeniería (dejar de hidratar páginas, tocar el
pipeline de Vercel) se quedan en el registro como residual, no se toman por cuenta propia.

**S10** — «Procede con lo que queda, no abras PR todavía. Aplica mejores prácticas y estándares de la
industria 2026 para resolver».

Quedaban dos cosas: una métrica sin explicar (LCP ausente en tres rutas) y el guard de env en build. La
primera se resuelve **diagnosticando**, no aceptando el `n/a`: era un defecto del instrumento, y por debajo
apareció que `/duel` sin sesión redirige y que `/lobby` pinta el esqueleto. El registro inválido se
conserva junto al válido para que se vea por qué cambió. La segunda se implementa en el build porque los
20 campos tienen valor por defecto: un guard así **solo** puede fallar por un valor malformado, y el
guard recorta igual que el runtime para no convertirse en una segunda fuente de verdad.

**S11** — «procede con lo que queda… Y puedes dejar de hidratar legales/404/offline».

Autorización explícita de la decisión de producto que estaba aparcada. Se implementa con el patrón
canónico de Next (grupos de ruta con layouts anidados, sin cambiar ninguna URL), midiendo primero el techo
en un build de prueba para no mover rutas a ciegas. Las rutas interactivas no pierden nada; las estáticas
dejan de pagar 126 KB de React que no usaban. El coste se declara: esas cinco páginas pierden RUM,
registro del service worker y Analytics hasta que el visitante abra una ruta interactiva.

## Tasks

- [x] T1 — `check:bundle` mide de verdad: leer `.next/diagnostics/route-bundle-stats.json`, presupuesto 300 KB/ruta y 100 KB/chunk, con test de fixture. · S1,S3 · inline · `d53a4a05`
- [x] T2 — Tick del matchmaking: quitar el `expireStale` duplicado y paralelizar las 36 colas con `p-limit` conservando el orden por cola. · S1,S3,S5 · worker · `177eeb78`
- [x] T3 — `connection-store.ts`: dejar de leer refs durante el render para devolver la memoización al React Compiler. · S1,S3 · inline · pendiente de commit
- [x] T4 — `useRef(new X())` ×5 → inicialización perezosa. · S1,S3 · inline · pendiente de commit
- [x] T5 — Fuentes: retirar Geist Mono (31,5 KB de preload) → pila `ui-monospace` del sistema. · S1,S3 · inline · pendiente de commit
- [x] T6 — zod fuera del suelo compartido: verificar la cadena de import y decidir con evidencia. · S1,S3 · inline · pendiente de commit
- [x] T7 — Prefetch RSC con `next.revalidate` en `fee-tiers`; evaluar `cacheComponents`. · S1,S3,S5 · inline · pendiente de commit
- [x] T8 — Cleanups P1: `setInterval`/`setTimeout`/`WebSocket` sin cleanup (3 sitios), con test. · S1,S3 · inline · cerrado sin cambio: los tres son falsos positivos (ver Evidence)
- [x] T15 — Sin hidratación en legales/404/offline: proveedores a `app/(interactive)/layout.tsx`, rutas interactivas movidas al grupo, layout raíz solo servidor. · S1,S3,S11 · inline · este commit
- [x] T14 — Guard de env pública en build (`scripts/check-env.ts` dentro de `build`): un valor malformado falla el build, no la página. · S1,S9,S10 · inline · este commit
- [x] T13 — Medición en navegador real: `scripts/measure-web-vitals.mjs` (LCP, CLS, TBT, INP, bytes) + `pnpm measure:vitals`. · S1,S3,S9 · inline · este commit
- [x] T12 — Sileo perezoso: `toast.ts` carga el chunk en el primer uso, ids locales mapeados a los reales, `preloadToasts()` en el montaje del contenedor. · S1,S3,S8 · inline · commits: —
- [x] T11 — motion fuera de la primera carga: `LazyToaster` + `LazyCommandPalette` + `motion`→`m` en la landing. · S1,S3,S7 · inline · `c73fa52b`
- [x] T10 — zod fuera de `src/config/env.ts`: validar donde se producen los valores (servidor), no en cada pestaña; paridad con `webEnvSchema` garantizada por test. · S1,S3,S6 · inline · `60fabf47`
- [x] T9 — Verificación final: `pnpm ci:local` verde y par de números por tarea. · S3 · inline · commits: —

## Evidence

El registro de medición vive aparte, en
[`measured-baseline-fixes.evidence.md`](measured-baseline-fixes.evidence.md): número de antes y de
después por tarea, el instrumento que los produce y la lista de lo que queda sin hacer. Aquí solo el
plan y el log.

## Log

**L1** (2026-11-08, petición del director, verbatim):
> procede con lo que queda entonces y todos tus hallazgos, Sigue tu recomendación. Aplica mejores prácticas y estándares de la industria 2026

**L7** (2026-11-08, petición del director, verbatim — abre T15):
> procede con lo que queda, aplicando mejores prácticas y estándares de la industria 2026. Y puedes dejar de hidratar legales/404/offline

**L6** (2026-11-08, petición del director, verbatim — abre T14):
> Procede con lo que queda, no abras PR todavía. Aplica mejores prácticas y estándares de la industria 2026 para resolver

**L5** (2026-11-08, petición del director, verbatim — abre T13):
> procede con lo que queda, aplicando mejores prácticas y estándares de la industria 2026

**L4** (2026-11-08, petición del director, verbatim — abre T12):
> procede con lo que queda, aplicando mejores prácticas y estándares de la industria 2026

**L3** (2026-11-08, petición del director, verbatim — abre T11):
> ataca motion primero, con mejores prácticas y estándares de la industria 2026

**L2** (2026-11-08, petición del director, verbatim — abre T10):
> ataca primero los 35 KB de zod, aplicando mejores prácticas y estándares de la industria 2026

**L0** (turno anterior, verbatim, contexto de origen):
> si quieren hacer sus apps más rápidas, pídanle a Claude estas 5 cosas: 1) detectá y eliminá renders innecesarios. 2) reducí el bundle con lazy loading. 3) optimizá requests y caching. 4) encontrá queries lentas y problemas N+1. 5) optimizá imágenes, fuentes y scripts. para esto pueden usar MCPs como Chrome DevTools para medir el rendimiento, Playwright para probar flujos reales y Sentry para detectar problemas en producción. clave: medir antes y después de cada optimización.. No tenemos Sentry, lo puedes ignorar, pero el resto puede aplicar. Analiza y me cuentas
