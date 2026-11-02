# Hexagonal layering: de la norma escrita a las capas reales

La decisión está tomada desde el 2026-10-26 (`ARCHITECTURE.md` §«Arquitectura hexagonal») y nunca se
ejecutó. Esta feature la ejecuta por módulos, empezando por `apps/worker/src/duels/`, con un contrato
de capas verificable antes de declarar cualquier módulo migrado.

## Specs

**S1 — Qué se refactoriza y qué se combina.** «quiero refactorizar la estructura del proyecto. Ya
tenemos Screaming Architecture desde la base, pero hay que combinarla con arquitectura hexagonal».

**S2 — La norma vigente manda, no se reinventa.** `docs/product/ARCHITECTURE.md:211` §«Arquitectura
hexagonal — decisión: se aplica a todo el proyecto» fija cuatro capas (`domain/`, `application/`,
`ports/`, `adapters/`), su regla de dependencia y el orden de migración por módulos: «`duels/`,
después `matchmaking/`, `chess/`, `events/`, y el frontend al final». Cada módulo migrado tiene su
propio PR con la suite completa en verde.

**S3 — Antes de código, el contrato.** «Empezamos por la ola 0 (escribo el ADR con el contrato de
capas y el plan por olas, sin tocar una línea de código)» — aceptado por el director: «sí, acepto tu
propuesta. Procede.»

**S4 — El criterio de "hecho" es un test, no una opinión.** `ARCHITECTURE.md:279`: «ningún archivo
bajo `domain/` importa `viem`, `ioredis`, `ws`, `next` ni `express`. Eso es comprobable con un test de
imports y debe existir antes de declarar un módulo migrado. Sin ese test, la arquitectura es una
intención, no una garantía.»

**S5 — No se cambia comportamiento.** `ARCHITECTURE.md:262`: «El comportamiento del sistema. Es una
reorganización, no un rediseño: los mismos flujos, los mismos tests, los mismos resultados. Si una
migración cambia el comportamiento, es un bug de la migración, no un efecto deseado.»

**S6 — Fuera de alcance, declarado.** `contracts/` (Solidity con UUPS: hexagonal no aplica) y
`packages/shared` como destino de lógica de dominio (`AGENTS.md`: solo tipos, constantes, schemas y
state machines compartidas).

**S7 — Rama propia.** «Y crea una rama específica para esto sobre la que trabajar» —
`refactor/hexagonal-layering`.

**S8 — El ROI se mide en mocks de infraestructura, no en carpetas.** Hoy 18 archivos de test hacen
`vi.mock('viem')` y 6 `vi.mock('ioredis')` porque no hay puerto que inyectar. Un módulo migrado baja
ese número para sus tests; si no lo baja, la migración no compró nada.

## Tasks

| ID | Tarea | Specs | Ruta | Commit |
|---|---|---|---|---|
| T1 | ADR-0030 con el contrato de capas, el orden por módulos y el criterio de hecho | S2 S3 S4 S5 S6 | `docs/adr/0030-hexagonal-layering-migration.md` | pendiente |
| T2 | Test de imports que prohíbe infraestructura bajo `domain/` (falla si aparece) | S4 | `scripts/check-layer-imports.mjs` + `.test.mjs`, cableado en `ci:local` y Hooks Guard | **627b4389** |
| T3 | `duels/domain/`: extraer reglas puras (máquina de estados, premio, expiración) sin tocar comportamiento | S1 S2 S5 | `apps/worker/src/duels/domain/` | pendiente |
| T4 | Puertos `VaultPort`, `RandomnessPort`, `ClockPort` + adaptadores viem/sistema; `dc` composition root | S2 S8 | `apps/worker/src/duels/ports/`, `apps/worker/src/duels/adapters/` | pendiente |
| T5 | `matchmaking/`, `chess/`, `events/` por el mismo patrón | S2 | respectivos módulos | pendiente |
| T6 | Frontend (`apps/web`): casos de uso fuera de los hooks de wagmi | S2 | `apps/web/src/wallet`, `duel-intent`, `duels` | pendiente |

## Log

**L1** (2026-11-01, director) — «Bien, se avecina un cambio importante que quiero que analices primero:
quiero refactorizar la estructura del proyecto. Ya tenemos Screaming Architecture desde la base, pero
hay que combinarla con arquitectura hexagonal. ¿Qué te parece?»

**L2** (2026-11-01, director) — «sí, acepto tu propuesta. Procede. Y crea una rama específica para
esto sobre la que trabajar».

**L3** (2026-11-01, loader) — El diagnóstico no había que inventarlo: `ARCHITECTURE.md:211` ya declara
la decisión (2026-10-26) y `CODE-STATE.md:63` la mide («Estado: no iniciada», 0 capas, 20 de 26
archivos de `duels/` importan `viem` o `ioredis`). Memoria #6385 confirma el orden acordado y que el
test de imports no existe porque las capas tampoco. `clean-architecture` aporta la regla de no-barrels
y el `Humble Object`; `dependency-injection-node` aporta el patrón ya usado en el repo
(`redis ? RedisImpl : InMemoryImpl` en `bootstrap.ts:113`).

**L4** (2026-11-01, loader) — El precedente interno es el argumento más fuerte: `IMatchmakingQueue`
tiene dos implementaciones reales y sus tests no mockean nada (ADR-0007 lo llama el estándar de oro).
La migración replica un patrón probado en este repositorio, no importa uno ajeno.

**L5** (2026-11-01, T2) — Gate escrito y verificado: 13 tests (7 de reglas puras + 1 de recorrido + 2
end-to-end que ejecutan el CLI real sobre un árbol temporal), `pnpm run check:layers` sale 0 sobre el
árbol real informando *«0 domain source files found»*, y `ci-local --list` muestra la etapa `layers`.
Tolerancia deliberada: `new Date(valor)` y `Date.parse(valor)` son parseo, no lectura de reloj.

**L6** (2026-11-01, hallazgo) — `pnpm test:hygiene` está **rojo sobre main** por
`apps/worker/src/matchmaking/queue-reconcile.test.ts` (forbidden-mock 0 → 2: mockea el logger y
`viem`). No lo causa esta rama y el gate no corre en CI, solo a mano. Es evidencia directa de T5 y
el primer candidato al migrar `matchmaking/`: el test pide la costura que hoy no existe.
