# Event Listener — Constitución del dominio

> **Status**: Active · **Versión**: 1.0 · **Última actualización**: 2026-05-05
> **Currency**: partially verified 2026-09-16. ✅ SUT exists: listener.ts (400 LoC, claimed 283). ❌ Not verified: all structural claims and property test traceability not checked. · **Owner**: cryptoduels-team
> **Naturaleza**: invariantes permanentes del subsistema de subscripción a eventos on-chain del Vault. Un solo SUT: `apps/worker/src/events/listener.ts` (283 LoC, clase `EventListener`).
> **NO es** spec de un cambio concreto (ver `docs/SPEC.md` y artefactos SDD para eso).
> **SÍ es** la base que cualquier change futuro del listener debe respetar y por la cual se le valida.
>
> **Dónde empezar a leer si llegas nuevo**: §0 (qué es) → §14 (vocabulario) → §1 (las 7 reglas) → §11 (cómo verificarlas).

## 0. Identidad

El listener es el **único hilo de ingesta on-chain → off-chain** del worker. Suscribe a los logs del contrato `CryptoDuelsVault` (eventos `Deposited`, `Withdrawn`, `DuelCreated`, `DuelResolved`, `DuelCancelled`, `SkillDuelResolved`, `SkillDuelDraw`) y los entrega a un consumidor único (`onLogs` callback inyectado, típicamente `processor.handleLogs`).

Tiene **dos modos de operación complementarios**:

- **WebSocket primary** — `viem.watchContractEvent` sobre `wsClient` cuando el endpoint WS está disponible. Latencia ~1 bloque (~2s post-L2, era ~3s en Ronin DPoS).
- **HTTP polling fallback** — `viem.getContractEvents` chunked sobre `httpClient` con intervalo `cfg.eventsPollIntervalMs` (default 2000ms post-L2, era 3000ms en DPoS). Activado al arrancar sin WS, o tras error WS, o tras `tryReconnectWs` fallido.

En ambos modos mantiene un **checkpoint persistente** (`lastProcessedBlock` + `ICheckpointStore`) que sobrevive a restarts. Al arrancar replaya desde `checkpoint+1` hasta el head actual; durante operación normal avanza el checkpoint solo después de procesar exitosamente cada batch.

> **Decisión arquitectural deliberada** (`listener.ts:90-130`): `setTimeout` (no `setInterval`). Cada tick se reschedule en el `finally` solo si el anterior completó. Razón: si `getContractEvents` tarda más que `eventsPollIntervalMs` (RPC lento sobre Ronin), `setInterval` encolaría callbacks solapadas que duplican procesamiento. `setTimeout` garantiza no-overlap.

**NO calcula** ganadores, **NO actualiza** balances, **NO firma** transacciones. Es un **conducto idempotente**: dado el mismo stream de eventos on-chain, produce el mismo stream de calls a `onLogs(logs)` exactamente una vez por bloque del contrato. La autoridad de procesamiento recae en el callback downstream.

> *"Tail -F sobre el contrato" es la imagen mental correcta. El listener es read-only para la chain y append-only para el consumidor. Sin checkpoint → reentry duplicaría eventos en cada restart. Con checkpoint → exactly-once delivery a nivel de bloque, at-least-once a nivel de log dentro del bloque (idempotencia delegada al processor).*

## 1. Las 7 propiedades no negociables

| # | Propiedad | Significado | Si falla |
|---|---|---|---|
| 1 | **INV-CheckpointMonotonic — `checkpoint` jamás retrocede** | Para toda secuencia de operaciones (`start`, `processLogs`, polling tick, replay), el valor observable de `checkpoint` solo aumenta o se mantiene igual. Nunca decrementa | Eventos ya procesados se re-entregarían al processor → duplicación de Deposits/Withdrawals → balance corrupto, doble-resolución de duelos |
| 2 | **INV-NoCheckpointAdvanceOnError — Error → checkpoint inmutable** | Si `onLogs(logs)` lanza o `getContractEvents`/`getBlockNumber` rechazan, `checkpoint` permanece exactamente en su valor previo. Recuperación automática en el siguiente tick: el rango se re-consulta desde el mismo `checkpoint+1` | Eventos perdidos: si checkpoint avanza ante un fallo del processor, esos logs nunca se reprocesan → fondos descuadrados, duelos huérfanos |
| 3 | **INV-CheckpointAdvancesByMaxBlock — Avance = `max(blockNumber)` del batch** | Tras `processLogs([log_1, ..., log_N])` exitoso, `checkpoint = max(log_i.blockNumber)`. Si los logs llegan out-of-order (RPC node con réplicas desincronizadas: `[60, 80, 75, 70]`), el checkpoint queda en `80n`, no en `70n` | Loss-of-events: si avanzase con `last.blockNumber` y los logs llegaran desordenados, eventos en bloques entre `last` y `max` se re-procesarían en el siguiente tick (duplicación) o se perderían (si el siguiente rango parte de `last+1`) |
| 4 | **INV-EmptyRangeAdvances — Rango vacío también avanza** | Si `getContractEvents({fromBlock, toBlock})` retorna `[]` y `toBlock > checkpoint`, entonces `checkpoint = toBlock`. Avance idempotente que evita re-querying del mismo rango vacío en cada poll | Polling stuck: chains con baja actividad re-consultarían los mismos 200 bloques eternamente → costo RPC × N por nada → rate limit de Ronin (100/s HTTP), DoS al worker. El optimizer de bandwidth está en este invariante |
| 5 | **INV-ChunkedRange — Cada query ≤ `RONIN_MAX_BLOCK_RANGE` (200n)** | Toda llamada a `getContractEvents` cumple `toBlock - fromBlock + 1n <= 200n`. El listener trocea rangos grandes (ej. replay de 50→500: 3 chunks de 200,200,50) | Ronin RPC rechaza con "block range too wide" → replay falla al arrancar tras downtime largo → worker no puede recuperar estado on-chain |
| 6 | **INV-NoOverlapNoGap — Chunks consecutivos: `next.from = prev.to + 1n`** | Para toda secuencia de chunks `[c_1, c_2, ..., c_K]` emitida en una replay o un tick de polling, `c_{i+1}.fromBlock === c_i.toBlock + 1n`. Cada bloque pertenece a exactamente un chunk dentro de la sesión | Overlap → eventos duplicados al processor (depende de la idempotency del processor cubrir; la arquitectura no debe asumirlo). Gap → eventos perdidos para siempre (no hay tail recovery del lado del listener una vez el checkpoint pasó por encima) |
| 7 | **INV-ReconnectSafety — `tryReconnectWs` solo detiene polling si WS realmente reconectó** | Tras `tryReconnectWs()`, el listener cumple: si `this.unwatch !== null` (WS confirmado), `this.isPolling = false` y `pollingTimer = null`. Si `this.unwatch === null` (WS falló al reintentar), `isPolling` y `pollingTimer` permanecen activos | Issue #231: `startWsSubscription` capturaba sus errores y llamaba `startPolling`, que early-returneaba por `isPolling=true`. Después `tryReconnectWs` seteaba `isPolling=false` + clearTimeout → listener sin WS y sin polling → stuck hasta restart, eventos perdidos durante el gap |

## 2. Flujo conceptual en 4 fases

```
[1] BOOTSTRAP            start(fromBlock?)
                         ├─ load checkpoint from store (or 0n)
                         ├─ if fromBlock provided: override
                         └─ replayMissedEvents(): chunked from checkpoint+1 → head

[2] REAL-TIME            if wsClient: watchContractEvent (primary)
                         else:        startPolling (fallback)

[3] PROCESS              for each batch (WS push or polling chunk):
                         ├─ compute maxBlock = max(log.blockNumber for log in batch)
                         ├─ try: await onLogs(batch)
                         │        on success: checkpoint = maxBlock (or queriedToBlock if empty)
                         │        on throw:   checkpoint UNCHANGED, error logged, retry next tick
                         └─ persist checkpoint to store (fire-and-forget)

[4] RECOVERY             on WS error → switchToPolling()
                         polling tick → tryReconnectWs() if wsClient
                         on stop() → unwatch + clearTimeout + isPolling=false
```

**La frontera entre fase [3] y [4] es la atomicidad del avance.** El checkpoint se compromete solo después del `await onLogs(batch)` exitoso. Si el processor lanza, no hay "rollback parcial" — el batch se reentregará completo en el siguiente tick. Esta semántica se llama **at-least-once delivery con barrier de checkpoint**: el listener NO garantiza exactly-once al processor; el processor debe ser idempotente.

### Diagrama de capas

```mermaid
flowchart TB
    Start[start fromBlock?] --> LoadCkpt[load checkpoint from ICheckpointStore]
    LoadCkpt --> Replay[replayMissedEvents in chunks of 200n]
    Replay --> Decision{wsClient?}
    Decision -->|yes| WsSub[watchContractEvent]
    Decision -->|no| Poll[startPolling setTimeout loop]
    WsSub -->|onLogs push| Process[processLogs]
    WsSub -->|onError| Switch[switchToPolling]
    Switch --> Poll
    Poll -->|each tick| GetLogs[getContractEvents chunked]
    GetLogs --> Process
    Process -->|success| Advance[checkpoint = maxBlock or queriedToBlock]
    Process -->|throw| Stay[checkpoint UNCHANGED]
    Advance --> Persist[checkpointStore.setLastProcessedBlock]
    Poll -->|wsClient available| TryReconnect[tryReconnectWs]
    TryReconnect -->|unwatch assigned| StopPoll[isPolling=false, clearTimeout]
    TryReconnect -->|unwatch null| KeepPoll[keep polling — REGRESSION #231]
```

**Lectura rápida**: arriba = arranque y replay. Centro = elección de modo y push/pull de logs. Abajo = punto de commit del checkpoint y el camino de recuperación. La rama `KeepPoll` es la garantía que cierra el bug histórico #231.

## 3. Defensa en profundidad

Las propiedades no se garantizan con una sola línea. Capas redundantes que se pisan:

| Invariante | Capa 1 | Capa 2 | Capa 3 |
|---|---|---|---|
| CheckpointMonotonic (#1) | `lastProcessedBlock` se asigna solo con `maxBlock` (computed antes), o con `queriedToBlock` (siempre `> lastProcessed` por la guarda explícita) | `ICheckpointStore.setLastProcessedBlock` impl in-memory tiene guarda `if (block > this.block) { this.block = block; }` | Property test: arbitrary secuencias de `processLogs` con block numbers diversos verifican `checkpoint(t+1) >= checkpoint(t)` |
| NoCheckpointAdvanceOnError (#2) | `processLogs` calcula `maxBlock` ANTES del `await onLogs`. La asignación `lastProcessedBlock = maxBlock` está **después** del await — si lanza, no se ejecuta | `try/catch` en el polling tick captura excepciones del scope completo (incluyendo `getBlockNumber`/`getContractEvents`); el `finally` solo reschedule, no avanza checkpoint | Property test: `onLogs` con rejection 100% verifica que `checkpoint === before` post-tick; segunda property con `getBlockNumber` rejecting único cubre el path RPC |
| CheckpointAdvancesByMaxBlock (#3) | Loop `for (const log of logs) if (log.blockNumber > maxBlock) maxBlock = log.blockNumber` cubre out-of-order | TypeScript `Log.blockNumber: bigint \| null` — la guarda `if (log.blockNumber && ...)` skipea nulls (logs pre-confirmation) | Property test con `fc.array(fc.bigInt(...))` shuffled verifica `checkpoint === max(blocks)` |
| EmptyRangeAdvances (#4) | Branch explícito `else if (queriedToBlock && queriedToBlock > this.lastProcessedBlock)` | Solo en polling+replay (donde se conoce `queriedToBlock`). WS push no pasa `queriedToBlock` → no avanza si batch vacío (correcto: WS no consulta rangos vacíos) | Property test: rangos vacíos consecutivos avanzan checkpoint a `toBlock` final, no requierying los mismos bloques |
| ChunkedRange (#5) | Constante `RONIN_MAX_BLOCK_RANGE = 200n` en cabecera del archivo, comentada con motivación (Ronin RPC limit) | Aritmética chunk: `toBlock = from + RONIN_MAX_BLOCK_RANGE - 1n < latest ? from + RONIN_MAX_BLOCK_RANGE - 1n : latest` — el `<` garantiza el cap | Property test con `fc.bigInt({min:0n, max:10000n})` verifica `toBlock - fromBlock + 1n <= 200n` para cada chunk emitido |
| NoOverlapNoGap (#6) | `fromBlock = toBlock + 1n` al final del while loop (replay y polling tick) | Inicio: `fromBlock = lastProcessedBlock + 1n` — nunca incluye un bloque ya procesado | Property test: tras `start()` con N bloques en replay, todos los chunks emitidos tienen `next.from === prev.to + 1n` y unión cubre `[checkpoint+1, head]` exacta |
| ReconnectSafety (#7) | `if (!this.unwatch) { logger.warn('events:ws_reconnect_failed_keep_polling'); return; }` — early return ANTES de tocar `isPolling`/`pollingTimer` | Comentario inline en `listener.ts:151-154` documenta el invariante (referencia explícita a issue #231) | REGRESSION pin determinista en `listener-mutation-coverage.test.ts::REGRESSION-#231` + property test que randomiza WS retry success/failure |

> *Si una capa cae por bug, la siguiente atrapa. La frontera de ingesta on-chain es la primera defensa contra reentry, RPC rate-limit, y stuck listeners. Cualquier crack aquí compromete la consistencia entre cadena y worker.*

## 4. Diferencia con un orquestador ad-hoc (alma del módulo)

Lo que un orquestador ad-hoc (event handler inline en main) hace y el listener **NO** hace:

| Listener ad-hoc | EventListener domain |
|---|---|
| `setInterval(poll, 3000)` con callbacks que se solapan bajo RPC lento | `setTimeout` recursivo en `finally` — no overlap |
| Checkpoint en variable local; perdido en restart | `ICheckpointStore` inyectado (Redis o in-memory) — sobrevive restarts |
| `fromBlock = 0` al arrancar (re-procesa todo) | `replayMissedEvents` desde checkpoint+1; deploy block como bootstrap | 
| `getLogs({fromBlock: 0, toBlock: 'latest'})` sin chunking | Loop con `RONIN_MAX_BLOCK_RANGE` chunks |
| Avance optimista de checkpoint antes del processing | Avance solo después del `await onLogs(batch)` exitoso |
| WS y polling como caminos separados que duplican procesamiento | Mutex implícito (un solo `processLogs`); WS reconecta de polling vía `tryReconnectWs` |
| Errores de RPC propagados hacia caller (crash worker) | `try/catch` en tick body; log + retry |
| `last.blockNumber` como avance (asume orden) | `max(blocks)` (out-of-order safe) |
| Chunks que pueden solaparse o dejar gaps tras refactor | `next.from = prev.to + 1n` invariante chequeado por property test |

> *Si algún feature roza la columna izquierda, se rechaza. El listener es disciplina sobre la consistencia entre chain y worker — no flexibilidad de implementación.*

## 5. Validación senior

**Validan (Apple / Microsoft / Google):**
- Cada propiedad de las 7 con **test property-based** que cubre el espacio (block numbers `bigint` arbitrarios, batches con out-of-order logs, errores random en `onLogs`, replay sobre rangos de hasta 10000 bloques)
- Checkpoint commit semantics: at-least-once, idempotency delegada al processor, comentado en código
- `setTimeout` reescheduling en `finally` (no `setInterval`) — patrón citado en cabecera del archivo
- `tryReconnectWs` chequea `this.unwatch` antes de tear-down — REGRESSION pin a issue #231 explícito
- `RONIN_MAX_BLOCK_RANGE` como constante con comentario justificando (Ronin RPC limit)
- `ICheckpointStore` interfaz inyectable (in-memory para tests, Redis para prod)

**Rechazan sin pestañear:**
- `setInterval` para polling — overlaps bajo RPC lento, anti-pattern resilience-patterns §4
- Checkpoint avanzando antes del `await onLogs` — pérdida de eventos al primer fallo del processor
- `last.blockNumber` como avance — out-of-order RPC nodes rompen invariante
- Polling sin chunking — Ronin rechaza ranges > 200 blocks
- WS subscription sin fallback — un disconnect deja al worker sordo permanentemente
- Tests que solo cubran happy path. **El listener vive y muere en su path de error y reconexión**
- Cualquier approach que silencie errores del processor sin loguear ni reintentar

## 6. Las 9 preguntas adversariales

Los tests deben dar respuesta concreta a estas **antes** de cualquier cambio:

1. ¿Qué pasa si el processor (`onLogs`) lanza una excepción durante el procesamiento de un batch?
2. ¿Qué pasa si `getContractEvents` rechaza con un timeout RPC en mitad del replay?
3. ¿Qué pasa si los logs llegan out-of-order del RPC `[60, 80, 75, 70]`?
4. ¿Qué pasa si el checkpoint se quedó atrás 5000 bloques tras un downtime largo?
5. ¿Qué pasa si una chain con baja actividad (Ronin testnet, weekend) reporta 0 eventos en cada poll?
6. ¿Qué pasa si el WS se desconecta y el reintento falla 3 veces consecutivas?
7. ¿Qué pasa si `start()` se llama con `fromBlock` por debajo del checkpoint persistido?
8. ¿Qué pasa si `stop()` se llama mientras un tick de polling está in-flight?
9. ¿Qué pasa si `setLastProcessedBlock` del store rechaza (Redis caído)?

Si la suite de tests no tiene respuesta concreta a cada una **antes** de implementar un cambio, no es TDD del dominio ideal. (Ver §10 para preguntas que se rechazan conscientemente y §11 para el mapeo a tests concretos.)

## 7. Operacionalización

Esta constitución se traduce en código por **tres vías complementarias**:

| Capa | Forma | Responsabilidad |
|---|---|---|
| **Property-based tests** | `fast-check` 4.7 en `listener.property.test.ts` (7 INV-X) | Cada propiedad de §1 verificada contra inputs aleatorios con shrinking |
| **Tests ejemplo-based** | `listener.test.ts` (10 tests existentes), `listener-mutation-coverage.test.ts` (19 tests, REGRESSION-#231 incluido) | Casos canónicos con nombres + boundary cases explícitos + mutation kills |
| **Defensa en código** | Constantes nombradas (`RONIN_MAX_BLOCK_RANGE`), comentarios inline en bug fixes (#231), `setTimeout` recursivo, `await` antes de avance | §3, una capa por sección |

**Regla de oro**: cualquier change futuro de `listener.ts` se rechaza si rompe alguno de los siete invariantes de §1. Sin excepciones.

## 8. Referencias

- Memoria Engram: `architecture/listener-grade-up-p3-1` (esta sesión)
- Memoria Engram: `bugfix/listener-tryreconnectws-stuck` (issue #231 fix)
- Memoria Engram: `pattern/listener-stryker-round-2` (mutation testing 80.14%)
- Constitución hermana: `docs/constitutions/NONCE-QUEUE-CONSTITUTION.md` — consumidor on-chain (operator txs paralelo al listener)
- Constitución hermana: `docs/constitutions/WS-SAGA-CONSTITUTION.md` — la saga que recibe del processor
- Constitución hermana: `docs/constitutions/SCHEMAS-CONSTITUTION.md` — mismo patrón estructural (P2.3)
- Skill: `.pi/skills/resilience-patterns/SKILL.md` — circuit breaker, retry, backoff
- Skill: `.pi/skills/test-driven-development/SKILL.md` — property-based testing fundamentals
- `docs/RONIN.md` — RPC limits (HTTP 100/s, 140k/dia; WS 10/s)
- `docs/ARCHITECTURE.md` — relación listener→processor→saga

## 9. Layers del TDD

La constitución se traduce a tests en **cuatro capas**, cada una con propósito distinto. Si una capa no existe, la otra no compensa.

| Capa | Archivo | Granularidad | Qué demuestra |
|---|---|---|---|
| **Property-based** | `listener.property.test.ts` (7 INV-X / 9 it() blocks) | observable post-`start()` o post-`processLogs` | Las 7 INV-X de §1, con `fast-check` 4.7 numRuns 20-25; INV-CheckpointMonotonic y INV-NoCheckpointAdvanceOnError tienen 2 it() blocks cada una para cubrir paths separados |
| **Adversariales narrativos** | `listener.test.ts` (10 tests: L.1-L.9 + checkpoint persistence) | escenario nombrado | Casos canónicos del happy path + 1 sample por error |
| **Mutation coverage** | `listener-mutation-coverage.test.ts` (19 tests, MK-L-1..19) | mutation kill | Aseguran que el suite mate Stryker mutations específicas (80.54% score) |
| **REGRESSION pin** | `listener-mutation-coverage.test.ts::REGRESSION-#231` | bug determinista | Issue #231 — ws retry fail con polling tear-down |

## 10. Properties FUERA DE SCOPE en este dominio (rechazos conscientes)

El listener **no testea** los siguientes items, no por pereza sino porque pertenecen a capas adyacentes. Si alguno aparece como gap en una review, no es bug del dominio — es un test fuera de sitio.

| # | Pregunta adversarial | Por qué fuera de scope | Dónde sí se testea |
|---|---|---|---|
| 1 | Reorg detection (block hash cambia retro) | Ronin DPoS, finalidad de 1 bloque (~3s), reorgs no aplican en práctica. Ethereum L1 sí los necesitaría con `confirmDepth` | Si en el futuro CryptoDuels migra a un L2 con reorgs, añadir `confirmDepth` config + test específico |
| 2 | Idempotencia del processor downstream | Responsabilidad del consumidor. El listener entrega at-least-once; el processor garantiza exactly-once vía `processedTxHashes` set | `processor.ts` + `processor.test.ts` (P3.2) |
| 3 | Order de eventos dentro del mismo bloque | El RPC los entrega en orden de `logIndex`; el listener no reordena | `processor.ts` consume en orden recibido |
| 4 | RPC rate-limit handling con backoff | Capa upstream (`resilience-patterns/circuit-breaker`); el listener solo loggea y retry next tick | `infra/circuit-breaker.ts` (P3.4) |
| 5 | Crash mid-write del store (Redis caído al persistir) | Fire-and-forget by design — error logueado pero no propagado. Recovery por replay desde checkpoint anterior | Diseño aceptado: en peor caso, replay duplica un batch (idempotency del processor cubre) |
| 6 | Polling tick contra mismo bloque que WS push | WS y polling son mutuamente exclusivos en run-time (`switchToPolling` desactiva WS antes; `tryReconnectWs` desactiva polling después). El estado intermedio existe solo durante la transición y `processLogs` es no-reentrante | Tested implícitamente en MK-L-12 (success) y MK-L-18 (switch) |
| 7 | Cancelación de un `start()` en flight | No hay cancelation token; `stop()` solo afecta polling timer y WS unwatch. Un `start()` mid-replay no se aborta — completa | Diseño aceptado: replay es atómico al run-time, no preemptible |
| 8 | Múltiples instancias del listener compitiendo | Single-instance worker por contrato. Multi-instance requiere lock distribuido sobre el checkpoint | Out-of-scope hasta scaling horizontal real |
| 9 | Historic replay desde block 0 (chain entera) | Ronin tiene millones de bloques; replay desde 0 tomaría horas. `vaultDeployBlock` es el bootstrap | Config `vaultDeployBlock` cubre el caso real |

> *Estos nueve rechazos no son "no testeable" — son "testeable en otro layer". Quien escribe un test del listener para idempotency del processor está haciéndolo mal.*

## 11. Traceability matrix

Garantía dual: cada **propiedad** de §1 tiene un test concreto que falla si se rompe, y cada **pregunta adversarial** de §6 también.

### 11.A — Propiedades del §1 → Test

| # | Propiedad | Test concreto |
|---|---|---|
| 1 | INV-CheckpointMonotonic | `listener.property.test.ts::INV-CheckpointMonotonic` (2 it() blocks: empty-batch flow via queriedToBlock + non-empty-batch flow via max(blockNumber)) + `listener.test.ts::L.4 — empty range advances` |
| 2 | INV-NoCheckpointAdvanceOnError | `listener.property.test.ts::INV-NoCheckpointAdvanceOnError` (2 props: onLogs throws → checkpoint stays; getBlockNumber rejects → checkpoint stays) + `listener.test.ts::L.8 — poll tick with error` |
| 3 | INV-CheckpointAdvancesByMaxBlock | `listener.property.test.ts::INV-CheckpointAdvancesByMaxBlock` (1 prop: shuffled batches of arbitrary block numbers → checkpoint = max) + `listener-mutation-coverage.test.ts::MK-L-15` |
| 4 | INV-EmptyRangeAdvances | `listener.property.test.ts::INV-EmptyRangeAdvances` (1 prop: consecutive empty ranges → checkpoint advances to last toBlock) + `listener.test.ts::L.4 — empty range advances` |
| 5 | INV-ChunkedRange | `listener.property.test.ts::INV-ChunkedRange` (1 prop: arbitrary replay span → every chunk satisfies toBlock - fromBlock + 1n <= 200n) + `listener-mutation-coverage.test.ts::MK-L-13` |
| 6 | INV-NoOverlapNoGap | `listener.property.test.ts::INV-NoOverlapNoGap` (1 prop: arbitrary replay span → consecutive chunks satisfy next.from = prev.to + 1n) + `listener.test.ts::L.9 — replayMissedEvents in chunks` |
| 7 | INV-ReconnectSafety | `listener.property.test.ts::INV-ReconnectSafety` (1 prop: random WS retry success/failure outcomes → polling state matches unwatch presence) + `listener-mutation-coverage.test.ts::REGRESSION-#231` + `MK-L-12` |

### 11.B — Preguntas adversariales del §6 → Test

| Q | Pregunta | Test/archivo concreto |
|---|---|---|
| 1 | `onLogs` lanza excepción | `listener.property.test.ts::INV-NoCheckpointAdvanceOnError::onLogs throws` + `listener.test.ts::L.8` |
| 2 | `getContractEvents` rechaza | `listener.property.test.ts::INV-NoCheckpointAdvanceOnError::getBlockNumber rejects` + `listener-mutation-coverage.test.ts::MK-L-17` |
| 3 | Logs out-of-order | `listener.property.test.ts::INV-CheckpointAdvancesByMaxBlock` + `listener-mutation-coverage.test.ts::MK-L-15` |
| 4 | Checkpoint atrás 5000 bloques | `listener.property.test.ts::INV-ChunkedRange` y `INV-NoOverlapNoGap` (ambos con replay span hasta 10000) + `listener.test.ts::L.9` |
| 5 | Chain con 0 eventos por poll | `listener.property.test.ts::INV-EmptyRangeAdvances` + `listener.test.ts::L.4` y `L.6` |
| 6 | WS retry falla N veces | `listener.property.test.ts::INV-ReconnectSafety` + `listener-mutation-coverage.test.ts::REGRESSION-#231` |
| 7 | `start()` con `fromBlock` < checkpoint persistido | Cubierto por design: `fromBlock` parámetro override absoluto. Test futuro si se cambia semántica. Por ahora rechazo consciente: caller responsability |
| 8 | `stop()` mid-tick | `listener-mutation-coverage.test.ts::MK-L-19` (stop durante polling no permite ticks posteriores) |
| 9 | `setLastProcessedBlock` rechaza | Rechazo consciente — ver §10 row 5 (fire-and-forget by design en `listener.ts:253-260`; error logged but not propagated). Recovery por replay desde checkpoint anterior |

> *Si añades una propiedad nueva (#8+) o pregunta nueva (Q10+), DEBE aparecer aquí con un test concreto antes de cerrar el PR — o aparecer en §10 como rechazo consciente con razón.*

## 12. Methodology — pinning fast-check counterexamples

Cuando una property test encuentra un counterexample (fast-check shrink output), el bug DEBE convertirse en un test determinista antes de mergear el fix:

```ts
it('REGRESSION-#NNN — <one-line description>', () => {
  // Inputs from the shrunk counterexample:
  const blocks = [60n, 80n, 75n, 70n];
  // Same assertion that originally failed
  expect(listener.checkpoint).toBe(80n);
});
```

**Por qué**: fast-check usa seeds aleatorios. Si el shrink no se pinea, el bug puede regresar invisible (un seed futuro puede no replicarlo). El test pinned garantiza que el fix es estable.

**Caso histórico documentado — REGRESSION-#231**: durante mutation round 2 (PR #230), self-review del flow conceptual reveló que `tryReconnectWs` no verificaba el side-effect observable de `startWsSubscription` (el internal try/catch silenciaba errores). Issue #231 abrió, fix aplicado en PR #232 con TDD strict (RED test reproduciendo + GREEN minimal fix). Pin determinista en `listener-mutation-coverage.test.ts::REGRESSION-#231` previene regresión. Lección documentada en engram #932: "tests existentes no garantizan que TODOS los paths de error estén ejercitados — sólo los que el escritor pensó".

**Caso vacío en P3.1**: el grade-up no introduce código nuevo — el SUT (283 LoC) ya cumplía las 7 propiedades antes del property test. Esto es esperado en un grade-up de un módulo que ya pasó por iteraciones manuales (Stryker round 1+2, REGRESSION-#231) — los property tests actúan como pin futuro contra mutaciones.

## 13. Decision log — por qué este diseño y no otro

Las decisiones arquitecturales del dominio no son obvias. Documentadas aquí para que un reviewer futuro entienda los trade-offs antes de proponer cambios.

| Decisión | Alternativas descartadas | Por qué |
|---|---|---|
| **`setTimeout` recursivo en `finally`, NO `setInterval`** | `setInterval(tick, 3000)` | `setInterval` encolaría callbacks solapadas si un tick excede el intervalo (RPC lento sobre Ronin). `setTimeout` garantiza no-overlap por diseño |
| **Checkpoint avanzar SOLO post-`await onLogs`** | Avance optimista pre-await | Atomicidad del barrier: si processor lanza, el batch se reentregará. Avance optimista pierde eventos al primer fallo del processor |
| **`max(blockNumber)` para el avance, NO `last.blockNumber`** | Asumir orden cronológico de logs | Algunos RPC nodes con réplicas desincronizadas entregan logs out-of-order. `last` rompería la monotonicidad. `max` es robusto |
| **`queriedToBlock` para empty-range advance** | Solo avanzar si hay eventos | Polling stuck en chains con baja actividad: re-querying del mismo rango vacío × eternamente. `queriedToBlock` cierra esa rate-limit DoS |
| **`RONIN_MAX_BLOCK_RANGE = 200n` constante con comentario** | Inline 200n en cada llamada | Documentar la motivación (Ronin RPC limit). Si Ronin sube el límite, un cambio en una línea |
| **WS primary + HTTP polling fallback (no solo HTTP)** | Solo HTTP polling siempre | WS latencia ~1 bloque (~2s post-L2), HTTP ~2000ms+RPC roundtrip. UX matchmaking se beneficia de WS. Fallback cubre WS unstable |
| **`tryReconnectWs` chequea `this.unwatch`** | Asumir éxito de `startWsSubscription` | Issue #231: `startWsSubscription` con catch interno + caller asumiendo éxito → listener stuck. Verificación del side-effect observable |
| **`ICheckpointStore` interfaz inyectable** | Hard-code Redis o in-memory | Tests usan in-memory; prod usa Redis. Inyección permite swap sin tocar listener |
| **Fire-and-forget en `setLastProcessedBlock`** | `await` con propagación de error | Persistencia es non-fatal: peor caso replay en restart. Bloquear processing por escritura del store sería worse UX |
| **Replay desde `vaultDeployBlock` en first run** | Replay desde 0 (chain genesis) | Vault deployment es el primer bloque relevante; antes solo ruido. Optimización × milliones de bloques |
| **7 INV-X (no 8 ni 6)** | Más invariantes granulares | 7 cubre el espacio sin redundancia. Reorg, processor idempotency, RPC backoff son out-of-scope (§10) |

**Cuándo revisitar**: si CryptoDuels migra a un L2 con reorgs reales (Arbitrum, Optimism), añadir `confirmDepth` config + test de re-entry sobre block hash mismatch. Si scaling horizontal del worker, añadir lock distribuido sobre `ICheckpointStore`. Si el processor pasa a ser non-idempotent, retornar a exactly-once (saga two-phase commit).

## 14. Glosario

Términos usados en este doc, en orden de aparición conceptual:

| Término | Significado |
|---|---|
| **Listener** | Componente que suscribe (push) o consulta (pull) eventos on-chain y los reenvía a un consumidor. Aquí: clase `EventListener` |
| **Checkpoint** | Block number tras el cual todos los eventos ya fueron procesados exitosamente. `lastProcessedBlock` en código |
| **Replay** | Proceso de re-consultar eventos en un rango histórico (`checkpoint+1` → `head`) tras un restart o downtime |
| **WS subscription** | Conexión WebSocket persistente al RPC node que pushea logs en tiempo real. `viem.watchContractEvent` |
| **Polling fallback** | Modo HTTP donde el listener consulta `getContractEvents` cada `eventsPollIntervalMs`. Activado si WS falla o no está configurado |
| **Chunk** | Sub-rango de bloques `[fromBlock, toBlock]` con `toBlock - fromBlock + 1n <= 200n`. Unidad de query a `getContractEvents` |
| **At-least-once delivery** | Garantía que cada evento se entrega al callback ≥ 1 vez. El listener provee at-least-once; el processor debe ser idempotente |
| **Exactly-once delivery** | Garantía que cada evento se entrega ≤ 1 vez. Out-of-scope para el listener (delegado al processor) |
| **Idempotente (processor)** | Llamar `onLogs` con el mismo log dos veces produce el mismo estado que llamarlo una vez. Responsabilidad downstream |
| **Out-of-order logs** | Logs entregados por el RPC en orden distinto al cronológico de blockNumber. RPC nodes con réplicas desincronizadas |
| **Reorg (block reorganization)** | Chain rewind donde block hash de un bloque histórico cambia. Aplica a Ethereum L1, no a Ronin DPoS |
| **Confirm depth** | Número de confirmaciones a esperar antes de procesar un evento. 1 en Ronin, 12+ en Ethereum L1 |
| **Property test** | Test que verifica una propiedad sobre N inputs aleatorios (ej. `INV-CheckpointMonotonic` para toda secuencia de processLogs). Complementa example-based |
| **Shrinking (fast-check)** | Cuando un property test falla, fast-check reduce el counterexample al mínimo input que reproduce el fallo. Crítico para REGRESSION pins legibles |
| **REGRESSION pin** | Test determinista que freezea un counterexample histórico. P3.1 hereda REGRESSION-#231 de PR #232 |
| **Mutation testing (Stryker)** | Inyecta mutaciones al SUT y verifica que tests las matan. Listener score 80.54% post-PR #232 |
