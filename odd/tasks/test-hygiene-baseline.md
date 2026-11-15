# test-hygiene-baseline — poner el ratchet de tests al día resolviendo, no tapando

Origen: el director aprueba cerrar todo en un PR. `pnpm test:hygiene` estaba rojo
en `main` con **16 violaciones nuevas** y 18 entradas de baseline que ya no
corresponden. Medido dos veces (con y sin el cambio del explorador): 16 y 16, de
modo que no las introdujo este trabajo.

`scripts/check-test-hygiene.mjs` documenta su propio contrato: el baseline
(`scripts/test-hygiene-baseline.json`) registra las violaciones de hoy, el gate
falla cuando un contador **crece** y avisa cuando **decrece** para endurecerlo «en
el mismo commit que eliminó la violación». Bajarlo sin resolver es exactamente lo
que su diseño impide. Por eso este trabajo resuelve las 16 y solo después actualiza
el baseline para registrar la mejora.

## Specs

- **S1 — «resuelve todo esto».** Las 16 violaciones desaparecen por arreglo real,
  no por cambio de baseline. Aceptación: `pnpm test:hygiene` sale 0 y
  `--update-baseline` deja un archivo con menos entradas que antes, no más.
- **S2 — ninguna garantía se pierde.** Cada test conserva lo que afirmaba y
  vuelve a fallar si el código de producción regresa. Aceptación: mutación manual
  en un caso por familia (mock eliminado, test partido, aserción añadida).
- **S3 — nada que ver con el explorador se mezcla.** El commit del explorador y los
  de higiene son unidades revisables distintas, aunque viajen en el mismo PR.
- **S4 — `vi.mock` de módulo propio, de Redis, de viem/wagmi o del logger
  desaparece** de los archivos tocados, sustituido por lo que
  `.pi/skills/writing-tests/SKILL.md` §3 manda: fake en el borde (EIP-1193, cliente
  viem, sink) o `process.env` antes del import.
- **S5 — un test que no puede fallar se borra o se le pone la aserción que
  pretende.** Cuatro bloques en `scripts/hooks/check-build-scripts-allowlist.test.mjs`
  y dos en `apps/worker/src/vrf/oracle-service.test.ts` no tenían ningún matcher.

## Tasks

| ID | Specs | Descripción | Commit |
|---|---|---|---|
| T1 | S4 | `apps/worker`: quitar los mocks de `logger`/`telemetry` que solo silenciaban salida (queue-reconcile, bot-saga-deps, orphan-duel-keeper, position-updates) | a2d31d24d |
| T2 | S5 | `oracle-service.test.ts`: los dos tests inertes afirman «inerte» (ni escaneo ni firma) | a2d31d24d |
| T3 | S2, S4 | `position-updates.test.ts`: el instrumento se guarda leyendo el fuente (precedente: `ws/handler-deps-wiring.test.ts`), no mockeando telemetría | a2d31d24d |
| T4 | S4 | `queue-reconcile`, `vrf-oracle`, `duel-reaper-settle-rule` | — |
| T5 | S4 | Web `duel-intent`: harness EIP-1193 real para `wagmi`; `addresses` por entorno antes del import | — |
| T6 | S4, S5 | Contracts ×2 (partir cuerpos de 128 y 117 líneas), scripts (4 sin aserción), 3 web menores | — |
| T7 | S1 | `pnpm test:hygiene` en verde y baseline endurecido | — |

## Log

- **L1 (director, verbatim):** «primero, resuelve todo esto, aplicando mejores
  prácticas y estándares de 2026: … pnpm test:hygiene está rojo, pero no por mí …
  No bajé el baseline para taparlo.. Luego, haces todo en un único PR.»
- **L2 (medición):** 16 violaciones idénticas con y sin el cambio del explorador;
  el baseline está desincronizado respecto de `main`.
- **L3 (decisión):** no se usa `--update-baseline` como sustituto del arreglo. Se
  arregla primero y se actualiza después, que es el orden que el propio gate pide.
- **L4 (hallazgo):** hay **dos copias** de `@opentelemetry/api` en el árbol
  (1.10.0 la del worker, 1.9.1 la de next/vitest). Con dos instancias, registrar un
  `MeterProvider` global en un test no captura las métricas del módulo, porque cada
  copia tiene su propio proxy. Eso descarta la captura real de métricas como
  sustituto del mock y deja el guard por texto fuente, que ya tiene precedente en el
  repo. La deduplicación del paquete queda como deuda aparte, no se toca aquí.
