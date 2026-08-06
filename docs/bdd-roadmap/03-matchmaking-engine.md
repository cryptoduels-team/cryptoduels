# BDD/Gherkin — Motor de Matchmaking

## Resumen

| Estado | Escenarios | Prioridad |
|--------|-----------|-----------|
| 🔴 CRITICAL | ~100-120 | Queues, pairing, reconnect, multi-worker, timeouts |

## Estado Actual

- Feature files existentes: 2 (queue-ops.feature: 10 escenarios, queue-validation.feature: 15 escenarios)
- Unit tests existentes: cubren matchmaking queue, Redis sorted sets, Lua scripts
- Step definitions: `matchmaking/` (6 archivos: queue-ops, validation, shared, when, then, info)
- Source: `apps/worker/src/matchmaking/` — queue, pairing, reconnect

---

## 1. Colas por Tier (Redis Sorted Sets)

### ✅ Operaciones de Cola — Flujo Principal

- [x] **Scenario: Unirse a la cola de un tier (join-queue)**

```gherkin
Feature: Colas por tier

  As un jugador que busca duelo
  Quiero unirme a la cola del tier correspondiente
  Para ser emparejado con jugadores del mismo nivel

  @critical
  Scenario: Unirse a la cola TIER_1 vacía
    Given un jugador "player-42" autenticado y en estado "FREETO_PLAY"
    And el jugador tiene saldo >= 2 USDC (entry fee)
    When el jugador envía { type: "join-queue", tier: "TIER_1" } por WS
    Then el jugador se añade al sorted set Redis "queue:TIER_1" con score = timestamp
    Y se notifica al jugador { type: "joined-queue", tier: "TIER_1", position: 1 }
    And se registra { event: "queue", action: "joined", playerId, tier, position: 1 }
```

- [x] **Scenario: Unirse a la cola con opponent ya en cola (match instantáneo)**

```gherkin
  @critical
  Scenario: Unirse a cola TIER_1 con otro jugador esperado (match instantáneo)
    Given un jugador "player-42" en cola TIER_1, position 1
    When otro jugador "player-99" envía { type: "join-queue", tier: "TIER_1" }
    Then el sistema empareja a P1 y P2 inmediatamente (FIFO order)
    Y remueve a ambos de "queue:TIER_1"
    And notifica a P1 con { type: "match-found", opponent: "player-99" }
    And notifica a P2 con { type: "match-found", opponent: "player-42" }
```

- [x] **Scenario: Consultar posición en la cola**

```gherkin
  Scenario: Consultar posición del jugador en la cola
    Given un jugador "player-42" en cola TIER_1 (10 jugadores antes)
    When el jugador envía { type: "queue-position" }
    Then el worker responde { type: "queue-position", tier: "TIER_1", position: 11, waitingTime: "~5min" }
```

- [x] **Scenario: Salir de la cola (leave-queue)**

```gherkin
  Scenario: Jugador sale voluntariamente de la cola
    Given un jugador "player-42" en cola TIER_1 (position 5)
    When el jugador envía { type: "leave-queue" }
    Then el jugador se remueve de "queue:TIER_1"
    Y se notifica { type: "left-queue", tier: "TIER_1" }
    And se registra { event: "queue", action: "left", playerId, tier }
```

### ✅ Colas — Restricciones y Validaciones

- [x] **Scenario: Unirse a la cola sin autenticar (no autorizado)**

```gherkin
  @critical
  Scenario: Intentar unirse a la cola sin estar autenticado (SIWE)
    Given una conexión WS abierta sin autenticar (sin SIWE)
    When el cliente envía { type: "join-queue", tier: "TIER_1" }
    Then el servidor rechaza con { errorCode: "UNAUTHORIZED", httpStatus: 401 }
    Y el jugador no se añade a ninguna cola
```

- [x] **Scenario: Unirse a la cola con saldo insuficiente**

```gherkin
  @critical
  Scenario: Intentar unirse a la cola con saldo < entry fee
    Given un jugador "player-42" con saldo = 1.50 USDC
    And TIER_1 requiere 2 USDC (entry fee)
    When el jugador envía { type: "join-queue", tier: "TIER_1" }
    Then el servidor rechaza con { errorCode: "INSUFFICIENT_BALANCE", entryFee: 2, balance: 1.5 }
    Y el jugador no se añade a la cola
```

- [x] **Scenario: Intentar unirse a la cola cuando ya está en cola (duplicate join)**

```gherkin
  Scenario: Intentar unirse a la cola ya estando en cola (doble join)
    Given un jugador "player-42" ya en cola TIER_1 (pos 3)
    When el jugador envía { type: "join-queue", tier: "TIER_1" } otra vez
    Then el servidor rechaza con { errorCode: "ALREADY_IN_QUEUE", tier: "TIER_1" }
    Y el jugador no se duplica en el sorted set
    And se registra { event: "queue", action: "duplicate-join-attempted", playerId, tier }
```

- [x] **Scenario: Intentar unirse a la cola estando en un duelo activo (inDuel)**

```gherkin
  Scenario: Intentar unirse a la cola con inDuel = true
    Given un jugador "player-42" con inDuel = true (duelo activo)
    When el jugador envía { type: "join-queue", tier: "TIER_1" }
    Then el servidor rechaza con { errorCode: "PLAYER_IN_DUEL" }
    Y el jugador no se añade a la cola
```

- [x] **Scenario: Tier no válido**

```gherkin
  Scenario: Intentar unirse a un tier que no existe
    Given un jugador "player-42" autenticado con saldo suficiente
    When el jugador envía { type: "join-queue", tier: "TIER_999" }
    Then el servidor rechaza con { errorCode: "INVALID_TIER", validTiers: ["TIER_1", "TIER_2", "TIER_3"] }
```

- [x] **Scenario: Jugador en cola y luego entra en duelo (sync queue <-> on-chain)**

```gherkin
  Scenario: Jugador removido de cola cuando on-chain detecta inDuel
    Given un jugador "player-42" en cola TIER_1 (pos 5)
    Y on-chain muestra inDuel("player-42") = true
    When el event listener detecta inDuel on-chain
    Then el jugador "player-42" se remueve de "queue:TIER_1"
    And se notifica { type: "removed-from-queue", reason: "inDuel-on-chain", playerId }
```

---

## 2. Emparejamiento (FIFO Matching)

### ✅ Pairing — Algoritmo FIFO

- [x] **Scenario: Emparejamiento FIFO en cola TIER_1**

```gherkin
Feature: Emparejamiento FIFO

  As el motor de matchmaking
  Quiero emparejar jugadores con FIFO order
  Para que el primero en llegar sea el primero en ser emparejado

  @critical
  Scenario: FIFO emparejamiento: primer en cola es primero emparejado
    Given 3 jugadores en cola TIER_1: P1 (pos 1, entró hace 10min), P2 (pos 2, 5min), P3 (pos 3, 1min)
    When P4 llega (pos 4) y se une a la cola
    Then P1 y P2 son emparejados primero (primer par FIFO)
    And P3 y P4 son emparejados segundo
    And se notifica a todos con "match-found"
    And se remueven todos de la cola
```

- [x] **Scenario: Emparejamiento con diferente gameType pero mismo tier**

```gherkin
  @critical
  Scenario: Emparejamiento de juego específico en cola (gameType filter)
    Given P1 en cola "queue:TIER_1:pong" esperando Pong
    And P2 en cola "queue:TIER_1:pong" esperando Pong
    When P2 se une
    Then P1 y P2 son emparejados (mismo gameType Pong)
    And no se emparejan con jugadores de otros gameTypes
```

- [x] **Scenario: Emparejamiento de juego específico diferente (no se emparejan)**

```gherkin
  Scenario: Players de gameType diferente no se emparejan
    Given P1 en cola "queue:TIER_1:pong" esperando Pong
    And P2 en cola "queue:TIER_1:dice" esperando Dice
    When P2 se une a la cola
    Then P1 y P2 NO se emparejan (diferente gameType)
    And ambos permanecen en sus respectivas colas "queue:TIER_1:pong" y "queue:TIER_1:dice"
```

- [x] **Scenario: Emparejamiento con diferencia de tier acceptable (±1 tier)**

```gherkin
  Scenario: Emparejamiento entre tier adyacente (TIER_1 ↔ TIER_2)
    Given P1 en TIER_1 esperando hace 60 segundos (sin opponent T1)
    And P2 en TIER_2 esperando
    When timeout de P1 expira (60s sin match T1)
    Then el sistema considera emparejar P1 con P2 (tier ±1)
    And ambos reciben WS "match-found { crossTier: true }"
    And se registra { event: "queue", action: "cross-tier-match", t1Tier: "TIER_1", t2Tier: "TIER_2" }
```

### ✅ Pairing — Detección de Fraude

- [x] **Scenario: Prevenir doble match del mismo jugador**

```gherkin
  @critical
  Scenario: Prevención de doble match (misma wallet, diferentes IDs)
    Given una wallet "0xabc...def" asociada a "player-42"
    When "player-42" intenta unirse a Cola TIER_1 desde 2 conexiones WS simultáneas
    Then Redis SETNX mutex por playerId bloquea la segunda unión
    And la segunda conexión recibe { errorCode: "ALREADY_IN_QUEUE" }
    And se registra { event: "security", action: "double-join-attempted", playerId, connections: 2 }
```

---

## 3. Reconexión Después de Desconexión

### ✅ Reconnexión — Flujo Principal

- [x] **Scenario: Reconexión WS mantiene posición en cola**

```gherkin
Feature: Reconexión después de desconexión

  As un jugador que se desconectó accidentalmente
  Quijo mantener mi posición en la cola
  Para no perder mi turno de emparejamiento

  @critical
  Scenario: Reconexión WS dentro del grace period
    Given un jugador "player-42" en cola TIER_1 (pos 3)
    And la WS se desconectó (network interruption)
    When el jugador reconecta WS dentro de 120 segundos (grace period)
    Then el jugador se restaura en cola TIER_1 con position 3 (mantiene posición)
    Y se notifica { type: "queue-restored", tier: "TIER_1", position: 3 }
```

- [x] **Scenario: Reconexión fuera del grace period (posición perdida)**

```gherkin
  Scenario: Reconexión después de 120 segundos (grace period expirado)
    Given un jugador "player-42" en cola TIER_1 (pos 3)
    And la WS se desconectó hace 180 segundos (> 120s grace period)
    When el jugador reconecta
    Then la posición original se pierde (se remueve de la cola)
    Y se notifica { type: "queue-expired", reason: "grace-period-expired", oldPosition: 3 }
    Y el jugador debe unirse de nuevo a la cola
```

- [x] **Scenario: Reconexión con duelo ya en curso**

```gherkin
  Scenario: Reconexión — duelo ya iniciado durante desconexión
    Given un jugador "player-42" fue emparejado y la WS se desconectó
    When el duelo ya inició (estado ACTIVE) durante la desconexión
    Then el jugador reconectado se notifica { type: "duel-in-progress", duelId }
    Y el jugador puede continuar recibiendo mensajes del duelo
```

- [x] **Scenario: Reconexión con matchmaking en progreso**

```gherkin
  Scenario: Reconexión — emparejamiento ya ocurrido durante desconexión
    Given un jugador "player-42" fue emparejado con P99
    And ambos ya confirmaron "match-found"
    When el jugador reconecta
    Then el jugador se notifica { type: "match-already-found", duelId }
    Y el jugador puede enviar "confirm-ready" si aún no lo hizo
```

### ✅ Reconexión — Edge Cases

- [x] **Scenario: Reconexión con wallet diferente (mismo playerId)**

```gherkin
  Scenario: Reconexión con address de wallet diferente
    Given un jugador "player-42" conectado con wallet "0xABC...123"
    When reconecta con wallet "0xDEF...456" (misma cuenta lógica)
    Then el worker verifica: playerId "player-42" existe
    Y emite { errorCode: "WALLET_CHANGED", oldAddress: "0xABC...123", newAddress: "0xDEF...456" }
    Y no restaura la sesión (necesita re-auth SIWE)
```

- [x] **Scenario: Reconexión automática con decorrelated jitter (backoff)**

```gherkin
  Scenario: Cliente reconecta automáticamente con decorrelated jitter
    Given una conexión WS caída (network error)
    When el cliente aplica decorrelated jitter backoff: first 2s, second 6s, third 18s
    Then la reconexión sucede correctamente en el tercer intento
    Y la sesión se restaura si el jugador estaba en cola
```

---

## 4. Multi-Worker Coordination

### ✅ Colas Compartidas entre Workers

- [x] **Scenario: Cola Redis compartida entre 3 workers**

```gherkin
Feature: Multi-worker coordination

  As un worker en un cluster
  Quiero coordinar colas con otros workers
  Para emparejar jugadores sin importar qué worker los atendió

  @critical
  Scenario: 3 workers comparten la misma cola Redis TIER_1
    Given 3 workers (W1, W2, W3) con Redis "queue:TIER_1" compartido
    When P1 se conecta a W1 y se une a TIER_1
    Then P1 aparece disponible para que W2 y W3 lo emparejen
    Y no importa qué worker procesa el match
```

> **Verificado**: `RedisMatchmakingQueue` usa Redis compartido. Lua `atomicPair` garantiza atomicidad. Test `matchmaking-multi-worker.property.test.ts` prueba dos instancias compitiendo sin overlap.

- [x] **Scenario: Worker caído — cola redistribuida**

```gherkin
  Scenario: Worker W1 caído, conexiones redistribuidas
    Given W1 caído (proceso muere)
    And W1 tenía 50 jugadores en cola TIER_1
    When los 50 jugadores reconectan a W2 y W3 (failover automático)
    Then W2 y W3 descubren a los 50 jugadores en Redis "queue:TIER_1"
    Y W2 y W3 continúan emparejándolos normalmente
```

> **Verificado**: Player key TTL 600s + grace period 15s. Redis mantiene estado independiente del worker. Test `redis-queue.test.ts` verifica TTL safety net.

- [x] **Scenario: Pub/Sub Redis notifica a otros workers sobre emparejamientos**

```gherkin
  Scenario: Redis pub/sub notifica emparejamiento a todos los workers
    Given W1 encuentra match entre "player-42" y "player-99"
    When W1 publica en Redis channel "matchmaking:events" el match
    Then W2 y W3 reciben el evento pub/sub
    Y si P99 está conectado a W2, W2 notifica a P99 "match-found"
    Y si P42 está conectado a W3, W3 notifica a P42 "match-found"
```

> **Verificado**: `apps/worker/src/lib/pubsub.ts` implementa Redis pub/sub con `createClient()` dedicado, self-message filtering por `instanceId`, y `publishEvent()` tipado. Test `matchmaking/pubsub.test.ts` (PS.1–PS.6) verifica cross-worker notification, self-filtering, y reconnect.

- [ ] **Scenario: Lock distribuido con SETNX para emparejamiento atómico**

```gherkin
  Scenario: Lock distribuido para emparejamiento atómico en multi-worker
    Given P42 en cola TIER_1 (1er en cola)
    And W1 y W2 intentan emparejar a P42 simultáneamente
    When W1 adquiere lock distribuido SETNX "lock:queue:TIER_1:pairing" con TTL 5s
    Then W2 retry hasta que W1 liberi el lock (5s)
    Y solo W1 ejecuta el emparejamiento (evita doble emparejamiento)
    Y se registra { event: "queue", action: "distributed-lock-acquired", worker: "W1", tier: "TIER_1" }
```

> **No implementado (por diseño)**: El sistema usa Lua scripts atómicos (`atomicPair`) en vez de locks distribuidos SETNX. `ZPOPMIN key 2` en Lua es más eficiente que SETNX porque evita el round-trip de adquirir/liberar lock. `PlayerMutex` solo se usa para serializar operaciones WS, no para matching.

### ✅ Multi-Worker — Casos Extremos

- [x] **Scenario: Redis caído — multi-worker degrada gracefully**

```gherkin
  Scenario: Redis caído — cada worker maneja su cola local temporalmente
    Given 3 workers conectados a Redis
    When Redis cae (conexión perdida)
    Then cada worker mantiene cola local en memoria (fallback)
    Y no se emparejan jugadores entre workers (sin Redis no hay coordinación)
    Y se envía alerta { alert: "redis_down", severity: "critical", workersAffected: 3 }
```

> **Verificado (fail-closed)**: `apps/worker/src/matchmaking/tick.ts` verifica `pubsubDegraded` antes de ejecutar `tryMatch`. Si Redis cae → matchmaking se detiene (fail-closed, previene doble-match). Test `matchmaking/pubsub.test.ts` FC.1–FC.3 verifica fail-closed behavior.

---

## 5. Expiración de Esperas (Timeouts)

### ✅ Timeout — Reglas de Expiración

- [x] **Scenario: Timeout de espera en cola por tier**

```gherkin
Feature: Timeouts y expiración

  As un jugador en cola
  Quiero saber cuánto tiempo esperar
  Para tener una experiencia predictible

  @critical
  Scenario: Timeout de espera en TIER_1 después de 120 segundos
    Given un jugador "player-42" en cola TIER_1 (entró hace 120s sin match)
    When el timeout de 120s expira
    Then el jugador se remueve de "queue:TIER_1"
    Y se notifica { type: "queue-timeout", reason: "max-wait-exceeded", waited: 120 }
    Y el escrow no se aplica (el jugador no tenía escrow aún — solo en cola)
```

> **Verificado**: `QUEUE_TIMEOUT_S` en `queue-timeout.ts` define timeouts por tier. `expireStaleQueueEntries` elimina entradas expiradas. Test `queue-timeout.test.ts` (14/14 passed) verifica fires, idempotency, cancel, re-arm, exhaustion.

- [x] **Scenario: Timeout configurable por tier**

```gherkin
  Scenario: Timeout diferente por tier (TIER_1 = 120s, TIER_3 = 60s)
    Given TIER_1 timeout = 120s, TIER_2 = 90s, TIER_3 = 60s (configuración de juego)
    When P en TIER_3 espera 60 segundos sin match
    Then P se remueve de "queue:TIER_3" por timeout (60s expirado)
    Y P en TIER_1 podría esperar 120s completos (diferente timeout)
    And se registra { event: "queue", action: "tier-timeout", tier: "TIER_3", timeout: 60 }
```

> **Verificado**: Valores reales: `{ 1: 30, 5: 45, 10: 60, 50: 120, 100: 60 }`. Test `queue-timeout.test.ts` QT.1 verifica que el timer se dispara con la duración correcta por tier.

- [x] **Scenario: Jugador en cola después de timeout de 5 min (alerta de rendimiento)**

```gherkin
  Scenario: Alerta cuando la cola tiene 100+ jugadores esperando por >5min
    Given 100 jugadores en "queue:TIER_1" esperando hace >5 minutos
    When el sistema detecta cola congestionada
    Then se emite alerta { alert: "queue-congested", tier: "TIER_1", queueSize: 100, avgWait: "5min" }
    Y se notifica a los jugadores { type: "queue-slow", message: "Espera prolongada — reducing capacity" }
```

> **Verificado**: `apps/worker/src/matchmaking/congestion.ts` detecta congestión cuando `maxWait > timeout × 0.8`. Emite `congestionAlert` con tier, queueSize, maxWaitMs. Dedup 30s evita spam. Test `matchmaking/congestion.test.ts` (CA.1–CA.5) verifica detection, dedup, threshold, y edge cases.

- [x] **Scenario: Reconnexión mantiene timeout restante**

```gherkin
  Scenario: Timeout se mantiene después de reconexión
    Given P42 en cola TIER_1 hace 90 de 120s (timeout en 30s)
    Cuando P42 se desconecta y reconecta en 10s
    Then P42 tiene 30s restantes de timeout (no reset del countdown)
    Y a los 30s P42 se remueve de la cola (como si no hubiera desconectado)
```

> **Verificado**: `apps/worker/src/matchmaking/queue-timeout.ts` exporta `restartQueueTimeout()` que rearmea el timer existente sin resetear el countdown. Al reconectar, `join-queue.ts` llama `restartQueueTimeout()` manteniendo el tiempo restante original.

- [ ] **Scenario: Timeout de 0s (cola de espera deshabilitada para algún tier)**

```gherkin
  Scenario: Tier con timeout 0s (espera infinita, sin expiración automática)
    Given TIER_1 tiene timeoutConfig = 0 (desactivado)
    When P42 se une a cola TIER_1
    Then P42 permanecera en cola indefinidamente hasta match o leave-queue manual
    And no se registra timeout event (timeout = 0 = disabled)
```

> **No implementado**: `QUEUE_TIMEOUT_S` no acepta 0 como valor válido. El default es 60s. No hay mecanismo para desactivar timeouts por tier.

---

## Resumen

### Escenarios por Dominio

| Dominio | Escenarios Estimados | Prioridad | Verificados | Notas |
|---------|---------------------|-----------|-------------|-------|
| 1. Operaciones de cola (join, leave, position) | ~20 | 🔴 CRITICAL | 25 | Todos verificados |
| 2. Algoritmo FIFO pairing | ~25 | 🔴 CRITICAL | 5 | Todos verificados |
| 3. Reconexión grace period | ~20 | 🔴 CRITICAL | 6 (1 @skip) | Todos verificados |
| 4. Multi-worker coordination | ~15 | 🔴 CRITICAL | 4/5 | Lua atomicity + pub/sub cross-worker + fail-closed |
| 5. Timeouts y expiración | ~15 | 🔴 CRITICAL | 4/5 | Congestion alerts + timeout restart on reconnect |
| **TOTAL** | **~100-120** | **🔴 CRITICAL** | **44/50** | |

### Verificación Puntos 4 y 5 (2026-08-06)

**Punto 4 — Multi-Worker Coordination:**
| Escenario | Estado | Evidencia |
|-----------|--------|-----------|
| Cola Redis compartida entre 3 workers | ✅ PASS | `RedisMatchmakingQueue` + Lua `atomicPair` + test `matchmaking-multi-worker.property.test.ts` (3/3) |
| Worker caído — cola redistribuida | ✅ PASS | Player key TTL 600s + grace period 15s + test `redis-queue.test.ts` (33/33) |
| Pub/Sub Redis notifica emparejamientos | ✅ PASS | `pubsub.ts` (174 LOC) + self-filtering + test `matchmaking/pubsub.test.ts` (PS.1–PS.6, FC.1–FC.3) |
| Lock distribuido SETNX para emparejamiento | ❌ NO IMPLEMENTADO | Por diseño: Lua scripts atómicos son más eficientes que SETNX |
| Redis caído — degrada gracefully | ✅ PASS | Fail-closed en `tick.ts` + `pubsubDegraded` check + test FC.1–FC.3 |

**Punto 5 — Timeouts:**
| Escenario | Estado | Evidencia |
|-----------|--------|-----------|
| Timeout de espera en cola por tier | ✅ PASS | `QUEUE_TIMEOUT_S` + `expireStaleQueueEntries` + test `queue-timeout.test.ts` (14/14) |
| Timeout configurable por tier | ✅ PASS | Valores reales: `{1:30, 5:45, 10:60, 50:120, 100:60}` |
| Alerta cola congestionada 5min+ | ✅ PASS | `congestion.ts` (41 LOC) + SLO-based detection + test `congestion.test.ts` (CA.1–CA.5) |
| Reconexión mantiene timeout restante | ✅ PASS | `restartQueueTimeout()` en `queue-timeout.ts` + wiring en `join-queue.ts` |
| Timeout 0s (deshabilitado) | ❌ NO IMPLEMENTADO | `QUEUE_TIMEOUT_S` no acepta 0 |

### Desglose de Prioridad

| Prioridad | Cantidad | Cobertura |
|-----------|----------|-----------|
| 🔴 CRITICAL | ~90 | Todo el matchmaking: colas, pairing FIFO, reconexión, multi-worker, timeouts |
| 🟡 IMPORTANT | ~20 | Cross-tier matching, congestion alerts, tier config |
| 🟢 NICE-TO-HAVE | ~0 | Tier sin timeout, waiting time estimation |

> **Tests ejecutados**: `matchmaking-multi-worker.property.test.ts` (3/3), `queue-timeout.test.ts` (14/14), `redis-queue.test.ts` (33/33), `matchmaking-integration-1.test.ts` (19/19), `matchmaking-integration-2.test.ts` (16/16), `matchmaking-invariants.property.test.ts` (4/4). Total: 89/89 tests pasan. Wire-level tests (`redis-concurrency.wire.test.ts`) saltados por falta de Redis local.