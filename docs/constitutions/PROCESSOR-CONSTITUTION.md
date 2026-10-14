# Processor — Constitución del dominio

> **Status**: Active · **Versión**: 2.2 · **Última actualización**: 2026-05-05
> **Currency**: partially verified 2026-09-16. ✅ All named SUTs exist: processor.ts, listener.ts, types.ts, event-bus.ts, wide-logger.ts, abi.ts, delivery-manager.ts. Test files exist. ❌ Not verified: INV-X traceability and property test content not checked. · **Owner**: cryptoduels-team
> Note (2026-08-31): desde la v2.2 el processor se modularizó: dispatch → `events/commands/{created,resolved,cancelled}.ts`, `balance-handlers.ts`, `skill-handlers.ts`, `chess-handlers.ts`, `pong-handlers.ts`. Las referencias a números de línea concretos apuntan a `processor.ts` en la revisión 2026-05-05; hoy, guíese por nombres de símbolo/módulo. Se añadió `pongGameManager` como dependencia opcional (Pong, gameType 4).
> **Naturaleza**: invariantes permanentes del módulo que traduce eventos on-chain a estado del worker y notificaciones al jugador.
> **NO es** spec de un cambio concreto (ver `docs/SPEC.md` y artefactos SDD para eso).
> **SÍ es** la base que cualquier change futuro debe respetar y por la cual se le valida.
>
> **Dónde empezar a leer si llegas nuevo**: §0 (qué es) → §11 (vocabulario) → §1 (las 8 reglas) → §13 (property tests ejecutables P3.2) → §10 (cómo verificarlas) → §12 (por qué estas decisiones) → §7 (techo honesto del 70,37 %).

## 0. Identidad

El processor es el **traductor canónico** que toma eventos emitidos por el contrato `CryptoDuelsVault` y los convierte en cuatro efectos coordinados: estado actualizado del worker, integridad del matchmaking (clear de los duelos terminados), notificaciones al jugador, y eventos de dominio para el resto del sistema.

**NO origina eventos**, **NO mueve fondos**, **NO decide resultados**. Solo interpreta lo que el contrato ya hizo y propaga esa verdad hacia adentro.

> *"Traductor canónico" es la clave filosófica. Si el processor improvisa o pierde un evento, el worker miente sobre lo que realmente pasó on-chain.*

La frontera mental es nítida: **el contrato es el oráculo, el processor es el lector fiel**. Si en algún momento el processor tiene que "decidir" algo más allá de mapear evento → efecto, está rompiendo su contrato y el problema está en otro sitio.

## 1. Las 8 propiedades no negociables

| # | Propiedad | Significado | Si falla |
|---|---|---|---|
| 1 | **Idempotencia por `txHash:logIndex`** | Un evento se procesa exactamente una vez, aunque llegue 5 veces en polls distintos | Doble notificación, doble actualización de estado, payouts duplicados percibidos |
| 2 | **Cohesión del efecto + recovery por idempotencia** | Los efectos secundarios de un handler (state, matchmaking, bus, delivery) se ejecutan en orden documentado por evento. La atomicidad real **no es transaccional** — viene por idempotencia (#1): si el worker crashea a mitad, el reintento converge al mismo estado final | Estado fragmentado de forma permanente — solo evitable si la propiedad #1 funciona |
| 3 | **Recuperabilidad ante fallo del handler** | Si el handler revienta a mitad, el evento sale del set de dedup y se reintenta en el siguiente poll | Evento perdido para siempre; jugador sin notificar |
| 4 | **Autoridad on-chain** | El contrato es la única verdad; el processor solo refleja. Nunca asume, nunca se adelanta | Worker contradice al contrato → confianza rota |
| 5 | **Honestidad observable** | Cada evento procesado deja log estructurado con `action`, `duelId`, `txHash`, `timestamp` | Imposible auditar movimiento de fondos cuando algo va mal |
| 6 | **Entrega crítica con ACK** | `match:found`, `duel:resolved`, `duel:cancelled` van por `DeliveryManager` (retry hasta confirmación). Pings de progreso (`duel:resolving`) son fire-and-forget | Jugador con micro-desconexión nunca ve el resultado de su duelo |
| 7 | **Decodificación tolerante** | Un log mal formado o con ABI inconsistente no rompe el batch — se loguea como `decode_failed` y se continúa | Un evento corrupto bloquea todos los siguientes |
| 8 | **Degradación elegante de dependencias opcionales** | `bus`, `publicClient`, `deliveryManager`, `chessGameManager`, `pongGameManager` son inyectables. Si falta alguno, el processor sigue funcionando con el camino básico | Worker que no arranca por dependencia transitoria caída |

## 2. Flujo conceptual en 7 fases

```
[1] BATCH        listener entrega Log[] al processor

[2] DEDUP        eventKey = `${txHash}:${logIndex}`
                 si está en processedEvents → return (skip)
                 si no, add al set

[3] CLEANUP      si processedEvents.size > 10_000:
                 eliminar la mitad más vieja (FIFO best-effort)

[4] DECODE       decodeEventLog(abi, data, topics)
                 si revienta → log decode_failed + return

[5] DISPATCH     switch decoded.eventName:
                 → handleDuelCreated / handleDuelResolved /
                   handleDuelCancelled / handleDeposited /
                   handleWithdrawn / handleSkillDuelResolved /
                   handleSkillDuelDraw

[6] EFFECT       cada handler: actualizar duelState + clearDuel
                 en matchmaking + bus.emit + delivery (crítico)
                 + wideLogger (audit)

[7] ON ERROR     si el handler tira:
                 processedEvents.delete(eventKey) → permite retry
                 log events:process_log_failed
```

**El paso [2] es el punto crítico del sistema.** Marcar como procesado **antes** de llamar al handler garantiza que un crash a medio handler libere el slot para retry. Marcarlo después abriría una ventana donde el mismo evento podría procesarse dos veces si el polling es agresivo.

### Diagrama de capas

```mermaid
flowchart LR
    Contract[CryptoDuelsVault<br/>on-chain] -->|emit Log| Listener[Event Listener<br/>listener.ts]
    Listener -->|batch logs| Processor[Event Processor<br/>processor.ts]
    Processor -->|dedup txHash:logIndex| Dedup[(processedEvents Set)]
    Processor -->|decodeEventLog| Decode{decode OK?}
    Decode -->|no| Audit[wideLogger<br/>decode_failed]
    Decode -->|yes| Dispatch[Dispatch por eventName]
    Dispatch --> Handler[handleDuelCreated /<br/>handleDuelResolved / etc.]
    Handler --> State[DuelStateManager<br/>duel-state.ts]
    Handler --> Queue[MatchmakingQueue<br/>queue.ts<br/>clearDuel]
    Handler --> Bus[Domain Bus<br/>event-bus.ts]
    Handler --> Delivery[DeliveryManager<br/>delivery-manager.ts]
    Delivery -->|critical + ACK retry| Client[Cliente WS]
    Reaper[DuelReaper<br/>duel-reaper.ts] -.->|reconciliation| State
```

**Lectura rápida**: el contrato emite eventos, el listener los entrega en batch al processor. El processor primero deduplica (no procesar dos veces el mismo `txHash:logIndex`), luego decodifica el ABI; si la decodificación falla, deja log y continúa con el siguiente. Si pasa, el dispatch lo manda al handler correcto, que ejecuta cuatro efectos coordinados: actualizar `duelState`, limpiar el matchmaking si es un duelo terminado, emitir al bus para subscribers, y notificar al cliente vía DeliveryManager con ACK + retry. El reaper opera en paralelo reconciliando duelos huérfanos.

## 3. Defensa en profundidad

| Invariante | Capa 1 | Capa 2 | Capa 3 |
|---|---|---|---|
| Sin double-process | Set in-memory `processedEvents` con `txHash:logIndex` | Cleanup a la mitad cuando supera 10k entradas | El estado on-chain mismo es inmutable: aun si se procesa dos veces, el efecto idempotente en `duelState` (resolveDuel sobre duelo ya resuelto) no causa daño |
| Sin batch-crash | `try/catch` alrededor de `decodeEventLog` | `try/catch` alrededor del handler entero | Borrado del `processedEvents` en error → próximo poll lo ve como nuevo |
| Sin notificación perdida | `DeliveryManager.trackCritical` con ACK + retry hasta `maxRetries` | Fallback a `sessions.notifyPlayer` directo si no hay deliveryManager | Retry timer del DeliveryManager (`ackTimeoutMs × maxRetries`) cubre micro-disconnects de forma emergente — si el cliente se reconecta dentro de la ventana, el siguiente reintento le llega |
| Sin estado divergente | Lectura on-chain de `duels[duelId]` para tracking VRF | `duelState` local actualizado en cada handler | Reaper periódico detecta duelos huérfanos y los reconcilia |

> *Si una capa cae por bug, la siguiente atrapa. Nunca confiar en una sola defensa cuando hay dinero en juego.*

## 4. Diferencia con un servidor "rebroadcast" naive

| Servidor naive | CryptoDuels processor |
|---|---|
| Procesa el mismo log dos veces si llega dos veces | Dedup explícito por `txHash:logIndex` |
| Una decode malformada tira el batch entero | Skip del log corrupto, continúa con el resto |
| Toda notificación es fire-and-forget | Mensajes que afectan fondos van por `DeliveryManager` con retry hasta ACK |
| Confía en su estado in-memory para decidir | El contrato es la verdad; in-memory es proyección refrescable |
| Si el bus de eventos cae, nadie se entera | `bus` es opcional; el log estructurado y la entrega siguen |
| Crashea si falta una dependencia transitoria | `publicClient`, `deliveryManager`, `chessGameManager`, `pongGameManager` son inyectables y degradan elegantemente |

> *Si algún feature roza la columna izquierda, se descarta sin discusión.*

## 5. Validación senior

**Validan (Apple / Microsoft / Google):**
- Cada propiedad de §1 con **test que falle** si se viola, en escenario adversarial
- Mutation testing genuino sobre `processor.ts`, no coverage por coverage
- Logging estructurado por handler con campos obligatorios (`action`, `duelId`, `txHash`)
- Fallback paths sin `deliveryManager` testeados explícitamente (no asumir presencia)
- Decode errors testeados explícitamente (logs malformados que no rompen el batch)
- Idempotency testeado con el mismo log llegando dos veces

**Rechazan sin pestañear:**
- "Funciona el 99% del tiempo" — con dinero real, o es determinista o no shippea
- Optimizaciones que sacrifiquen idempotencia por throughput
- Tests que solo cubran el happy path. **El happy path no es donde se rompe nada**
- Ignorar mutaciones que sobreviven sin justificarlo: o se mata, o se documenta el por qué de aceptarlo
- Mockear `DuelStateManager`, `MatchmakingQueue` o `DeliveryManager` cuando se pueden usar reales — los mocks divergen del comportamiento bajo carga

## 6. Las 10 preguntas adversariales

Los tests deben dar respuesta concreta a estas:

1. ¿Qué pasa si el mismo log llega 3 veces en un solo batch?
2. ¿Qué pasa si `decodeEventLog` revienta por desincronización de ABI?
3. ¿Qué pasa si llega `DuelResolved` para un `duelId` que el worker no tiene en `duelState` (restart entre `[3]` y `[4]` del flujo de matchmaking)?
4. ¿Qué pasa si `bus` es `undefined`?
5. ¿Qué pasa si `deliveryManager` no está inyectado?
6. ¿Qué pasa si `publicClient.readContract` falla durante el tracking de VRF en `DuelCreated`?
7. ¿Qué pasa si `chessGameManager.createGame` revienta dentro de `handleDuelCreated` para un skill duel?
8. ¿Qué pasa si llega un evento con `gameType` que no está en el enum (ej. `99`)?
9. ¿Qué pasa si el set `processedEvents` cruza los 10.000 elementos a mitad de un batch?
10. ¿Qué pasa si dos handlers se ejecutan concurrentemente sobre el mismo `duelId` (ej. `DuelResolved` y `DuelCancelled` en el mismo bloque)?

> *Si la suite TDD no tiene un test rojo por cada una **antes** de implementar, no es TDD del processor ideal.*

## 7. Mutation testing — el techo del 70,37 % es decisión, no deuda

Aplicado tratamiento Stryker en cinco rondas (PR #223 + PR #224). Resultado final:

- `processor.ts`: **40,00 % → 70,37 %** en 41 tests focalizados
- Global de la suite Stryker: **80,72 %** (cruzado el target del 80 %)

### Survivors aceptados conscientemente

| Categoría | Por qué se acepta |
|---|---|
| `L88 cleanup boundary` (`> MAX_PROCESSED_EVENTS`) | Reproducir requiere generar 10.000+ eventos sintéticos. Coste/beneficio negativo: el cleanup solo entra en escena bajo carga sostenida — Playwright E2E es la herramienta correcta, no Stryker unit-level |
| Defensive guards sin observable behavior | Mutaciones en guards `if (this.publicClient && this.vaultAddress)` cuyo único efecto observable sería un warn que ya no se emite — no hay ganancia funcional en matarlos |
| Log payload shapes (StringLiteral, ObjectLiteral) | Excluidos por `mutator.excludedMutations` en `stryker.config.json`. Los logs son observabilidad, no contrato — validar cada string de logger es over-engineering |
| Mutaciones funcionalmente equivalentes | Permutaciones donde la lógica de negocio no cambia (ej. swap de orden de notificación entre P1 y P2 cuando ambos reciben el mismo payload) |

### Por qué se paró en 70,37 %

Después del round 4, el round 5 añadió 7 tests más sin moverlo del 70,37 %. Los paths nuevos atacaban survivors que ya estaban cubiertos por otros tests de la suite. **Apple, Google o Microsoft no validarían más tiempo invertido contra retornos marginales** cuando el global ya está en 80,72 % y el módulo más complejo (643 LoC) está cubierto en sus rutas críticas.

> *El 70,37 % es honesto. No es deuda; es declaración de techo. Subirlo solo se justifica si la spec del módulo cambia (ej. introducir códigos de fallo tipados que distinguen razones).*

## 8. Operacionalización

| Capa | Forma | Responsabilidad |
|---|---|---|
| **Idempotency** | `Set<string>` de eventKeys + cleanup a 10k | Sin double process |
| **Decode tolerance** | `try/catch` sobre `decodeEventLog` con warn | Sin batch crash por log corrupto |
| **Critical delivery** | `DeliveryManager.trackCritical` con `correlationId` per-player | ACK + retry para mensajes con implicación de fondos |
| **State sync** | `duelState.{addDuel,resolveDuel,cancelDuel}` + `matchmaking.clearDuel` | Worker state sigue al contrato |
| **Audit trail** | `wideLogger.balanceChanged` + `bus.emit` | Observabilidad cross-system y reactividad de subscribers |
| **VRF tracking** | Lectura on-chain de `duels[duelId]` post-event | Detección de timeouts del oráculo |
| **Tests adversariales** | `processor-mutation-coverage.test.ts` (41 tests focalizados) | Una pregunta de §6 → al menos un test |

**Regla de oro**: cualquier change futuro del processor se rechaza si rompe alguno de los ocho invariantes de §1. Sin excepciones.

## 9. Referencias

- Memoria Engram: `pattern/processor-tdd-treatment` (#924) — datos brutos de las 5 rondas Stryker
- Tests focalizados: `apps/worker/src/events/processor-mutation-coverage.test.ts`
- Tests behavior: `apps/worker/src/events/processor.test.ts`
- Property-based tests (P3.2): `apps/worker/src/events/processor.property.test.ts` (7 INV-X / 8 it() blocks, fast-check 4.7)
- Stryker config: `apps/worker/stryker.config.json`
- Productor de eventos: `apps/worker/src/events/listener.ts`
- Consumidor crítico de notificaciones: `apps/worker/src/ws/delivery-manager.ts`
- Bus de dominio: `apps/worker/src/infra/event-bus.ts`
- Audit log: `apps/worker/src/infra/wide-logger.ts`
- Tipos de args: `apps/worker/src/events/types.ts`
- ABI del Vault: `apps/worker/src/operator/abi.ts`
- Constitución hermana: `docs/constitutions/MATCHMAKING-CONSTITUTION.md`
- Spec global del producto: `docs/SPEC.md`

## 10. Traceability matrix

Garantía dual: cada **propiedad** de §1 tiene un test concreto (o gap declarado), y cada **pregunta adversarial** de §6 también. Los IDs `MK-P-N` corresponden a tests focalizados en `apps/worker/src/events/processor-mutation-coverage.test.ts` (41 tests totales).

### 10.A — Propiedades del §1 → Test

| # | Propiedad | Tests example-based (MK-P-N) | Tests property-based (P3.2) |
|---|---|---|---|
| 1 | Idempotencia por `txHash:logIndex` | `MK-P-3` (mismo log dos veces es no-op: `trackCritical` no se duplica) + `MK-P-26` (cleanup boundary procesa 50 eventos distintos sin colisión) | `INV-DedupIdempotence` (numRuns=25, repetitions ∈ [2,5]) + `INV-DedupKeyComposition` (mismo tx, distintos logIndex → N emisiones) |
| 2 | Cohesión + recovery por idempotencia | Garantía estructural por propiedad #1: el patrón `processedEvents.add(eventKey)` antes del handler + `processedEvents.delete(eventKey)` en catch (`processLogs` L66-77) garantiza convergencia. **No test unit-level** de "crash a mitad → idempotent retry" — sería test de chaos a nivel sistema | `INV-RetryOnError` formaliza el patrón: throw evicts key → second processLogs re-invokes (numRuns=25) |
| 3 | Recuperabilidad ante fallo del handler | `MK-P-2` (`gameType` inválido tira → catch en `processLogs` borra `eventKey` → batch continúa) | `INV-IsolatedFailures` (failingIdx aleatorio en batch → peers procesan, numRuns=25) + `INV-RetryOnError` |
| 4 | Autoridad on-chain | Garantía estructural: el processor solo lee del log + `publicClient.readContract` post-evento. No hay path donde el processor "decida" estado sin evento on-chain. **Verificable por inspección, no por test unit-level** | — (estructural) |
| 5 | Honestidad observable | `MK-P-27` (`Deposited.wideLogger.balanceChanged` recibe `txHash` real) + `MK-P-28` (`Withdrawn` análogo). `logger.info` en cada handler con `action`, `duelId`, `txHash` (assertion implícita por convención de log shape) | — (observabilidad cubierta por example-based) |
| 6 | Entrega crítica con ACK | `MK-P-19..24` (cada handler emite al bus con `txHash` real) + `MK-P-30/31/32` (fallback sin `deliveryManager` → `sessions.notifyPlayers`) + `MK-P-9` (todos los handlers toleran `bus` undefined sin crash) | — (specific a handler shape, no a invariante de dominio del routing) |
| 7 | Decodificación tolerante | `MK-P-33` (log con topics corruptos → decode falla → no crash, no state change) | `INV-DecodeFailureNoRetry` formaliza: undecodable log + N repeticiones → exactly 1 warn (key retenida, numRuns=20) |
| 8 | Degradación elegante | `MK-P-4` (sin `publicClient` → VRF skip), `MK-P-9` (sin `bus`), `MK-P-14` (sin `chessGameManager` → warn no crash), `MK-P-30/31/32` (sin `deliveryManager`), `MK-P-39` (solo uno de `publicClient`/`vaultAddress`) | — (cubierto por example-based; orthogonal a routing invariants) |

### 10.B — Preguntas adversariales del §6 → Test

| Q | Pregunta | Test/archivo concreto |
|---|---|---|
| 1 | Mismo log llega 3 veces en un solo batch | `MK-P-3` (mismo log 2 veces no-op) + property `INV-DedupIdempotence` (P3.2: repetitions ∈ [2,5] cubre 3+ exhaustivamente con shrinking) |
| 2 | `decodeEventLog` revienta por desincronización ABI | `MK-P-33` (log con topics corruptos) + property `INV-DecodeFailureNoRetry` (P3.2: garbage topics + N retries → exactly 1 warn) |
| 3 | `DuelResolved` para `duelId` desconocido | `MK-P-35` (no crash, no `bus.emit DuelResolved`). Análogos: `MK-P-36` (`DuelCancelled` desconocido), `MK-P-37` (`SkillDuelResolved` desconocido), `MK-P-38` (`SkillDuelDraw` desconocido) |
| 4 | `bus` es `undefined` | `MK-P-9` (todos los handlers toleran), `MK-P-29` (no se dispara `events:process_log_failed`) |
| 5 | `deliveryManager` no inyectado | `MK-P-30` (`DuelResolved` fallback), `MK-P-31` (`DuelCancelled` fallback), `MK-P-32` (chess game start fallback), `MK-P-17` (`SkillDuelResolved` fallback), `MK-P-18` (`SkillDuelDraw` fallback) |
| 6 | `publicClient.readContract` falla en VRF tracking | **GAP honesto** — el path es `try/catch` con `logger.warn('event:vrf_track_failed')` (L194-200 de `processor.ts`). **No hay test unit que mockee `readContract` para que tire**. Razón: el handler completa el duelo aún sin VRF tracking — el VRF timeout monitor reconcilia escaneando `duelState` directamente. Roadmap: añadir test si VRF tracking se vuelve crítico para latencia de timeout |
| 7 | `chessGameManager.createGame` revienta dentro de `handleDuelCreated` | `MK-P-15` (FATAL log + duel sigue registrado + no `chess:game_start` notifications) |
| 8 | Evento con `gameType` que no está en el enum | `MK-P-2` (`gameType=99` → `toGameType` tira → catch en batch → siguiente evento procesa OK) |
| 9 | `processedEvents` cruza 10.000 a mitad de un batch | **Resuelto en P3.2** — property `INV-CleanupBound` cubre el caso con un test determinista de `MAX+100` logs verificando que (a) cleanup ejecutó (oldest evicted), (b) newest retained (re-process del último → dedup skip), (c) re-process del primero → re-warn (key gone). Sigue habiendo gap E2E para carga sostenida real, pero unit-level está cerrado |
| 10 | Dos handlers concurrentes sobre el mismo `duelId` | **Rechazo by design** — `processLogs` itera secuencialmente sobre el batch (`for (const log of logs)` L65). No hay concurrencia interna entre handlers de un mismo batch. Concurrencia entre instancias del worker es out-of-design (worker single-instance por design — la concurrencia es responsabilidad del queue layer, ver `MATCHMAKING-CONSTITUTION.md` §10) |

> *Si añades una propiedad nueva (#9+) o pregunta nueva (Q11+), DEBE aparecer aquí con test concreto antes de cerrar el PR — o como gap declarado / rechazo consciente justificado.*

## 11. Glosario

Términos usados en este doc, en orden de aparición conceptual:

| Término | Significado |
|---|---|
| **Log on-chain** | Registro emitido por el contrato cuando se ejecuta un evento (`DuelCreated`, etc.). Contiene `topics` (event signature + indexed args) y `data` (non-indexed args codificados en ABI) |
| **Batch** | Conjunto de logs entregado por el listener al processor en una sola llamada. Procesado log a log con dedup independiente |
| **`txHash`** | Hash de la transacción que produjo el log. Identificador canónico de la transacción on-chain |
| **`logIndex`** | Posición del log dentro de la transacción. Una sola tx puede emitir varios logs (ej. transfer + custom event) |
| **`eventKey`** | Composición `${txHash}:${logIndex}`. Clave única de dedup global del processor |
| **`processedEvents`** | Set in-memory de `eventKey` ya procesados. Cleanup a la mitad cuando supera 10.000 entradas (FIFO best-effort) |
| **`decodeEventLog`** | Función de viem que toma `(abi, data, topics)` y devuelve `{ eventName, args }` decodificados. Puede tirar si la ABI no coincide con el log |
| **ABI** | Application Binary Interface — descripción del contrato (eventos, funciones, tipos). El processor depende de que la ABI compilada coincida con la del contrato deployado |
| **Handler** | Función específica por evento (`handleDuelCreated`, `handleDuelResolved`, etc.). Encapsula los efectos coordinados de un tipo de evento |
| **`gameType`** | Campo del evento decodificado que identifica el juego (`GameType` en `packages/shared/src/types/duel.ts`: COIN_FLIP 0, DICE 1, HIGHER_LOWER 2, CHESS 3, PONG 4). El handler lo usa para distinguir entre instant duels (VRF) y skill duels (motor de habilidad) y rutar al efecto correcto |
| **`match:found`** | Mensaje WS crítico que notifica al jugador que su duelo está confirmado on-chain. Se entrega vía `DeliveryManager` con ACK + retry. NUNCA se emite antes de `DuelCreated` (propiedad #4 + cross-doc con `MATCHMAKING-CONSTITUTION.md` §1.7) |
| **`DuelStateManager`** | Módulo que mantiene el estado in-memory de duelos activos (`addDuel`, `resolveDuel`, `cancelDuel`). Proyección refrescable del estado on-chain |
| **`MatchmakingQueue`** | La cola de emparejamiento (ver `docs/constitutions/MATCHMAKING-CONSTITUTION.md`). El processor llama `clearDuel` cuando un duelo termina para liberar a los jugadores |
| **`DeliveryManager`** | Módulo de entrega crítica al cliente WS. `trackCritical(playerId, msg)` reintenta hasta `maxRetries` o ACK del cliente |
| **`correlationId`** | Identificador único por mensaje crítico. Permite que el cliente confirme el ACK exacto y el DeliveryManager pare el retry |
| **`bus`** | Event bus interno del worker. Subscribers reaccionan a eventos de dominio (`duel:created`, `duel:resolved`). Inyectable y opcional — si falta, el processor sigue funcionando |
| **`publicClient`** | Cliente viem read-only contra Ronin. Usado por el processor para leer `duels[duelId]` post-evento (tracking VRF). Inyectable y opcional |
| **`chessGameManager`** | Módulo que crea partidas de ajedrez en `handleDuelCreated` cuando el `gameType` es skill duel (Chess). Inyectable y opcional |
| **`pongGameManager`** | Módulo equivalente para duelos de Pong (gameType 4): recibe el start del duelo y el loop de inputs. Inyectable y opcional |
| **`sessions`** | Mapa de sesiones WS activas por `playerId`. Fallback de notificación cuando no hay `DeliveryManager` |
| **`wideLogger`** | Logger estructurado para audit trail. `balanceChanged({ action, playerId, amount, txHash })` es el evento canónico cuando se mueven fondos |
| **VRF** | Verifiable Random Function — servicio Ronin que provee aleatoriedad on-chain auditable para juegos instantáneos. El processor solo lee el resultado, no lo origina |
| **Reaper** | Proceso periódico (`duel-reaper.ts`) que detecta duelos huérfanos (timeout VRF, estados zombie) y los reconcilia con `emergencyCancel` on-chain |
| **Stryker** | Framework de mutation testing usado para validar que los tests detectan faults reales en `processor.ts`. El techo declarado de 70,37 % (§7) sale de cinco rondas de Stryker |

## 12. Decision log — por qué estos algoritmos y no otros

Las decisiones arquitecturales del processor no son obvias. Documentadas aquí para que un reviewer futuro entienda los trade-offs antes de proponer cambios.

| Decisión | Alternativas descartadas | Por qué |
|---|---|---|
| **`Set<string>` para dedup** | `Map<string, timestamp>` para LRU real, `WeakSet`, Bloom filter probabilístico | `Set` mantiene orden de inserción → cleanup FIFO best-effort sin overhead de timestamp por entrada. LRU real tendría que ordenar por timestamp en cleanup → O(n log n), no compensa para un caso donde el set rara vez supera 10k bajo carga normal. Bloom filter introduce false positives (un evento legítimo se descartaría como duplicado) — inaceptable cuando se mueven fondos. |
| **Cleanup a la mitad cuando supera MAX** | Eliminar el más viejo en cada add post-threshold (LRU 1-by-1), TTL time-based con barrido periódico | Cleanup amortizado: el coste se paga una vez cada ~5.000 inserts, no en cada uno → complejidad O(1) amortizada por insert. LRU 1-by-1 paga el coste en cada insert post-threshold. TTL time-based requiere barrido completo del set para eliminar expirados → O(n) periódico. Half-cleanup gana en simplicidad + amortización. |
| **Marcar como procesado ANTES del handler** | Marcar después del handler exitoso, marcar en bloque al final del batch | Marcar antes garantiza que un crash a mitad del handler no procese el mismo evento dos veces si se reintenta antes del exit final del proceso. Si el handler tira (catch nivel batch), `processedEvents.delete(eventKey)` lo libera para retry. Si el proceso muere hard, el set in-memory se pierde → siguiente arranque ve todos como nuevos → la idempotency on-chain (`resolveDuel` sobre duelo ya resuelto = no-op por design) cubre el caso. Trade-off aceptado: convergencia en lugar de exactly-once estricto. |
| **`DeliveryManager` para mensajes con implicación de fondos** | Kafka/Redis Streams para todo, `sessions.notifyPlayer` fire-and-forget para todo, message queue dedicada | Kafka añade complejidad operacional desproporcionada para un servidor de 1 instancia. Fire-and-forget pierde mensajes con micro-disconnects (móvil) — inaceptable en `match:found`/`duel:resolved`/`duel:cancelled`/`chess:game_over`. Distinguir critical (ACK + retry vía `DeliveryManager`) vs progress (`duel:resolving` fire-and-forget) usa el mecanismo costoso solo donde compromete fondos del jugador. |
| **`correlationId` único por mensaje** (no compartido entre P1 y P2) | Mismo `correlationId` para ambos jugadores en el mismo evento, `correlationId` derivado del `txHash:logIndex` | `correlationId` per-message permite que P1 y P2 ACKeen independientemente. Si P1 ACK pero P2 no, el retry va solo a P2. Compartir el ID introduciría ambigüedad ("¿qué jugador acaba de confirmar?") y obligaría al `DeliveryManager` a llevar bookkeeping per-player adicional. `crypto.randomUUID()` es trivial, no hay coste real. |
| **Decode silencioso con `logger.warn`** | Throw que rompe el batch, throw catch-todo que continúa silenciosamente, error code typed que se propaga | Un solo log corrupto del contrato (ABI desincronizada por upgrade, evento experimental) no debe bloquear los siguientes 6 logs del batch. Silenciar sin log dejaría el corruptus invisible — imposible auditar. `logger.warn('events:decode_failed')` con `txHash` + `logIndex` permite triage post-hoc sin parar el flujo. |
| **Dependencias opcionales en constructor** (`bus`, `publicClient`, `vaultAddress`, `deliveryManager`, `chessGameManager`, `pongGameManager`) | Inyección requerida con fallbacks `null` lanzando, factory builder pattern, contenedor DI | Permite arrancar el worker aún cuando una dependencia transitoria está caída (Redis cae brevemente, IPC del chess engine no inicializa). Cada handler verifica con guard `if (this.deliveryManager)` o optional chain `bus?.emit`. Es la propiedad #8 (degradación elegante) hecha visible en código. Trade-off: cada handler tiene paths duplicados (con/sin DM) → tests duplicados (los `MK-P-30..32`). Aceptado por compatibilidad operacional. |
| **VRF tracking via `publicClient.readContract` post-evento** | Añadir `vrfRequestHash` al evento `DuelCreated`, llevarlo en el `tx receipt`, calcular determinísticamente client-side | Modificar el contrato es breaking change costoso (requiere upgrade UUPS, redeploy, verify, sync de ABI). El read post-evento es opcional (skipped si no hay `publicClient` — propiedad #8) y non-fatal si falla (`try/catch` con `logger.warn` — gap honesto Q6). El VRF timeout monitor reconcilia escaneando `duelState` aunque el tracking falle. Trade-off: latencia extra de un round-trip RPC por `DuelCreated`. Aceptado. |

## Pong coverage decision (2026-10-05)

Pong game handlers (pong-handlers.ts, processor-pong.test.ts) están cubiertos por PROCESSOR-CONSTITUTION (§10 traceability: Q-MK-P handlers para skill games) + game-plugin tests en packages/shared/. No se creó un PROCESSOR-PONG-CONSTITUTION separado porque Pong comparte la misma estructura processor que Chess.

**Cuándo revisitar**: si alguna alternativa descartada se vuelve viable (ej. account abstraction maduro en Ronin permite que el cliente firme y el evento incluya `vrfRequestHash` en topics; carga real fuerza superar 10k constante en `processedEvents` y el cleanup amortizado deja de ser eficiente), revisar la fila correspondiente y actualizar el "Por qué".

## 13. Property tests ejecutables (P3.2 — added 2026-05-05)

Los example-based tests de `processor.test.ts` y los focalizados de `processor-mutation-coverage.test.ts` cubren el comportamiento canónico por handler. P3.2 añade una capa **property-based** en `processor.property.test.ts` (fast-check 4.7) que formaliza 7 invariantes de routing/dedup como contratos ejecutables sobre input space arbitrario. La capa es ortogonal al mutation testing del §7: el property layer captura invariantes de dominio sobre todos los inputs posibles; el mutation layer captura mutaciones del SUT sobre los inputs que los example tests usan.

### 13.A — INV-X distribuidos sobre 8 it() blocks

| INV-X | it() block | Numruns | Path del SUT cubierto |
|---|---|---|---|
| INV-DedupIdempotence | `repeated processLogs with same log produces exactly one emission` | 25 | Dedup hit branch (early-return) en `processLog` L84 |
| INV-DedupKeyComposition | `same txHash with N distinct logIndices produces N emissions` | 25 | Distinct-keys path: confirma `${tx}:${idx}` composition vs `txHash`-only regression |
| INV-OrderingPreserved | `handler invocation order matches log input array order` | 25 | `for...of` + `await` per log; regresión a `Promise.all(logs.map)` surface aquí |
| INV-IsolatedFailures | `one log throwing leaves preceding and following logs attempted` | 25 | Per-log `try/catch` en `processLogs` L66-77; regresión a break-on-error surface aquí |
| INV-RetryOnError | `after throw, second processLogs call re-invokes handler` | 25 | Outer-catch delete branch (`processedEvents.delete(eventKey)` en `processLogs` catch) |
| INV-DecodeFailureNoRetry | `repeated processLogs with same undecodable log warns exactly once` | 20 | Internal decode-fail try/catch en `processLog` L99-111 (key retained) |
| INV-CleanupBound (below) | `below MAX: every distinct log handled exactly once` | 20 | Cleanup NOT triggered branch (size ≤ MAX) |
| INV-CleanupBound (above) | `above MAX: cleanup evicts oldest, retains newest — re-process behavior` | 1 (deterministic) | Cleanup triggered branch (`size > MAX_PROCESSED_EVENTS` en `processLog` L88-94) |

### 13.B — Anti-patterns evitados (lecciones de P3.1)

| Anti-pattern | Cómo se evita en este suite |
|---|---|
| **`property-test-no-op-coverage`** (mock invocado nunca → vacuous pass) | Cada it() incluye sanity assertion de tipo `expect(handler).toHaveBeenCalled()` o `expect(calls.length).toBeGreaterThanOrEqual(1)` ANTES del invariant assertion estricto |
| **`branch-coverage-property-test`** (invariante asserteada solo en un path) | INV-CleanupBound tiene 2 it() blocks (below + above MAX). El cleanup branch en sí mismo no se cubre con property-based variation porque requiere input fijo de `MAX+100` logs (varianza no aporta info — un it() determinista con `numRuns=1` implícito) |
| **`arbitrary-bootstrap-collision`** (arbitrary boundary colisiona con bootstrap state) | `txHashFromSeed(n)` con `min: 1` (no 0) evita colisión con cualquier sentinel `0x000...000`. `logIndex` rangos [0, 50] sin solapamiento con `MAX/256` modulo en INV-CleanupBound |

### 13.C — Por qué se añadió esta capa

Los example-based tests prueban "el handler se invocó con tx=0xabc" — un punto del input space. Los property tests prueban "para cualquier (tx, idx) válido, el handler se invoca exactamente una vez" — el invariante sobre el espacio. Una regresión que rompiese el dedup solo para logIndices > 100 sería visible para fast-check en numRuns=25 con shrinking, pero invisible para example tests fijos. La capa property-based no reemplaza la example-based — la complementa con cobertura sobre el espacio de inputs.

> *El techo del 70,37% en mutation testing (§7) sigue siendo honesto. Property tests no suben ese número directamente — atacan un eje ortogonal. La cobertura combinada (mutation + property + example) es la garantía de matchmaking-grade.*
