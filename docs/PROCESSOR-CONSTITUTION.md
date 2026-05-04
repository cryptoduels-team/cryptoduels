# Processor — Constitución del dominio

> **Status**: Active · **Versión**: 2.0 · **Última actualización**: 2026-05-04 · **Owner**: cryptoduels-team
> **Naturaleza**: invariantes permanentes del módulo que traduce eventos on-chain a estado del worker y notificaciones al jugador.
> **NO es** spec de un cambio concreto (ver `docs/SPEC.md` y artefactos SDD para eso).
> **SÍ es** la base que cualquier change futuro debe respetar y por la cual se le valida.
>
> **Dónde empezar a leer si llegas nuevo**: §0 (qué es) → §10 (vocabulario) → §1 (las 8 reglas) → §6 (preguntas adversariales) → §7 (techo honesto del 70,37 %).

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
| 8 | **Degradación elegante de dependencias opcionales** | `bus`, `publicClient`, `deliveryManager`, `chessGameManager` son inyectables. Si falta alguno, el processor sigue funcionando con el camino básico | Worker que no arranca por dependencia transitoria caída |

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
| Crashea si falta una dependencia transitoria | `publicClient`, `deliveryManager`, `chessGameManager` son inyectables y degradan elegantemente |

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
- Stryker config: `apps/worker/stryker.config.json`
- Productor de eventos: `apps/worker/src/events/listener.ts`
- Consumidor crítico de notificaciones: `apps/worker/src/ws/delivery-manager.ts`
- Bus de dominio: `apps/worker/src/infra/event-bus.ts`
- Audit log: `apps/worker/src/infra/wide-logger.ts`
- Tipos de args: `apps/worker/src/events/types.ts`
- ABI del Vault: `apps/worker/src/operator/abi.ts`
- Constitución hermana: `docs/MATCHMAKING-CONSTITUTION.md`
- Spec global del producto: `docs/SPEC.md`

## 10. Glosario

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
| **`gameType`** | Campo del evento decodificado que identifica el juego (`coin-flip`, `dice`, `RPS`, `chess`, etc.). El handler lo usa para distinguir entre instant duels (VRF) y skill duels (motor de habilidad) y rutar al efecto correcto |
| **`match:found`** | Mensaje WS crítico que notifica al jugador que su duelo está confirmado on-chain. Se entrega vía `DeliveryManager` con ACK + retry. NUNCA se emite antes de `DuelCreated` (propiedad #4 + cross-doc con `MATCHMAKING-CONSTITUTION.md` §1.7) |
| **`DuelStateManager`** | Módulo que mantiene el estado in-memory de duelos activos (`addDuel`, `resolveDuel`, `cancelDuel`). Proyección refrescable del estado on-chain |
| **`MatchmakingQueue`** | La cola de emparejamiento (ver `docs/MATCHMAKING-CONSTITUTION.md`). El processor llama `clearDuel` cuando un duelo termina para liberar a los jugadores |
| **`DeliveryManager`** | Módulo de entrega crítica al cliente WS. `trackCritical(playerId, msg)` reintenta hasta `maxRetries` o ACK del cliente |
| **`correlationId`** | Identificador único por mensaje crítico. Permite que el cliente confirme el ACK exacto y el DeliveryManager pare el retry |
| **`bus`** | Event bus interno del worker. Subscribers reaccionan a eventos de dominio (`duel:created`, `duel:resolved`). Inyectable y opcional — si falta, el processor sigue funcionando |
| **`publicClient`** | Cliente viem read-only contra Ronin. Usado por el processor para leer `duels[duelId]` post-evento (tracking VRF). Inyectable y opcional |
| **`chessGameManager`** | Módulo que crea partidas de ajedrez en `handleDuelCreated` cuando el `gameType` es skill duel. Inyectable y opcional |
| **`sessions`** | Mapa de sesiones WS activas por `playerId`. Fallback de notificación cuando no hay `DeliveryManager` |
| **`wideLogger`** | Logger estructurado para audit trail. `balanceChanged({ action, playerId, amount, txHash })` es el evento canónico cuando se mueven fondos |
| **VRF** | Verifiable Random Function — servicio Ronin que provee aleatoriedad on-chain auditable para juegos instantáneos. El processor solo lee el resultado, no lo origina |
| **Reaper** | Proceso periódico (`duel-reaper.ts`) que detecta duelos huérfanos (timeout VRF, estados zombie) y los reconcilia con `emergencyCancel` on-chain |
| **Stryker** | Framework de mutation testing usado para validar que los tests detectan faults reales en `processor.ts`. El techo declarado de 70,37 % (§7) sale de cinco rondas de Stryker |
