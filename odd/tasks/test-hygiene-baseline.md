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
| T4 | S4 | `queue-reconcile`, `vrf-oracle` (seam `createOracleOverride`, por defecto el real), `duel-reaper-settle-rule` (1 test → 4) | 3eddd156b |
| T5 | S4 | `JoinIntentPanel`: el mock de `wagmi` era ruido (el componente lee `useWallet`), borrado | b1b3e0502 |
| T6 | S4, S5 | Contracts ×2 partidos (1→4 y 1→12 tests), scripts 4 bloques con aserciones, 3 web menores sobre el borde real | b1b3e0502 |
| T7 | S1 | PENDIENTE: `DuelIntentSection.test.tsx` (7 mocks) y `useJoinIntent.test.ts` (5 mocks) siguen mockeando `wagmi` y fuentes propias. Requieren provider real + transporte mock y, en el componente, una costura de producción | — |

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

- **L5 (estado, 2026-11-15):** 16 → 2. El gate queda **rojo solo en esos dos archivos**, que es la verdad. Se intentó regenerar el baseline y **crecía** (1.255 → 1.305 registros; +10 en reglas que fallan, +40 en avisos `call-only`), así que se descartó: registrar más deuda no es resolverla. Se añadió el stage a `ci:local`; sin esos dos archivos, `ci:local` queda verde.
- **L6 (por qué esos dos no se tocaron):** `useJoinIntent.test.ts` son 615 líneas y ~30 casos que mockean `decodeEventLog` y el ABI, es decir justo la lógica bajo prueba; migrarlo es un trabajo de horas con riesgo real de debilitar. `DuelIntentSection.test.tsx` mockea tres hooks propios que el componente llama por dentro: sin una costura de producción (recibir el estado por props) no hay sustituto honesto. Un harness a medio construir se descartó en lugar de commitearlo sin uso.
