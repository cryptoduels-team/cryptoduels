# Delta Spec — Matchmaking Engine BDD

> Change: `bdd-matchmaking-engine`
> Store: engram, Key: `sdd/bdd-matchmaking-engine/spec`
> Scope: `apps/worker/src/matchmaking/`, `apps/worker/tests/`, `specs/features/matchmaking/`, `specs/step-definitions/matchmaking/`
> Capabilities: 5 (Colas, FIFO, Grace Period, Multi-worker, Timeouts) + Cross-tier seam

**Decisions locked from grill:**
- Queues: tierId real (1-6) → tierUsdc → QUEUE_TIMEOUT_S real {1:30, 5:45, 10:60, 50:120, 100:60}, default 60s
- Grace period: generic 15s, not per-tier
- Domains 4-5 test RedisMatchmakingQueue + ioredis-mock
- Multi-worker: adapt SETNX → atomicPair Lua (event-driven real)
- Cross-tier: new seam `tryMatchTiered()` in IMatchmakingQueue, TDD first
- waitingTime: new field in `queue:position_update` response
- Bot consent: OUT OF SCOPE
- Timeout=0: documented deviation
- Congestion alerts: documented deviation
- Sharded pub/sub: documented deviation

---

## Capabilities

### C1 — Add Player (Queue Operations)

**REQUIREMENTS:**
- R1.1 `addPlayer(address, tierId, gameType?)` returns `{ success: true, position }` or `{ success: false, errorCode, errorMessage }`.
- R1.2 Error codes: `ALREADY_IN_QUEUE`, `ALREADY_IN_DUEL`, `QUEUE_FULL` (Redis only), `INVALID_TIER`, `INSUFFICIENT_BALANCE`.
- R1.3 Players with same `tierId + gameType` match together. `gameType` undefined → shared instant bucket.
- R1.4 Grace period with matching `tierId + gameType` → restore original FIFO position.
- R1.5 `removePlayer(address, disconnect?)`: `disconnect=true` → grace period; `false` → full leave.
- R1.6 `getPlayerQueueInfo(address)` returns `{ tierId, gameType }` or `null`.
- R1.7 `queueDepth(tierId, gameType?)` returns player count in that bucket.
- R1.8 `isInQueue(address)` includes grace period.
- R1.9 On-chain `inDuel` gate: `ALREADY_IN_DUEL` when matched or in active duel.
- R1.10 `clear()` erases all queues, grace periods, and duels.

### C2 — FIFO Matching (tryMatch)

**REQUIREMENTS:**
- R2.1 `tryMatch(tierId, gameType?)` takes the two earliest players from the bucket (FIFO by `joinedAt` ASC).
- R2.2 `gameType` undefined → resolves a concrete game via instant picker at pair time.
- R2.3 Matched players are marked `inDuel` with partner reference (pair invariant).
- R2.4 `clearDuel(address)` releases the player AND their partner. No-op if missing.
- R2.5 `matchedPlayers` set persists after match — prevents duplicate matching.
- R2.6 Only matches if ≥2 players in the bucket.

### C3 — Grace Period / Reconnection

**REQUIREMENTS:**
- R3.1 `GRACE_PERIOD_MS = 15_000` in-memory, `GRACE_PERIOD_SECONDS = 15` Redis.
- R3.2 `isInGracePeriod(address)` returns true if grace key is active.
- R3.3 Reconnect within grace period with matching `tierId + gameType` → restore to original FIFO position, NOT end.
- R3.4 Reconnect with different `tierId` or `gameType` → fresh entry, grace key preserved for correct rejoin.
- R3.5 Grace period expired → timer fires, gracePeriod cleared, position not restored.
- R3.6 `isInQueue(address)` includes grace period.
- R3.7 Redis grace key with TTL = `GRACE_PERIOD_SECONDS`. Deleted on restore.

### C4 — Multi-worker Coordination (Redis)

**REQUIREMENTS:**
- R4.1 `RedisMatchmakingQueue` implements `IMatchmakingQueue` with two Lua scripts: `atomicPair`, `atomicClearDuel`.
- R4.2 `atomicPair` — ZPOPMIN×2 + SADD induel + DEL PLAYER_KEY×2 + HSET DUEL_KEY×2 (full atomicity).
- R4.3 Two workers cannot match the same player (induel set guard).
- R4.4 `MAX_QUEUE_SIZE = 100` per bucket in Redis. Queue full error.
- R4.5 `PLAYER_KEY_TTL_SECONDS` — player key TTL for post-match cleanup.

### C5 — Timeouts

**REQUIREMENTS:**
- R5.1 `QUEUE_TIMEOUT_S` map: `{ 1: 30, 5: 45, 10: 60, 50: 120, 100: 60 }`. Default: 60s.
- R5.2 `startQueueTimeout(address, onTimeout, timeoutMs)` is idempotent (skip if active).
- R5.3 `cancelQueueTimeout(address)` cancels and cleans up timer.
- R5.4 Timeout exhaustion → retries × 3, then `exhaustionHandler`.
- R5.5 `expireStaleQueueEntries(redis, gameType, tierUsdc, notifyPlayer?)` removes players exceeding timeout.
- R5.6 `timer.unref()` if available (does not block graceful shutdown).
- R5.7 `cancelAllQueueTimeouts()` for shutdown/cleanup.

### C6 — Cross-tier (new seam, TDD first)

**REQUIREMENTS:**
- R6.1 `IMatchmakingQueue` exposes new method `tryMatchTiered(tierId, gameType?)`.
- R6.2 `tryMatchTiered` attempts matches in tier+1 and tier-1 if current tier has no pair.
- R6.3 Cross-tier matches flagged with `crossTier: true` in MatchResult.

---

## Scenarios — Capability C1: Queue Operations

### C1-A: Join Queue

```gherkin
Feature: Operaciones de cola — unirse

  Como jugador que busca duelo
  Quiero unirme a la cola del tier correspondiente
  Para ser emparejado con jugadores del mismo nivel

  @critical
  Scenario: Unirse a la cola TIER_1 vacía (instant mode)
    Given un jugador autenticado con wallet "0xPlayer1"
    And el jugador tiene saldo suficiente para 1 USDC (tier 1)
    And el motor de matchmaking está vacío (0 jugadores en espera)
    When el jugador se une a la cola con tierId=1 y gameType=undefined
    Then el resultado es { success: true, position: 1 }
    And el jugador se añade al sorted set con score = timestamp actual
    And se emite { type: "queue:joined", payload: { gameType: undefined, tier: 1, position: 1 } }

  @critical
  Scenario: Unirse a la cola TIER_2 con gameType específico (Pong)
    Given un jugador autenticado con wallet "0xPlayer1"
    And el jugador tiene saldo suficiente para 5 USDC (tier 2)
    When el jugador se une a la cola con tierId=2 y gameType=Pong
    Then el resultado es { success: true, position: 1 }
    And el jugador se añade a "mm:queue:2:4" (tier 2, Pong)
    And se emite { type: "queue:joined", payload: { gameType: Pong, tier: 2, position: 1 } }

  Scenario: Unirse a una cola ya existente con 2 jugadores (TIER_1 instant)
    Given 2 jugadores "0xA" y "0xB" ya en cola TIER_1 instant
    When "0xC" se une a la cola TIER_1 instant
    Then el resultado es { success: true, position: 3 }
    And "0xC" se añade al final del sorted set

  Scenario: Unirse a una cola creada anteriormente (3 jugadores ya en cola)
    Given 3 jugadores ya en cola TIER_1 instant: P1 (pos 1), P2 (pos 2), P3 (pos 3)
    When P4 se une a la cola TIER_1 instant
    Then P4 obtiene position=4
    And P4 se añade al final de la cola
```

### C1-B: Duplicate Join Rejected

```gherkin
  Scenario: Intentar unirse a la cola ya estando en cola (doble join mismo tier)
    Given un jugador "0xPlayer1" ya en cola TIER_1 (pos 1)
    When el jugador envía join-queue para TIER_1 otra vez
    Then el resultado es { success: false, errorCode: "ALREADY_IN_QUEUE" }
    Y el jugador no se duplica en el sorted set

  Scenario: Intentar unirse a diferente tier cuando ya en cola de otro tier
    Given un jugador "0xPlayer1" ya en cola TIER_1
    When el jugador intenta unirse a TIER_3
    Then el resultado es { success: false, errorCode: "ALREADY_IN_QUEUE" }
    Y el jugador no se añade a TIER_3

  Scenario: Intentar unirse a mismo tier diferente gameType cuando ya en cola
    Given un jugador "0xPlayer1" en cola TIER_1 instant (gameType=null)
    When el jugador intenta unirse a TIER_1 con gameType=Dice
    Then el resultado es { success: false, errorCode: "ALREADY_IN_QUEUE" }
```

### C1-C: inDuel Gate

```gherkin
  @critical
  Scenario: Intentar unirse a la cola estando en duelo activo (ALREADY_IN_DUEL)
    Given un jugador "0xPlayer1" marcado como en duelo (matchedPlayers contiene su wallet)
    When el jugador intenta unirse a TIER_1
    Then el resultado es { success: false, errorCode: "ALREADY_IN_DUEL" }
    Y el jugador no se añade a ninguna cola

  Scenario: Intentar unirse a la cola tras emparejamiento (matchedPlayers activo)
    Given un jugador "0xPlayer1" fue emparejado (matchedPlayers include) pero clearDuel aún no ejecutado
    When el jugador intenta unirse a TIER_1 instant
    Then el resultado es { success: false, errorCode: "ALREADY_IN_DUEL" }

  Scenario: Jugador en cola NO tiene ALREADY_IN_DUEL
    Given un jugador "0xPlayer1" está en cola TIER_1 (no emparejado)
    When isInDuel("0xPlayer1")
    Then el resultado es false
```

### C1-D: Grace Period — Restore Original Position

```gherkin
  @critical
  Scenario: Reconexión dentro del grace period, mismo tier+gameType → restaura posición original
    Given un jugador "0xPlayer1" se desconectó mientras estaba en cola TIER_1 instant pos 3
    And el grace period está activo (dentro de 15s de desconexión)
    And hay 2 jugadores antes del jugador en la cola (pos 1 y pos 2)
    When el jugador reconecta y se une a TIER_1 instant
    Then el jugador se restaura en position=3 (misma posición original, no al final)
    And el entry data (tierId, gameType, joinedAt) se restaura del grace period
    Y no se emite queue:timeout

  Scenario: Reconexión grace period — jugador era cabeza de cola (pos 1)
    Given jugador "0xPlayer1" en grace period de TIER_1 inst con position=1 (era cabeza)
    And grace period activo (15s TTL no expirado)
    And hay 3 jugadores nuevos después del jugador original
    When el jugador reconecta y se une a TIER_1 inst
    Then el jugador se restaura en position=1 (cabeza de cola, antes de los 3 nuevos)

  Scenario: Reconexión con diferente tier → entra como nueva (no restaura)
    Given un jugador "0xPlayer1" en grace period de TIER_1
    When el jugador se une a TIER_3 instant
    Then el jugador entra como entrada nueva al final de TIER_3
    And la grace key de TIER_1 se preserva (espera rejoin correcto)
```

### C1-E: Grace Period — Expired

```gherkin
  Scenario: Grace period expirado — jugador entra como nuevo
    Given un jugador "0xPlayer1" en grace period de TIER_1 (más de 15s sin reconexión)
    When el jugador intenta unirse a TIER_1 instant
    Then el grace period ya expiró (timer.fire borró gracePeriod entry)
    And el jugador entra como entrada nueva a la cola
    And position = cola.length (última posición)

  Scenario: Grace period Redis expira (TTL expira)
    Given grace key "mm:grace:0xPlayer1" con TTL=15 en Redis
    When 15 seg pasan sin reconexión
    Then Redis borra la clave automáticamente (TTL)
    And isInGracePeriod("0xPlayer1") devuelve false
```

### C1-F: Grace Period — Edge Cases

```gherkin
  Scenario: Desconexión doble (grace period ya activo, segunda desconexión)
    Given un jugador "0xPlayer1" ya en grace period
    When la WS se pierde otra vez y se llama removePlayer("0xPlayer1", disconnect=true)
    Then el timer anterior se cancela (clearTimeout)
    Y se crea nuevo grace period con joinedAt=timestamp actual (reset del TTL)

  Scenario: Leaves voluntarios cancelan grace period
    Given un jugador "0xPlayer1" en grace period (gracia activada en desconexión previa)
    When el jugador envía leave-queue (disconnect=false)
    Then el timer de grace period se cancela
    Y no se crea otra gracia (leave definitivo)

  Scenario: isInQueue incluye grace period
    Given un jugador "0xPlayer1" removido de la cola pero en grace period activo
    When isInQueue("0xPlayer1")
    Then el resultado es true (grace period cuenta como "en cola")

  Scenario: isInQueue de jugador en grace period expirado
    Given grace period de "0xPlayer1" expiró (timer.fire)
    When isInQueue("0xPlayer1")
    Then el resultado es false
```

### C1-G: Queue Full (Redis Only)

```gherkin
  Scenario: Cola llena (100 jugadores, solo Redis)
    Given 100 jugadores ya en cola TIER_1 instant (MAX_QUEUE_SIZE=100)
    When "0xNewPlayer" se une a TIER_1 instant
    Then el resultado es { success: false, errorCode: "QUEUE_FULL" }
    Y el jugador no se añade a la cola
    And se registra { event: "queue", action: "queue_full", tier: 1, queueSize: 100 }

  Scenario: Cola in-memory sin límite MAX_QUEUE_SIZE
    Given cola in-memory con 150 jugadores en TIER_1 instant (sin límite MAX_QUEUE_SIZE)
    When jugador se une a TIER_1 instant
    Then el resultado es { success: true, position: 151 }
```

### C1-H: Queue Info Queries

```gherkin
  Scenario: Consultar queue info de jugador no en cola
    Given el jugador "0xPlayer1" NO está en ninguna cola
    When getPlayerQueueInfo("0xPlayer1")
    Then el resultado es null

  Scenario: Consultar queue info de jugador en cola
    Given "0xPlayer1" en cola TIER_2 con gameType=Pong
    When getPlayerQueueInfo("0xPlayer1")
    Then el resultado es { tierId: 2, gameType: Pong }

  Scenario: Consultar queue info de jugador en grace period (playerKey borrado)
    Given "0xPlayer1" en grace period (ya removido de cola, playerKey borrado)
    When getPlayerQueueInfo("0xPlayer1")
    Then el resultado es null

  Scenario: Consultar queueDepth de bucket vacío
    Given no hay jugadores en "mm:queue:3:0"
    When queueDepth(3, undefined)
    Then el resultado es 0

  Scenario: Consultar queueDepth de bucket con jugadores
    Given 5 jugadores en "mm:queue:3:0" (TIER_3 instant)
    When queueDepth(3, undefined)
    Then el resultado es 5

  Scenario: Consultar queueDepth de juego específico
    Given 3 jugadores en "mm:queue:2:4" (Pong) y 2 en "mm:queue:2:0" (instant)
    When queueDepth(2, Pong) → mm:queue:2:4
    Then el resultado es 3

  Scenario: Consultar getTotalWaiting total
    Given 3 en TIER_1 instant, 2 en TIER_3 Pong, 1 en TIER_5 instant
    When getTotalWaiting()
    Then el resultado es 6 (suma de todos los buckets)

  Scenario: Consultar getTotalInDuel total
    Given 4 jugadores en 2 duelos activos (P1-P2, P3-P4)
    When getTotalInDuel()
    Then el resultado es 4

  Scenario: getTotalWaiting = 0 después de clear
    Given 5 jugadores en colas activas, 3 en duelos
    When clear()
    Then getTotalWaiting() devuelve 0
```

### C1-I: Clear All Queues

```gherkin
  Scenario: Cuidado tras clear de todas las colas
    Given 5 jugadores en TIER_1 instant, 3 en TIER_3 Pong, 2 en grace period, 4 en inDuel
    When clear()
    Then todas las colas se vacúan (ZCARD=0 en todos los buckets)
    Y todos los player keys se borran
    Y todos los grace period keys se borran
    Y inDuel y matchedPlayers se limpian
```

### C1-J: Remove Player — Leave Voluntary

```gherkin
  Scenario: Jugador abandona la cola voluntariamente
    Given "0xPlayer1" en cola TIER_1 instant (pos 3), "0xA" pos 1, "0xB" pos 2, "0xC" pos 4
    When removePlayer("0xPlayer1", disconnect=false)
    Then el jugador se remueve de la cola sorted set
    Y no se crea grace period
    Y "0xC" sube a position 3 (compacted)
    Y se emite { type: "queue:left", payload: { tier: 1 } }

  Scenario: Eliminar jugador que no está en cola
    Given "0xPlayer1" NO está en ninguna cola ni grace period
    When removePlayer("0xPlayer1", disconnect=true)
    Then el resultado es false
```

---

## Scenarios — Capability C2: FIFO Matching

### C2-A: tryMatch FIFO

```gherkin
  @critical
  Feature: Emparejamiento FIFO

  Como el motor de matchmaking
  Quiero emparejar los dos primeros jugadores de la cola
  Para mantener el orden FIFO del bucket

  Scenario: Emparejamiento instantáneo con 2 jugadores (instant mode)
    Given "0xPlayer1" en cola TIER_1 instant (joinedAt=1000)
    And "0xPlayer2" se une a TIER_1 instant (joinedAt=2000)
    When tryMatch(1, undefined)
    Then MatchResult.player1="0xPlayer1", player2="0xPlayer2", tierId=1
    And MatchResult.gameType es uno de [CoinFlip, Dice, HigherLower] (instant picker)
    And ambos jugadores se remueven de la cola
    And ambos están en matchedPlayers (listos para clearDuel)

  @critical
  Scenario: FIFO — primer par emparejado, restantes permanecen
    Given 4 jugadores en TIER_1 instant: P1(pos 1), P2(pos 2), P3(pos 3), P4(pos 4)
    When tryMatch(1, undefined)
    Then P1 y P2 se emparejan (primer par FIFO)
    And P3 y P4 permanecen en la cola (pos 1 y 2 respectivamente)

  Scenario: Emparejamiento con gameType específico (Pong)
    Given P1 en "mm:queue:2:4" (Pong)
    And P2 en "mm:queue:2:4" (Pong)
    When tryMatch(2, Pong)
    Then MatchResult.gameType = Pong

  Scenario: Players de gameType diferente no se emparejan
    Given P1 en "mm:queue:1:0" (instant), P2 en "mm:queue:1:4" (Pong)
    When tryMatch(1, undefined) → solo mira instant bucket
    Then P2 no se empareja (está en cola Pong, no instant)
    And P1 permanece en instant bucket esperando

  Scenario: tryMatch devuelve null con <2 jugadores
    Given solo 1 jugador "0xPlayer1" en TIER_1 instant
    When tryMatch(1, undefined)
    Then el resultado es null
    Y el jugador no se remueve de la cola

  Scenario: tryMatch devuelve null con bucket vacío
    Given "mm:queue:3:0" vacío
    When tryMatch(3, undefined)
    Then el resultado es null
```

### C2-B: clearDuel Pair Invariant

```gherkin
  @critical
  Scenario: clearDuel libera jugador Y su partner (pair invariant)
    Given P1 y P2 emparejados (matchedPlayers + inDuel activos)
    When clearDuel("0xPlayer1")
    Then P1 se remueve de matchedPlayers y inDuel
    And P2 también se remueve de matchedPlayers y inDuel (pair invariant)
    And P2 puede volver a unirse a la cola libremente

  Scenario: clearDuel de jugador que no existe (no-op)
    Given P1 emparejado (matchedPlayers activo)
    When clearDuel("0xNonExistent")
    Then no-op (no falla, no cambia estado)

  Scenario: clearDuel de solo un miembro de par — el otro queda libre
    Given P1 y P2 emparejados, P3 en cola
    Y clearDuel("0xPlayer1") ejecutado
    When P2 intenta unirse a la cola
    Then P2 no obtiene ALREADY_IN_DUEL (ya fue liberado por clearDuel de P1)
    And P2 puede unirse a la cola libremente

  Scenario: matchedPlayers sobrevive clear del match
    Given P1 y P2 emparejados, clearDuel aún no ejecutado
    When P1 intenta unirse a la cola
    Then P1 obtiene ALREADY_IN_DUEL (matchedPlayers bloquea)
    And P1 no se añade a la cola
```

### C2-C: isInDuel Checks

```gherkin
  Scenario: isInDuel true para jugador emparejado
    Given P1 fue emparejado (matchedPlayers contiene P1)
    When isInDuel("0xPlayer1")
    Then el resultado es true

  Scenario: isInDuel false para jugador en cola
    Given P1 está en cola TIER_1 (no emparejado)
    When isInDuel("0xPlayer1")
    Then el resultado es false

  Scenario: isInDuel false tras clearDuel de ambos miembros del par
    Given P1 y P2 emparejados, clearDuel ejecutado para ambos
    When isInDuel("0xPlayer1") y isInDuel("0xPlayer2")
    Then ambos devuelven false
```

### C2-D: Instant Game Picker

```gherkin
  Scenario: Instant picker devuelve un juego aleatorio de los instantes
    Given P1 y P2 en TIER_5 instant (gameType=undefined)
    When tryMatch(5, undefined)
    Then el gameType es uno de [CoinFlip(0), Dice(1), HigherLower(2)]
    And se emite log { event: "queue", action: "matched", instantResolved: true }

  Scenario: Mismo juego a ambos jugadores (no random por jugador)
    Given P1 y P2 en TIER_3 instant
    When tryMatch(3, undefined)
    Then MatchResult.gameType es UN SOLO valor (el mismo para ambos)
```

---

## Scenarios — Capability C3: Grace Period / Reconexión

### C3-A: Grace Period — Create

```gherkin
  @critical
  Feature: Reconexión después de desconexión

  Como jugador que se desconectó accidentalmente
  Quiero mantener mi posición en la cola
  Para no perder mi turno de emparejamiento

  Scenario: Desconexión WS — grace period creado (disconnect=true)
    Given "0xPlayer1" en cola TIER_1 instant (pos 3), original joinedAt=1000, originalIndex=2
    When removePlayer("0xPlayer1", disconnect=true)
    Then el jugador se remueve de la cola sorted set
    Y se crea grace period data: { tierId: 1, gameType: undefined, joinedAt: 1000, originalIndex: 2 }
    Y un timer de GRACE_PERIOD_MS se programa (15s)

  Scenario: Grace period Redis — key con TTL
    Given removePlayer ejecutado con disconnect=true en Redis
    Then Redis set "mm:grace:0xPlayer1" con JSON data y EX=15 (TTL)
    Y isInGracePeriod("0xPlayer1") devuelve true
```

### C3-B: Grace Period — Restore

```gherkin
  @critical
  Scenario: Reconexión dentro del grace period, mismo tier+gameType → restaura posición original
    Given "0xPlayer1" en grace period de TIER_1 instant pos 3 (joinedAt=1000)
    And hay 2 jugadores antes (pos 1, pos 2) en la cola
    And grace period activo (TTL no expirado)
    When addPlayer("0xPlayer1", tierId=1, gameType=undefined)
    Then position=3 (posición original restaurada, no al final)
    And el jugador se inserta en el array del queue en index 2 (antes del tercer jugador)
    And se emite { type: "queue:joined", payload: { tier: 1, position: 3 } }

  Scenario: Reconexión grace period — jugador era cabeza de cola (pos 1)
    Given "0xPlayer1" en grace period con position=1 (era cabeza)
    Y hay 3 jugadores nuevos después del jugador original en la cola
    When addPlayer("0xPlayer1", tierId=1, gameType=undefined)
    Then "0xPlayer1" se restaura en position=1 (cabeza de cola, antes de los 3 nuevos)
```

### C3-C: Grace Period — No Restore

```gherkin
  Scenario: Reconexión dentro del grace period pero diferente tier → entra fresh
    Given "0xPlayer1" en grace period de TIER_1 instant pos 3
    When addPlayer("0xPlayer1", tierId=3, gameType=undefined)
    Then "0xPlayer1" entra como entrada nueva al final de TIER_3
    Y la grace key de TIER_1 se preserva (espera rejoin correcto)

  Scenario: Reconexión con diferente gameType → entra fresh
    Given "0xPlayer1" en grace period de TIER_1 instant (gameType=null)
    When addPlayer("0xPlayer1", tierId=1, gameType=4 (Pong))
    Then "0xPlayer1" entra como entrada nueva en TIER_1 Pong

  Scenario: Grace period expirado → entra como nuevo
    Given "0xPlayer1" en grace period (timer.fire ya ejecutó → gracePeriod eliminado)
    Cuando addPlayer("0xPlayer1", tierId=1, gameType=undefined)
    Then el jugador entra como entrada nueva a la cola (no restore)
```

### C3-D: Grace Period — Edge Cases

```gherkin
  Scenario: Desconexión doble — timer anterior cancelado, nuevo grace period creado
    Given "0xPlayer1" ya en grace period (timer activo con 10s restantes)
    Cuando removePlayer("0xPlayer1", disconnect=true) se llama otra vez
    Then el timer anterior se cancela (clearTimeout)
    Y se programa nuevo timer de GRACE_PERIOD_MS (reset de 15s)
    Y grace period data resetea a joinedAt=timestamp actual

  Scenario: Grace period expira automáticamente — timer fires
    Given "0xPlayer1" en grace period (timer programado)
    Cuando 15 seg pasan sin reconnect
    Then el grace period se borra (gracePeriod.delete(addr))
    Y el jugador no puede ser restaurado

  Scenario: Grace period se cancela al leave voluntario
    Given "0xPlayer1" en grace period (gracia activada en desconexión previa)
    Cuando removePlayer("0xPlayer1", disconnect=false)
    Then el timer de grace period se cancela
    Y no se crea otra gracia (leave definitivo)

  Scenario: Grace period Redis expira (TTL)
    Given grace key "mm:grace:0xPlayer1" con TTL=15 en Redis
    When 15 seg pasan sin reconnect
    Then Redis borra la clave automáticamente (TTL)
    And isInGracePeriod("0xPlayer1") devuelve false
```

---

## Scenarios — Capability C4: Multi-worker Coordination (Redis)

### C4-A: Atomic Pair — Atomicity

```gherkin
  @critical
  Feature: Coordinación multi-worker (Redis)

  Como un worker en un cluster
  Quiero coordinar colas con otros workers
  Para emparejar jugadores sin importar qué worker los atendió

  Scenario: atomicPair Lua bloquea doble emparejamiento
    Given "0xPlayer1" en cola TIER_1 instant (pos 1)
    And dos workers W1 y W2 intentan tryMatch simultáneamente
    When W1 ejecuta atomicPair sobre TIER_1 instant (ZPOPMIN×2)
    Then W1 obtiene los 2 jugadores (match exitoso)
    And W2 no puede obtener los mismos jugadores (ZPOPMIN devuelve < 2 jugadores)
    And "0xPlayer1" está en el induel set (bloquea que otro player lo empareje)

  Scenario: atomicPair atomicidad — SADD induel después de ZPOPMIN
    Given "0xPlayer1" y "0xPlayer2" en cola TIER_1 instant
    When atomicPair se ejecuta
    Then ambos jugadores se obtienen de ZPOPMIN y se añaden a SADD induel en UNA operación atómica
    And no hay ventana de race: ambos están en induel antes de que otro worker pueda verlos

  Scenario: atomicClearDuel libera pareja completa con atomicidad
    Given P1 y P2 emparejados (ambos en induel)
    Cuando atomicClearDuel se ejecuta para "0xPlayer1"
    Then P1 se remueve de induel Y P2 se remueve de induel en una operación atómica
    And no hay ventana donde P1 esté libre y P2 siga bloqueado
```

### C4-B: Queue Size Limits

```gherkin
  @critical
  Scenario: MAX_QUEUE_SIZE = 100 por bucket (Redis)
    Given "mm:queue:1:0" tiene 100 jugadores (ZCARD=100)
    Cuando "0xNewPlayer" se une a TIER_1 instant
    Then addPlayer devuelve { success: false, errorCode: "QUEUE_FULL" }
    And el jugador no se añade al sorted set

  Scenario: MAX_QUEUE_SIZE configurable via config
    Given RedisMatchmakingQueue instanciado con config { maxQueueSize: 50 }
    Cuando "mm:queue:1:0" tiene 50 jugadores
    Entonces addPlayer devuelve QUEUE_FULL (limite personalizado)

  Scenario: In-memory no tiene límite MAX_QUEUE_SIZE
    Given MatchmakingQueue (in-memory) con 150 jugadores en TIER_1
    Cuando addPlayer se ejecuta para TIER_1 instant
    Then success=true, position=151 (sin límite)
```

### C4-C: Redis Data Model

```gherkin
  Scenario: Player key TTL para cleanup post-match
    Given player key "mm:player:0xPlayer1" creado para jugador en cola
    When tryMatch ejecuta atomicPair
    Then atomicPair borra ambos player keys (DEL mm:player)
    And si no se borraron, player key TTL=PLAYER_KEY_TTL_SECONDS los limpia

  Scenario: Duel key con partner reference
    Given P1 y P2 emparejados (tryMatch)
    Then "mm:duel:0xPlayer1" contiene partner=0xPlayer2, tierId, gameType
    And "mm:duel:0xPlayer2" contiene partner=0xPlayer1, tierId, gameType
    And esa referencia del partner es lo que permite clearDuel liberar al otro
```

### C4-D: Redis Key Names

```gherkin
  Scenario: Key naming correcto para instant bucket
    Given TIER_1 instant
    Then queue key = "mm:queue:1:0" (PREFIX:queue:tierId:gameSuffix)

  Scenario: Key naming correcto para juego específico
    Given TIER_2 Pong (gameType=4)
    Then queue key = "mm:queue:2:4"

  Scenario: Player key format
    Given player "0xPlayer1" en cola
    Then player key = "mm:player:0xPlayer1"

  Scenario: Grace key format
    Given "0xPlayer1" se desconectó (disconnect=true)
    Then grace key = "mm:grace:0xPlayer1" con TTL=GRACE_PERIOD_SECONDS

  Scenario: Induel key format
    Given P1 emparejado
    Then P1 address está en "mm:induel" (Redis Set)
```

---

## Scenarios — Capability C5: Timeouts

### C5-A: startQueueTimeout

```gherkin
  @critical
  Feature: Timeouts y expiración

  Como jugador en cola
  Quiero ser eliminado automáticamente si espero demasiado
  Para no quedar atascado indefinidamente

  Scenario: Iniciar timeout por tierId real
    Given "0xPlayer1" se une a TIER_1 (entryAmount=1 USDC)
    When startQueueTimeout("0xPlayer1", onTimeoutFn, getQueueTimeout(1)×1000)
    Then timeoutMs=30000 (30s para tier 1, según QUEUE_TIMEOUT_S[1])

  Scenario: Iniciar timeout por tier Usdc diferente
    Given "0xPlayer1" en TIER_5 (entryAmount=50 USDC)
    When startQueueTimeout("0xPlayer1", onTimeoutFn, getQueueTimeout(50)×1000)
    Then timeoutMs=120000 (120s para tier 50, según QUEUE_TIMEOUT_S[50])

  Scenario: Iniciar timeout por tier Usdc default (100)
    Given "0xPlayer1" en TIER_6 (entryAmount=100 USDC)
    When startQueueTimeout("0xPlayer1", onTimeoutFn, getQueueTimeout(100)×1000)
    Then timeoutMs=60000 (60s default, QUEUE_TIMEOUT_S[100]=60s)

  Scenario: Timeout idempotente (skip si ya activo)
    Given "0xPlayer1" tiene timeout activo programado
    Cuando startQueueTimeout("0xPlayer1", onTimeoutFn, 30000) se llama otra vez
    Then no se reprograma timer (skip, timeout active)
    And pendingTimeouts tiene solo un entry para "0xPlayer1"
```

### C5-B: cancelQueueTimeout

```gherkin
  Scenario: Cancelar timeout cuando match encontrado
    Given "0xPlayer1" tiene timeout activo (30s programado)
    When cancelQueueTimeout("0xPlayer1")
    Then el timer se cancela (clearTimeout)
    Y se remueve de pendingTimeouts map

  Scenario: Cancelar timeout no activo (no-op)
    Given "0xPlayer1" NO tiene timeout activo
    Cuando cancelQueueTimeout("0xPlayer1")
    Then no-op (no error, no entry para borrar)

  Scenario: Cancelar todos los timeouts (shutdown)
    Given "0xP1", "0xP2", "0xP3" tienen timeouts activos
    Cuando cancelAllQueueTimeouts()
    Then todos los timers se cancelan (clearTimeout×3)
    Y pendingTimeouts está vacío
```

### C5-C: Queue Timeout Tier Map

```gherkin
  @critical
  Scenario: Timeouts por tierId real (diferentes por tier)
    Given QUEUE_TIMEOUT_S = { 1: 30, 5: 45, 10: 60, 50: 120, 100: 60 }
    When T1 espera 30s → timeout (30s correcto)
    And T2 espera 45s → timeout (45s correcto)
    And T3 espera 60s → timeout (60s correcto)
    And T5 espera 120s → timeout (120s correcto)
    And T6 espera 60s → timeout (60s correcto)
    Then cada tier tiene su timeout correcto derivado de su entryAmount

  Scenario: Timeout >60s en tier bajo (TIER_5=50USDC, 120s)
    Dado un jugador en TIER_5 (50 USDC entry)
    Cuando el jugador espera 90 segundos
    Then NO se elimina automáticamente (90s < 120s timeout de tier 50)
    Y debe esperar los 120s completos
```

### C5-D: expireStaleQueueEntries

```gherkin
  Scenario: Stale entries removidas del sorted set
    Given 5 jugadores en TIER_1 instant con joinedAt timestamps
    Y 2 jugadores tienen joinedAt hace +40s (más de 30s timeout para tier 1)
    Cuando expireStaleQueueEntries(redis, undefined, 1, notifyPlayerFn)
    Then los 2 jugadores con joinedAt > cutoff se remueven del sorted set
    Y no se remueven los 3 jugadores < 30s timeout

  Scenario: expireStaleQueueEntries notifica jugador removido
    Given 2 jugadores stale para TIER_1
    Cuando expireStaleQueueEntries con notifyPlayer definido
    Then notifyPlayer se llama con cada jugador removido
    Y se emite queue:timeout para cada jugador removido

  Scenario: expireStaleQueueEntries sin jugadores stale
    Given todos los jugadores en TIER_3 tienen joinedAt < 60s timeout
    Cuando expireStaleQueueEntries(redis, undefined, 10, notifyFn)
    Then el sorted set NO se altera (ZCARD unchanged)
```

### C5-E: Timeout Exhaustion

```gherkin
  Scenario: Timeout agota re-arm retries (MAX_RE_ARM_RETRIES=3)
    Given "0xPlayer1" tiene timeout activo, el callback onTimeout falla consecutivamente
    When onTimeout falla 3 veces (3 retries agotados)
    Then pendingTimeouts.entry se borra
    Y exhaustionHandler("0xPlayer1") se llama (handler configured)
    And se registra log { event: "queue_timeout", action: "rearm_exhausted", retries: 3 }

  Scenario: Timeout con timer.unref() no bloquea shutdown
    Given "0xPlayer1" timeout activo con unref
    Cuando process.exit() se ejecuta sin await
    Then el timer no bloquea el exit (unref)
```

---

## Scenarios — Capability C6: Cross-tier (Nuevo Seam)

### C6-A: tryMatchTiered

```gherkin
  @critical
  Feature: Emparejamiento cross-tier (±1 tier)

  Como jugador esperando en un tier
  Quiero ser emparejado con un tier cercano si hay congestion
  Para no esperar indefinidamente

  Scenario: tryMatchTiered — emparejar con tier adyacente cuando no hay par en tier actual (TIER_1 → TIER_2)
    Given "0xPlayer1" en TIER_1 esperando hace 60s (solo en este tier, sin par T1)
    And "0xPlayer2" en TIER_2 esperando hace 30s
    Cuando tryMatch(1, undefined) retorna null (sin par TIER_1)
    And tryMatch(2, undefined) retorna null (sin par TIER_2)
    Then tryMatchTiered(1, undefined) intenta buscar en TIER_1 y TIER_2
    Y "0xPlayer1" y "0xPlayer2" se emparejan con { crossTier: true }
    And ambos reciben WS "match-found { crossTier: true }"
    And se registra { event: "queue", action: "cross-tier-match", t1Tier: 1, t2Tier: 2 }

  Scenario: tryMatchTiered — no emparejar si ambos tienen par en su propio tier
    Given "0xPlayer1" y "0xPlayerA" en TIER_1 (par listo para emparejar dentro de TIER_1)
    When tryMatch(1, undefined)
    Then P1 y PA se emparejan directamente (no cross-tier necesario)
    And cross-tier NO es requerido

  Scenario: tryMatchTiered — rangos de tiers validos (1 a 6)
    Given "0xPlayer1" en TIER_1 esperando solo
    And "0xPlayer2" en TIER_2 esperando solo
    When tryMatchTiered(1)
    Then TIER_1 puede cross-tier con TIER_2 (adyacente)
    But TIER_1 NO puede cross-tier con TIER_3 (no adyacente)

  Scenario: tryMatchTiered — rangos de tiers validos (6 a 5)
    Given "0xPlayer1" en TIER_6 esperando solo
    And "0xPlayer2" en TIER_5 esperando solo
    When tryMatchTiered(6)
    Then TIER_6 puede cross-tier con TIER_5 (adyacente)

  Scenario: tryMatchTiered — intentos de fallback (tier+1 primero, luego tier-1)
    Given "0xPlayer1" en TIER_4 esperando solo
    And "0xPlayer2" en TIER_5 esperando solo
    And "0xPlayer3" en TIER_3 esperando solo
    When tryMatch(4, undefined) retorna null
    Then tryMatchTiered(4) primero intenta TIER_4+TIER_5
    And encuentra a P1 y P2 → los empareja (no intenta tier-1)
    And P3 permanece en TIER_3 esperando

  Scenario: tryMatchTiered — juego instant aleatorio (no gameType match)
    Given P1 en TIER_3 instant
    And P2 en TIER_4 instant
    When tryMatchTiered(3)
    Then P1 y P2 se emparejan como cross-tier
    And gameType se resuelve (instant picker, mismo juego para ambos)
```

---

## Scenarios — waitingTime (Nuevo Campo)

### WT-A: waitingTime in Position Update

```gherkin
  Scenario: waitingTime en queue:position_update
    Given "0xPlayer1" en TIER_1 instant (pos 3, joinedAt="hace 2min")
    Cuando se emite queue:position_update
    Then el payload incluye { position: 3, waitingTime: "2min" }
    And waitingTime es una estimación human-readable del tiempo en cola

  Scenario: waitingTime cambia cuando posiciones se mueven
    Given P1 y P2 emparejados (remove de queue)
    Cuando restan jugadores en "mm:queue:1:0" → push up positions
    Then todos los posiciones se actualizan con queue:position_update
    Y waitingTime se recalcula para cada jugador
```

---

## Scenarios — Desviaciones Documentadas

### DEV-A: Bot Consent (OUT OF SCOPE)

```gherkin
  Scenario: Bot consent FUERA de alcance del roadmap 03
    Given las reglas establecen que bot consent es un módulo propio (bot-consent.ts)
    Then las pruebas BDD del matchmaking engine NO cubren el flujo de bot consent
    And bot consent se documenta como fuera de alcance (feature #8 MATCHMAKING-CONSTITUTION)
```

### DEV-B: Timeout=0

```gherkin
  Scenario: Timeout=0 documented deviation
    Dado que la implementación actual no soporta timeout=0 (sin guard)
    Then se documenta como desviación: un tier con timeoutConfig=0 permitiría espera infinita
    Y las pruebas BDD no implementan esta funcionalidad (requiere guard check)
```

### DEV-C: Congestion Alerts

```gherkin
  Scenario: Congestion alerts documented deviation
    Dado que congestion alerts no están implementados en el roadmap
    Then se documenta como contrato mínimo pendiente: alerta cuando queueSize > umbral × duration
    Y las pruebas BDD no implementan esta funcionalidad
```

### DEV-D: Sharded Pub/Sub

```gherkin
  Scenario: Sharded pub/sub documented deviation
    Dado que sharded pub/sub no está implementado (single channel "matchmaking:events")
    Then se documenta como desviación: el roadmap describe sharding como mejora futura para multi-worker
    Y las pruebas BDD no implementan esta funcionalidad
```

---

## Scenarios — Integration: Full Workflow

### INT-A: Full Journey — Join → Match → Clear → Rejoin

```gherkin
  @critical
  Feature: Flujo completo de duelo

  Como jugador
  Quiero un flujo completo: unirse, emparejarme, resolver, y volver a jugar

  Scenario: Flujo completo: join → match → clearDuel → rejoin
    Given el matchmaking está vacío
    When P1 se une a TIER_1 instant → { success: true, position: 1 }
    And P2 se une a TIER_1 instant → { success: true, position: 2 }
    And tryMatch(1, undefined) → { P1, P2, tierId: 1, gameType: CoinFlip }
    And P1 y P2 están en matchedPlayers
    When clearDuel("0xPlayer1")
    Then P1 y P2 son liberados de matchedPlayers y inDuel
    And P1 puede volver a unirse a la cola (ALREADY_IN_DUEL ya no aplica)
    And P1 se une a TIER_3 instant → { success: true, position: 1 }
```

### INT-B: Multiple Queues Concurrent

```gherkin
  Scenario: Varias colas de diferentes tiers funcionando concurrentemente
    Given P1 en TIER_1 instant, P2 en TIER_2 instant, P3 en TIER_3 Pong, P4 en TIER_3 Pong
    When P5 se une a TIER_2 instant
    Then tryMatch(2, undefined) empareja P2 y P5 (mismo tier+gameType instant)
    And P3 y P4 se emparejan con tryMatch(3, Pong)
    And P1 permanece en TIER_1 esperando (sin par)

  Scenario: Grace period + matches concurrentes
    Given P1 en cola TIER_1, P2 en cola TIER_1, P3 desconectado (grace period de TIER_3)
    When tryMatch(1, undefined) empareja P1 y P2
    And P4 se une a TIER_1
    Then P3 puede reconectar a TIER_3 y restaurar su posición original (si está en grace)
    And P4 obtiene position=1 en TIER_1 (P1 y P2 ya emparejados)
```

---

## Summary

| Capability | Scenarios | Domain |
|------------|-----------|--------|
| C1: Add Player (Queue Ops) | 28 | MatchmakingQueue + RedisMatchmakingQueue |
| C2: FIFO Matching (tryMatch) | 14 | MatchmakingQueue + RedisMatchmakingQueue |
| C3: Grace Period / Reconnection | 16 | MatchmakingQueue + RedisMatchmakingQueue |
| C4: Multi-worker Coordination | 10 | RedisMatchmakingQueue (ioredis-mock) |
| C5: Timeouts | 14 | queue-timeout.ts (in-memory) |
| C6: Cross-tier (tryMatchTiered) | 8 | NEW SEAM — IMatchmakingQueue |
| WT-A: waitingTime | 2 | NEW FIELD — queue:position_update |
| DEV-A-D: Documented Deviations | 4 | Out of scope items |
| INT-A-B: Full Integration Workflows | 2 | Full end-to-end |
| **TOTAL** | **98** | **5 domains + 2 new seams** |

### Files to implement (apply phase):
- `specs/features/matchmaking/queue-ops.feature` — C1 scenarios
- `specs/features/matchmaking/fifo-matching.feature` — C2 scenarios
- `specs/features/matchmaking/grace-period.feature` — C3 scenarios
- `specs/features/matchmaking/multi-worker.feature` — C4 scenarios
- `specs/features/matchmaking/timeouts.feature` — C5 + C6 scenarios
- `specs/step-definitions/matchmaking/matchmaking-c1.ts` — C1 steps
- `specs/step-definitions/matchmaking/matchmaking-c2.ts` — C2 steps
- `specs/step-definitions/matchmaking/matchmaking-c3.ts` — C3 steps
- `specs/step-definitions/matchmaking/matchmaking-c4.ts` — C4 steps
- `specs/step-definitions/matchmaking/matchmaking-c5.ts` — C5 steps
- `specs/step-definitions/matchmaking/matchmaking-c6.ts` — C6 + INTEGRATION steps
- `apps/worker/src/matchmaking/interfaces.ts` (NEW: tryMatchTiered in IMatchmakingQueue)
- `apps/worker/src/matchmaking/queue.ts` (tryMatchTiered)
- `apps/worker/src/matchmaking/redis-queue.ts` (tryMatchTiered)
- `specs/support/waitingTime-helpers.ts` — waitingTime calculation helpers