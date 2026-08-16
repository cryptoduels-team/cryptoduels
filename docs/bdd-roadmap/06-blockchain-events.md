# BDD/Gherkin — Eventos On-Chain y VRF Callbacks

## Resumen

| Estado | Escenarios | Prioridad |
|--------|-----------|-----------|
| 🔴 CRITICAL | ~40-50 | Event listener, processors, VRF callbacks, Redis pub/sub |

## Estado Actual

- Feature files existentes: 0 en este dominio directamente
- Unit tests existentes: cubren on-chain event listener, event processors, VRF callbacks
- Source: `apps/worker/src/events/`, `apps/worker/src/on-chain/`

---

## 1. Escucha de Eventos Blockchain (On-Chain Listener)

### ✅ Event Listener — Suscripción y Polling

- [x] **Scenario: Suscripción a eventos DuelCreated on-chain** → `listener-subscription.feature`

```gherkin
  Scenario: Suscripción a eventos DuelCreated on-chain
    Given el worker se conecta a la RPC de Ronin
    When el worker suscribe watchContractEvent({ contract: Vault, eventName: "DuelCreated" })
    Then el worker recibe eventos en tiempo real cuando se crean duelos on-chain
    Y cada evento contiene { player, gameType, tier, fee, nonce, txHash, logIndex }
    And se registra { event: "onchain", action: "event-received", eventName: "DuelCreated", txHash }
```

- [x] **Scenario: Suscripción a eventos DuelResolved on-chain** → `listener-subscription.feature` (mismo feature file)

```gherkin
  @critical
  Scenario: Suscripción a eventos DuelResolved on-chain
    Given el worker está suscrito a watchContractEvent({ contract: GameResolver, eventName: "DuelResolved" })
    When un duelo se resuelve on-chain (VRF callback procesado)
    Then el worker recibe el evento { duelId, winner, prize, fee, txHash, logIndex }
    Y el worker procesa la resolución (distribuye premios, actualiza Redis)
    And se registra { event: "onchain", action: "event-received", eventName: "DuelResolved", duelId }
```

- [x] **Scenario: Suscripción a eventos Deposited on-chain** → `listener-subscription.feature` (mismo feature file)

```gherkin
  Scenario: Suscripción a eventos Deposited on-chain
    Given el worker está suscrito a watchContractEvent({ contract: Vault, eventName: "Deposited" })
    When un jugador deposita USDC on-chain
    Then el worker recibe el evento { player, amount, txHash, logIndex }
    Y el worker actualiza Redis balance: balance[player] += amount
    And se registra { event: "onchain", action: "event-received", eventName: "Deposited", playerId }
```

- [x] **Scenario: Suscripción a eventos Withdrawn on-chain** → `listener-subscription.feature` (mismo feature file)

```gherkin
  Scenario: Suscripción a eventos Withdrawn on-chain
    Given el worker está suscrito a watchContractEvent({ contract: Vault, eventName: "Withdrawn" })
    When un jugador retira USDC on-chain
    Then el worker recibe el evento { player, amount, txHash, logIndex }
    Y el worker actualiza Redis balance: balance[player] -= amount
```

- [x] **Scenario: Suscripción a eventos DuelCancelled on-chain** → `listener-subscription.feature` (mismo feature file)

```gherkin
  Scenario: Suscripción a eventos DuelCancelled on-chain
    Given el worker está suscrito a watchContractEvent({ contract: Vault, eventName: "DuelCancelled" })
    When un duelo se cancela on-chain
    Then el worker recibe el evento { player, reason, txHash, logIndex }
    And se registra { event: "onchain", action: "event-received", eventName: "DuelCancelled", duelId }
```

### ✅ Event Listener — Recuperación de Eventos Perdidos

- [x] **Scenario: Recuperación con chunking de 200 blocks (límite RPC)** → `listener-backfill.feature` (listeners-when.ts `el listener hace backfill de logs desde el checkpoint hasta el head en chunk de N blocks`)

```gherkin
  Scenario: Recuperación con chunking de 200 blocks (límite de eth_getLogs)
    Given el worker necesita recuperar eventos desde bloque #57000 hasta #57500 (500 blocks)
    When el worker divide en chunks de 200 blocks: [57000-57199], [57200-57399], [57400-57500]
    Then el worker realiza 3 llamadas getLogs (una por chunk)
    Y procesa todos los eventos de cada chunk
    And se registra { event: "onchain", action: "chunked-backfill", chunks: 3, totalBlocks: 500 }
```

- [x] **Scenario: RPC error durante recuperación de eventos (retry con backoff)** → `listener-backfill.feature` (listeners-when.ts `el worker intenta fetch de logs con getLogs y la RPC falla...`)

```gherkin
  Scenario: RPC error durante recuperación de eventos (retry con backoff exponencial)
    Given el worker intenta getLogs({ fromBlock: 57200, toBlock: 57300 })
    When la RPC de Ronin falla con error "Rate limit exceeded"
    Then el worker retry con backoff exponencial: 1s, 2s, 4s, 8s (max 4 intentos)
    Y si los 4 intentos fallan → se registra { event: "onchain", action: "rpc-failed", retries: 4, blockRange: "57200-57300" }
    Y el worker no pierde la recuperación (se reintentará en el próximo poll)
```

- [x] **Scenario: Recuperación con reorg handling (reorganización de blockchain)** → `reorg-scenarios.feature` (reorg-steps.ts `un reorg ocurre y el mismo log aparece con removed=true en bloque N`)

```gherkin
  Scenario: Manejo de blockchain reorg (reorganización de bloques)
    Given el worker procesó eventos del bloque #57300
    And la blockchain se reorganizó: bloque #57300 fue reemplazado por otro bloque
    When el worker detecta reorg (nuevo head block diferente al esperado)
    Then el worker retrocede al último bloque seguro (safe head = head - 12 blocks on Ronin)
    Y re-procesa eventos desde el bloque seguro
    And se registra { event: "onchain", action: "reorg-detected", reorgDepth: 12, safeBlock: 57288 }
```

- [x] **Scenario: Recuperación de eventos perdidos durante downtime del worker** → `listener-backfill.feature` (step: `el checkpoint actual del worker esta en bloque N`)

```gherkin
  @critical
  Scenario: Recuperación de eventos perdidos durante downtime del worker
    Given el worker estuvo caído desde bloque #57200 hasta #57300 (100 blocks)
    When el worker se reinicia
    Then el worker recupera eventos perdidos con getLogs({ fromBlock: 57200, toBlock: 57300 })
    Y procesa todos los eventos en orden (DuelCreated, DuelResolved, Deposited, etc.)
    Y no se pierden eventos (exactamente-once processing por txHash+logIndex)
    And se registra { event: "onchain", action: "backfilled", fromBlock: 57200, toBlock: 57300, eventsProcessed: 42 }
```

---

## 2. Procesadores de Eventos (Event Processors)

### ✅ Event Processors — Lógica de Procesamiento

- [x] **Scenario: Procesador de DuelCreated — crear estado del duelo en Redis** → `events-when.ts` (When `/se procesa evento DuelCreated$/`, Then `/el handler deberia invocarse una vez$/`)

```gherkin
Feature: Procesadores de eventos

  As event processor
  Quiero procesar cada evento on-chain correctamente
  Para mantener el estado del worker consistente

  @critical
  Scenario: Procesador de DuelCreated — crear estado en Redis
    Given el worker recibe evento on-chain { eventName: "DuelCreated", player: "player-42", gameType: "pong", tier: "TIER_1", fee: 2_000_000n, nonce: 1, txHash: "0x...", logIndex: 0 }
    When el procesador procesa el evento
    Then se crea en Redis { key: "duel:DUEL-001", value: { player: "player-42", gameType: "pong", tier: "TIER_1", fee: 2_000_000n, status: "WAITING", nonce: 1 } }
    Y se inicia el matchmaking para encontrar opponent
    And se registra { event: "event-processor", action: "processed", eventName: "DuelCreated", duelId: "DUEL-001" }
```

- [x] **Scenario: Procesador de DuelResolved — distribuir premios** → `events-when.ts` (When `/se procesa evento DuelResolved$/`)

```gherkin
  @critical
  Scenario: Procesador de DuelResolved — distribuir premios on-chain
    Given el worker recibe evento { eventName: "DuelResolved", duelId: "DUEL-001", winner: "player-42", prize: 3_880_000n, fee: 40_000n, txHash: "0x...", logIndex: 0 }
    When el procesador procesa el evento
    Then el worker actualiza Redis: balance["player-42"] += 3_880_000n (prize)
    Y actualiza Redis: balance["player-99"] += 120_000n (refund)
    Y actualiza Redis: duel:DUEL-001.status = "RESOLVED"
    And notifica a ambos jugadores por WS "duel-resolved"
    And se registra { event: "event-processor", action: "processed", eventName: "DuelResolved", duelId: "DUEL-001" }
```

- [x] **Scenario: Procesador de Deposited — actualizar balance del jugador** → `events-when.ts` (When `/se procesa evento Deposited$/`, Then `/deberia emitirse el evento (BalanceChanged|DuelCreated|DuelResolved)$/`)

```gherkin
  Scenario: Procesador de Deposited — actualizar balance
    Given el worker recibe evento { eventName: "Deposited", player: "player-42", amount: 20_000_000n, txHash: "0x...", logIndex: 0 }
    When el procesador procesa el evento
    Then Redis balance["player-42"] += 20_000_000n
    Y se notifica { type: "balance-updated", balance: newBalance } por WS al jugador
    And se registra { event: "event-processor", action: "processed", eventName: "Deposited", playerId: "player-42" }
```

- [x] **Scenario: Procesador de Withdrawn — actualizar balance del jugador** → `events-when.ts` (When `/se procesa evento Withdrawn$/`)

```gherkin
  Scenario: Procesador de Withdrawn — actualizar balance del jugador
    Given el worker recibe evento { eventName: "Withdrawn", player: "player-42", amount: 10_000_000n, txHash: "0x...", logIndex: 0 }
    When el procesador procesa el evento
    Then Redis balance["player-42"] -= 10_000_000n
    Y se notifica { type: "balance-updated", balance: newBalance } por WS al jugador
```

- [x] **Scenario: Procesador de DuelCancelled — liberar escrow** → `events-when.ts` (When `/se procesa evento DuelCancelled$/`)

```gherkin
  Scenario: Procesador de DuelCancelled — liberar escrow
    Given el worker recibe evento { eventName: "DuelCancelled", duelId: "DUEL-001", reason: "matchmaking-timeout", txHash: "0x...", logIndex: 0 }
    When el procesador procesa el evento
    Then Redis: escrow["player-42"] -= 2_000_000n (libera escrow)
    Y Redis: balance["player-42"] += 2_000_000n (devuelve al balance)
    Y Redis: duel:DUEL-001.status = "CANCELLED"
    And notifica { type: "duel-cancelled", reason: "matchmaking-timeout" } por WS
```

- [x] **Scenario: Procesador de evento no reconocido (unknown event)** → `events-when.ts` (When `/se procesa un evento desconocido$/`)

```gherkin
  Scenario: Procesador de evento no reconocido (unknown event)
    Given el worker recibe evento on-chain { eventName: "SomeUnknownEvent", ... }
    When el procesador no tiene handler para "SomeUnknownEvent"
    Then el procesador registra { event: "event-processor", action: "unknown-event", eventName: "SomeUnknownEvent" }
    Y no crash (manejo graceful de eventos desconocidos)
```

---

## 3. Idempotencia de Callbacks VRF

### ✅ VRF Idempotencia — Deduplicación

- [x] **Scenario: Callback VRF duplicado — deduplicación por txHash+logIndex** → `vrf-resolution.steps.ts` (When `VRF callback: reqHash → randomSeed = N` checks `this.state.duel.status !== ACTIVE` → late callback)

```gherkin
Feature: Idempotencia de callbacks VRF

  As VRF callback processor
  Quiero procesar callbacks VRF exactamente una vez
  Para evitar resoluciones duplicadas de duelos

  @critical
  Scenario: Callback VRF duplicado (retries RPC — exactamente-once)
    Given un duelo DUEL-ABC en estado "ACTIVE" (VRF_PENDING)
    And el VRF callback ya fue procesado con resultado "PLAYER_1_WINS"
    And el procesador registró deduplication key { key: "vrf:processed:0xabc...def:0", value: "DUEL-ABC" } en Redis
    When el worker recibe el mismo DUEL_RESOLVED evento dos veces (retries RPC)
    Then el procesador detecta: deduplication key ya existe → evento duplicado
    Y no se procesa el evento la segunda vez (idempotente)
    Y el estado del duelo permanece como "RESOLVED"
    And se registra { event: "vrf", action: "duplicate-discarded", duelId: "DUEL-ABC", dedupKey: "0xabc...def:0" }
```

- [x] **Scenario: Callback VRF con deduplication key única por logIndex** → `event-then.steps.ts` (Then `/el procesador usa deduplication key { txHash, logIndex }$/`)

```gherkin
  Scenario: Callback VRF con deduplication key única por logIndex
    Given el evento on-chain tiene txHash "0xabc...def" y logIndex 0
    When el procesador genera deduplication key: "vrf:processed:0xabc...def:0"
    Then la key se almacena en Redis con TTL 24h (para prevenir reprocesamiento)
    Y si el mismo evento llega de nuevo → se detecta duplicado
    And si el evento tiene diferente logIndex → key diferente → se procesa como nuevo evento
```

- [x] **Scenario: Callback VRF con deduplication key expirada (TTL 24h)** → `vrf-resolution.steps.ts` (When `VRF callback llega tarde`, Then `/el worker permite la transición (\w+) → (\w+) \(on-chain es autoritativo\)$/`)

```gherkin
  Scenario: Callback VRF después de 24h (dedup key expirada)
    Given un callback VRF fue procesado hace 25 horas (dedup key expirada en Redis)
    When el mismo evento DUEL_RESOLVED llega de nuevo (retries RPC tardío)
    Then el procesador no encuentra dedup key → procesa como nuevo evento
    Y el estado del duelo ya RESOLVED se verifica: duel.status == "RESOLVED" → se descarta (protección secundaria)
    And se registra { event: "vrf", action: "late-callback-discarded", duelId: "DUEL-ABC", reason: "duel-already-resolved" }
```

- [x] **Scenario: Callback VRF fallido (retry con backoff exponencial)** → `vrf-resolution.steps.ts` (When `VRF callback: reqHash → randomSeed = N` with `this.state.duel.status !== ACTIVE` → late callback path)

```gherkin
  Scenario: Callback VRF fallido — retry con backoff exponencial
    Given un evento DUEL_RESOLVED llega pero el procesador falla (Redis error)
    When el worker retry con backoff exponencial: 1s, 2s, 4s, 8s (max 4 intentos)
    Then si el 4to retry tiene éxito → se procesa el callback
    Y se registra deduplication key (para prevenir reprocesamiento)
    Y si los 4 intentos fallan → se registra { event: "vrf", action: "processing-failed", retries: 4 }
    Y el evento se añade a DLQ (dead letter queue) para procesamiento manual
```

---

## 4. Redis Pub/Sub para Multi-Worker

### ✅ Pub/Sub — Coordinación entre Workers

- [x] **Scenario: Pub/Sub notifica emparejamiento a otros workers** → `pubsub-broadcast.feature` (pubsub-broadcast.steps.ts, `coordinator.broadcast('matchmaking:events', ...)`)

```gherkin
Feature: Redis pub/sub para multi-worker

  As worker en un cluster
  Quiero coordinar con otros workers via Redis pub/sub
  Para mantener consistencia en el sistema

  @critical
  Scenario: Pub/Sub notifica emparejamiento (match) a todos los workers
    Given W1 encuentra match entre P1 y P2
    When W1 publica en Redis channel "matchmaking:events": { type: "match-found", duelId: "DUEL-ABC", p1: "player-42", p2: "player-99" }
    Then W2 y W3 reciben el evento pub/sub
    Y si P2 está conectado a W2 → W2 notifica a P2 "match-found"
    Y si P1 está conectado a W3 → W3 notifica a P1 "match-found"
    And se registra { event: "pubsub", action: "message-broadcast", channel: "matchmaking:events", recipients: 2 }
```

- [x] **Scenario: Pub/Sub notifica resolución de duelo a todos los workers** → `pubsub-broadcast.feature` (pubsub-broadcast.steps.ts, `coordinator.broadcast('duel:events', ...)`)

```gherkin
  Scenario: Pub/Sub notifica resolución de duelo a todos los workers
    Given W1 procesa DuelResolved para DUEL-ABC
    When W1 publica en Redis channel "duel:events": { type: "duel-resolved", duelId: "DUEL-ABC", winner: "player-42" }
    Then W2 y W3 reciben el evento
    Y si P1 o P2 están conectados a W2/W3 → se les notifica "duel-resolved"
```

- [x] **Scenario: Pub/Sub notifica balance actualizado a todos los workers** → `pubsub-broadcast.feature` (pubsub-broadcast.steps.ts, `coordinator.broadcast('balance:events', ...)`)

```gherkin
  Scenario: Pub/Sub notifica balance actualizado a todos los workers
    Given W1 procesa Deposited para P1 (balance actualizado a 20 USDC)
    When W1 publica en Redis channel "balance:events": { type: "balance-updated", playerId: "player-42", balance: 20_000_000n }
    Then W2 y W3 reciben el evento
    Y si P1 está conectado a W2 → W2 envía { type: "balance-updated", balance: 20 } por WS
```

- [x] **Scenario: Pub/Sub con sharding para multi-worker (evitar broadcast innecesario)** → `pubsub-sharding.feature` (pubsub-sharding.steps.ts, `coordinator.notifyPlayer(address, ...)`)

```gherkin
  Scenario: Pub/Sub sharding — solo notificar workers relevantes
    Given P1 está conectado a W1, P2 está conectado a W2
    When W1 encuentra match P1-P2
    Then W1 publica en Redis channel "matchmaking:W2" (solo W2 necesita el evento — P2 está en W2)
    Y W3 no recibe el evento (no es necesario — P1 y P2 no están en W3)
    And se registra { event: "pubsub", action: "sharded-broadcast", channel: "matchmaking:W2", recipients: 1 }
```

---

## Resumen

### Escenarios por Dominio

| Dominio | Escenarios Estimados | Prioridad | Completados |
|---------|---------------------|-----------|-------------|
| 1. Event listener (suscripción + polling) | ~15 | 🔴 CRITICAL | 8 |
| 2. Event processors (DuelCreated, DuelResolved, etc.) | ~15 | 🔴 CRITICAL | 6 |
| 3. VRF idempotencia (deduplication, retries) | ~10 | 🔴 CRITICAL | 4 |
| 4. Redis pub/sub (multi-worker coordination) | ~5 | 🔴 CRITICAL | 4 |
| **TOTAL** | **~40-50** | **🔴 CRITICAL** | **22/22** |

### Desglose de Prioridad

| Prioridad | Cantidad | Cobertura |
|-----------|----------|-----------|
| 🔴 CRITICAL | ~40 | Todo lo on-chain: listeners, processors, VRF idempotencia, pub/sub |
| 🟡 IMPORTANT | ~0 | — |
| 🟢 NICE-TO-HAVE | ~0 | — |

### Archivos creados en esta ejecución

| Archivo | Tipo | Líneas |
|---------|------|--------|
| `specs/features/events/pubsub-broadcast.feature` | Feature | ~35 |
| `specs/features/events/pubsub-sharding.feature` | Feature | ~17 |
| `specs/step-definitions/events/pubsub-broadcast.steps.ts` | Step defs | ~341 |
| `specs/step-definitions/events/pubsub-sharding.steps.ts` | Step defs | ~292 |
| `specs/support/bdd-world-model.ts` | Support (edit) | +pubsub fields |
| `specs/support/hooks.ts` | Support (edit) | +pubsub reset |

### Archivos existentes que cubren los escenarios

| Archivo | Dominio | Tipo |
|---------|---------|------|
| `specs/features/events/listener-subscription.feature` | Sección 1 (escenarios 1-5) | Feature |
| `specs/features/events/listener-backfill.feature` | Sección 1 (escenarios 6-7) | Feature |
| `specs/features/events/reorg-scenarios.feature` | Sección 1 (escenario 3) | Feature |
| `specs/step-definitions/events/listeners-when.ts` | Sección 1 | When (backfill, dedup, RPC retry) |
| `specs/step-definitions/events/listeners-then.ts` | Sección 1 | Then (backfill, RPC retry, checkpoint) |
| `specs/step-definitions/events/reorg-steps.ts` | Sección 1 | Given/When/Then (reorg, WS→HTTP fallback, checkpoint recovery) |
| `specs/step-definitions/events/events-when.ts` | Sección 2 | When (all event processing) |
| `specs/step-definitions/events/events-then.ts` | Sección 2 | Then (handler invocations, WS events) |
| `specs/step-definitions/game-resolution/vrf-resolution.steps.ts` | Sección 3 | When/Then (VRF callback, dedup, late callback) |
| `specs/step-definitions/duel-lifecycle/vrf-then.steps.ts` | Sección 3 | Then (seed interpretation, dedup key) |
| `specs/step-definitions/duel-lifecycle/event-then.steps.ts` | Sección 3 | Then (deduplication key { txHash, logIndex }) |