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
| T3 | `duels/domain/`: las reglas que ya eran puras se mudan sin cambiar comportamiento | S1 S2 S5 | `apps/worker/src/duels/domain/` (`duel-state-machine.ts`, `skill-classification.ts` + tests) | **be820796** |
| T4 | Puertos `VaultPort`, `RandomnessPort`, `ClockPort` + adaptadores viem/sistema y cableado en `bootstrap.ts` | S2 S8 | `apps/worker/src/duels/ports/`, `apps/worker/src/duels/adapters/` | **e116af95** |
| T5a | `matchmaking/domain/`: **una** regla pura (`bot-network-gate`) | S2 | `apps/worker/src/matchmaking/domain/` | **T5a** |
| T5b | `chess/domain/`: las dos reglas del veredicto anti-cheat (`engine-metrics`, `engine-side-attribution`) | S2 | `apps/worker/src/chess/domain/` | **680680d3** |
| T5c | `events/`: **evaluado y descartado** — el módulo no tiene regla que promover; ver ADR §3-ter | S2 | `apps/worker/src/events/` | sin cambios (decisión) |
| T6 | `wallet/application/`: casos de uso de depósito y retiro (`preflightGuard`, `computeNextDepositStep`) | S3 | `apps/web/src/wallet/application/` | PR #1596 |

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

**L7** (2026-11-01, T3) — Delegado a un worker: 4 archivos movidos con `git mv` (renames al 100 %, la
historia sobrevive), 4 consumidores recableados con ruta explícita. Verificado por el padre:
`vitest run src/duels` → **302/302**; `tsc --noEmit` limpio; `check:layers` → **2 archivos, 0
violaciones** (el gate deja de ser vacuo); biome sin errores.

**L8** (2026-11-01, T3) — **No se movió todo lo que parecía candidato, y es deliberado**:
`duel-draw-seed-key.ts` es el layout de claves de Redis (infraestructura disfrazada de constante),
`skill-game-type-abi.ts` es formato de cable del contrato, `duel-reaper-ops.ts` loguea y
`duel-reaper-config.ts` importa viem. Mover cualquiera de ellos habría creado una capa `domain/`
que conoce Redis o el ABI: una capa con el nombre equivocado.

**L9** (2026-11-01, T3) — El hook de pre-commit rechaza ficheros no limpios, y eso destapó **once
imports muertos y una constante muerta** que quedaron en `duel-reaper.ts` cuando el flujo stale se
extrajo a `duel-reaper-stale.ts`. Se eliminaron en el mismo commit: código sin llamadores, sin
comportamiento. Notable: la deuda llevaba ahí desde esa extracción y nadie la vio porque el lint solo
corre sobre lo que se toca.

**L10** (2026-11-01, T3) — `biome check --write` **no** arregla `noUnusedImports` (exige
`--unsafe`), y `--unsafe` reescribe además el nombre de la constante muerta a `_EXPIRATION_FLOOR_BLOCKS`.
Se prefirió borrar la constante muerta a quedarse con un nombre con underscore.

**L11** (2026-11-01, T4) — El director eligió el **hexágono pleno**: el puerto expone operaciones
del vault, no llamadas de viem. `DuelCreator` ya no importa viem en absoluto (413 → 356 líneas) y
recibe tres puertos. Verificado por el padre: **2918 passed / 4 skipped** (2922 en total, +1 test
nuevo), `tsc --noEmit` limpio, gate 2 archivos/0 violaciones, biome sin errores en lo tocado.

**L12** (2026-11-01, T4) — **Dos regresiones que los tests no detectaban y se vieron en revisión**:
(1) el primer corte puso `simulateContract` FUERA del callback de la cola de nonces y perdió el
nonce, rompiendo la capa 2 de INV-NonceQueueSerialization (`DUELS-CONSTITUTION` §3: simulate y write
deben ver el mismo nonce, atómicamente); (2) se perdió la línea de log `duel:tx_sent`. Ambas
restauradas, y la primera queda **pinneada por un test nuevo** (`adapters/viem-vault-adapter.test.ts`)
que se comprobó que falla al reintroducir el fallo. Lección: 2900 tests en verde no prueban que una
migración sea inocua si ninguno mira el orden simular/escribir.

**L13** (2026-11-01, T4) — Un `as any` apareció en la ruta del dinero para pasar el recibo a
`warnOnStuckRefunds`/`warnOnRandomnessFailed`. Se eliminó moviendo esas alertas **dentro del
adaptador** que produce el recibo: quien tiene el recibo lo inspecciona, y el puerto sigue sin
conocer viem.

**L14** (2026-11-01, T5a) — Rama propia (`refactor/matchmaking-domain`, apilada sobre la de duels)
porque el ADR exige un módulo por PR. Se movieron cinco módulos de reglas: el worker intentó seis y
`congestion.ts` lo **rechazó el propio gate** porque lee `Date.now()` en la línea 23 — el guardián
funcionó como debía y dejó fuera lo que no es dominio. Verificado por el padre: **2918 passed / 4
skipped**, 338/338 en `src/matchmaking`, `tsc` limpio, gate **7 archivos / 0 violaciones** (5 nuevos
+ los 2 de duels).

**L15** (2026-11-01, T5a) — Lo que **no** se movió y es la decisión importante: `queue.ts` y
`redis-queue.ts` son dos IMPLEMENTACIONES de `IMatchmakingQueue`, es decir adaptadores, no dominio.
Moverlas habría tocado 70 archivos sin ganar una sola regla. El layout de claves y los scripts Lua
tampoco: el formato de almacenamiento no es política.

**L16** (2026-11-02, T5a) — **El review del PR #1592 corrigió el alcance de esta ola**: la primera
versión movió CINCO archivos a `domain/` y solo uno era una regla. Los otros cuatro no lo eran y
volvieron a `matchmaking/`: `bot-recovery-timeout.ts` (mecanismo `withTimeout` + `TimeoutError`),
`pause-controller.ts` (clase con estado mutable y logging: servicio de aplicación),
`redis-queue-grace.ts` (parser del JSON que vive en Redis: formato de almacenamiento) e
`instant-game-picker.ts` (política con `crypto.randomInt`: aleatoriedad no inyectada). El gate
pasaba en verde porque comprueba imports, no propósito.

**L17** (2026-11-02, T5a) — Consecuencia: se añade al ADR el **criterio de admisión** (decide, es
determinista, no deserializa, no orquesta) y el gate aprende una regla nueva: `node:crypto` está
prohibido en `domain/`, igual que el reloj. Una regla que saca un número aleatorio no se puede
razonar ni reproducir; se inyecta. T5a termina con **1 regla** en `domain/` y el gate en
**3 archivos / 0 violaciones** (1 de matchmaking + 2 de duels).

**L18** (2026-11-02, T5b) — `chess/` estrena `domain/` con **dos** reglas, elegidas con el criterio de
§3-bis y no por «importa infraestructura o no»: `engine-metrics.ts` (`computeMoveMetrics` +
`evaluateEngineDetection`: el veredicto de doble señal stdCPL + CV) y `engine-side-attribution.ts`
(`firstMover`, `splitBySide`: qué lado es dueño de cada ply). Las dos deciden, son deterministas y no
esperan a nadie. Verificado: `src/chess` 239/239, worker 2918 passed, gate **5 archivos / 0
violaciones** (2 de duels + 2 de chess + 1 de matchmaking).

**L19** (2026-11-02, T5b) — **Refutado el hallazgo de semgrep de `stockfish-provisioning.ts`**
(el que quedó registrado como deuda en #6480). Traza completa: `process.env.STOCKFISH_PATH`
(`env-schema.ts:184`, default `''`) → `env-validator.ts:268` → `config.stockfishPath` →
`bootstrap-chess.ts` → `probeStockfish` → `spawnSync(path, [], …)`. Las dos llamadas usan **array de
argumentos y ningún `shell: true`**, y el path lo pone el operador en el despliegue, no un jugador.
No hay vector alcanzable: sería explotable solo si alguien pusiera `shell: true` **y** el jugador
controlara `STOCKFISH_PATH`. Se documenta el veredicto; no se cambia el código.
**L20** (2026-11-02, T5c) — **`events/` se evalúa y se descarta, con evidencia.** El orden de
migración pedía una ola aquí, pero el módulo no tiene ninguna regla que promover: `listener.ts` y
`listener-recovery-strategy.ts` hablan con el RPC, `processor.ts` enruta y guarda el estado de
deduplicación, los `*-handlers.ts` producen efectos, `processed-events.ts` es una clase con un `Set`
acotado (estado, no regla), `block-sweeper.ts` trocea rangos con callback y `event-replay.ts` usa
Effect + logger. Lo único puro con forma de decisión es `pong-reason.ts`, y **no es de este módulo**:
es una regla de `games/pong/` que vive aquí por historia; moverla decide el dueño de `games/pong/` y
es otra conversación.

**L21** (2026-11-02, T5c) — Consecuencia escrita en el ADR **§3-ter (mapa de módulos)**: qué módulo
tiene `domain/`, qué contiene y por qué. Sirve para que la próxima ola no fabrique una carpeta vacía
para tachar la lista. `check:layers` seguirá diciendo **5 archivos** y ese número bajo es el correcto.
**L22** (2026-11-02, T6) — El frontend estrena `application/` con **caso de uso**, no con reglas:
`preflightGuard` decide si el flujo puede empezar y `computeNextDepositStep` decide aprobar o
depositar. Los hooks se quedan con wagmi, el reducer, los efectos y el analytics: son el adaptador.
Los dos flujos ya tenían una máquina de estados pura en `lib/`; lo que faltaba era la función que
decide **qué evento despachar**, no solo cómo transiciona.

**L23** (2026-11-02, T6) — Coste declarado: sacar el guard fuera del hook rompe el *narrowing*, así
que el hook lleva dos aserciones justo debajo del guard que las prueba. La alternativa limpia es que
el guard devuelva una unión discriminada con los valores ya estrechados.

**L24** (2026-11-02, T6) — Verificación: web **273 archivos / 2381 tests**, 19 tests nuevos en
`application/`, tsc y biome limpios, file-size limpio.

**L25** (2026-11-02, copy) — GGA bloqueó por texto de UI en inglés. Unificado en toda la app:
«Billetera no conectada» en los tres hooks de `duel-intent` (con sus dos aserciones) y en el
comentario de `deposit-machine.ts`. El `console.error` de `useDepositFlow.ts` quedó fuera de este
cambio: es preexistente y merece su propio arreglo con el logger estructurado.
