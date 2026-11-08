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

## Tasks

- [ ] T1 — `check:bundle` mide de verdad: leer `.next/diagnostics/route-bundle-stats.json`, presupuesto 300 KB/ruta y 100 KB/chunk, con test de fixture. · S1,S3 · inline · commits: —
- [ ] T2 — Tick del matchmaking: quitar el `expireStale` duplicado y paralelizar las 36 colas con `p-limit` conservando el orden por cola. · S1,S3,S5 · worker · commits: —
- [ ] T3 — `connection-store.ts`: dejar de leer refs durante el render para devolver la memoización al React Compiler. · S1,S3 · worker · commits: —
- [ ] T4 — `useRef(new X())` ×5 → inicialización perezosa. · S1,S3 · worker · commits: —
- [ ] T5 — Fuentes: retirar Geist Mono (31,5 KB de preload) → pila `ui-monospace` del sistema. · S1,S3 · worker · commits: —
- [ ] T6 — zod fuera del suelo compartido: verificar la cadena de import y decidir con evidencia. · S1,S3 · inline · commits: —
- [ ] T7 — Prefetch RSC con `next.revalidate` en `fee-tiers`; evaluar `cacheComponents`. · S1,S3,S5 · inline · commits: —
- [ ] T8 — Cleanups P1: `setInterval`/`setTimeout`/`WebSocket` sin cleanup (3 sitios), con test. · S1,S3 · inline · commits: —
- [ ] T9 — Verificación final: `pnpm ci:local` verde y par de números por tarea. · S3 · inline · commits: —

## Log

**L1** (2026-11-08, petición del director, verbatim):
> procede con lo que queda entonces y todos tus hallazgos, Sigue tu recomendación. Aplica mejores prácticas y estándares de la industria 2026

**L0** (turno anterior, verbatim, contexto de origen):
> si quieren hacer sus apps más rápidas, pídanle a Claude estas 5 cosas: 1) detectá y eliminá renders innecesarios. 2) reducí el bundle con lazy loading. 3) optimizá requests y caching. 4) encontrá queries lentas y problemas N+1. 5) optimizá imágenes, fuentes y scripts. para esto pueden usar MCPs como Chrome DevTools para medir el rendimiento, Playwright para probar flujos reales y Sentry para detectar problemas en producción. clave: medir antes y después de cada optimización.. No tenemos Sentry, lo puedes ignorar, pero el resto puede aplicar. Analiza y me cuentas
