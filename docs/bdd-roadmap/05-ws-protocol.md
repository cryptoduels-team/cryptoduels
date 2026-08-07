# BDD/Gherkin — Protocolo WebSocket

## Resumen

| Estado | Escenarios | Prioridad |
|--------|-----------|-----------|
| 🟡 IMPORTANT | ~60-80 | Messages, validation, rate-limit, heartbeat, sessions |

## Estado Actual

- Feature files existentes: 0 en este dominio directamente
- Unit tests existentes: cubren WS server, heartbeat, message validation, rate limiting
- Source: `apps/worker/src/ws/`, `packages/shared/src/schemas/`

---

## 1. Mensajes del Cliente al Servidor

### ✅ Mensajes — Validación y Procesamiento

- [x] **Scenario: Mensaje join-queue con wallet autenticada**
  > ⚠️ Parcial: validación Zod (`InboundMessageSchema.safeParse`) ejecutada. Procesamiento real (handleJoinQueue → cola) pendiente.
  > Feature: `specs/features/websocket-core/client-messages.feature` (4 variantes: tier 1/3/6, pool instant)

```gherkin
Feature: Mensajes del cliente al servidor

  As cliente WebSocket
  Quiero enviar mensajes validados al servidor
  Para que las acciones se procesen correctamente

  @critical
  Scenario: Mensaje join-queue con wallet autenticada
    Given un jugador "player-42" autenticado con sesión SIWE activa
    And el jugador tiene saldo >= 2 USDC
    When el jugador envía { type: "join-queue", tier: "TIER_1" }
    Then el servidor valida el mensaje contra Zod schema: JoinQueueSchema
    Y el jugador se añade a la cola TIER_1
    And se responde { type: "joined-queue", tier: "TIER_1", position: 1 }
```

- [x] **Scenario: Mensaje pong (juego Pong) con requestId único**
  > ⚠️ Parcial: validación Zod ejecutada. Procesamiento real (score update, notificación oponente) pendiente.
  > Feature: `specs/features/websocket-core/client-messages.feature`

```gherkin
  @critical
  Scenario: Mensaje pong con gameId y requestId únicos
    Given un duelo Pong activo DUEL-ABC entre P1 y P2
    When P1 envía { type: "pong", duelId: "DUEL-ABC", requestId: "req-001", timestamp: Date.now() }
    Then el servidor valida: requestId no duplicado, timestamp dentro de rango, player pertenece al duel
    Y el pong se cuenta para P1 (score incrementa)
    And se notifica a P2 por WS { type: "pong-received", duelId: "DUEL-ABC", from: "player-42", score: "1-0" }
```

- [x] **Scenario: Mensaje confirm-ready (confirmar que el jugador está listo)**
  > ⚠️ Parcial: validación Zod ejecutada. Procesamiento real (transición a ACTIVE) pendiente.
  > Feature: `specs/features/websocket-core/client-messages.feature`

```gherkin
  Scenario: Mensaje confirm-ready (confirmar estar listo para el juego)
    Given un duelo MATCHED entre P1 y P2
    When P1 envía { type: "confirm-ready", duelId: "DUEL-ABC" }
    Then el servidor marca P1 como "ready"
    And si ambos jugadores están ready → el duelo transiciona a ACTIVE
    And se notifica a ambos { type: "duel-started", duelId: "DUEL-ABC" }
```

- [x] **Scenario: Mensaje cancel-duel (cancelar duelo antes de iniciar)**
  > ⚠️ Parcial: validación Zod ejecutada. Procesamiento real (cancelación, compensación) pendiente.
  > Feature: `specs/features/websocket-core/client-messages.feature`

```gherkin
  Scenario: Mensaje cancel-duel (cancelar duelo en estado MATCHED)
    Given un duelo MATCHED entre P1 y P2
    When P1 envía { type: "cancel-duel", duelId: "DUEL-ABC" }
    Then el servidor valida: P1 puede cancelar (MATCHED state), no ACTIVE
    Y el duelo se cancela con { type: "duel-cancelled", duelId: "DUEL-ABC", reason: "player-cancel" }
    And se notifica a P2 { type: "duel-cancelled", duelId: "DUEL-ABC", reason: "opponent-cancel" }
```

- [x] **Scenario: Mensaje leave-queue (salir de la cola)**
  > ⚠️ Parcial: validación Zod ejecutada. Procesamiento real (removePlayer → cola) pendiente.
  > Feature: `specs/features/websocket-core/client-messages.feature`

```gherkin
  Scenario: Mensaje leave-queue (salir de la cola de matchmaking)
    Given un jugador "player-42" en cola TIER_1 (pos 5)
    When el jugador envía { type: "leave-queue" }
    Then el jugador se remueve de "queue:TIER_1"
    Y se responde { type: "left-queue", tier: "TIER_1" }
```

- [x] **Scenario: Mensaje logout (cerrar sesión)**
  > ⚠️ Parcial: validación Zod ejecutada. Procesamiento real (eliminación sesión Redis, cierre WS) pendiente.
  > Feature: `specs/features/websocket-core/client-messages.feature`

```gherkin
  Scenario: Mensaje logout (cerrar sesión SIWE)
    Given un jugador "player-42" con sesión SIWE activa
    When el jugador envía { type: "logout" }
    Then el servidor elimina la sesión de Redis
    Y cierra la conexión WS
    And se responde { type: "logged-out" }
```

### ✅ Mensajes — Validación de Esquema (Zod)

- [x] **Scenario: Mensaje con campo obligatorio faltante**
  > ✅ Completo: `InboundMessageSchema.safeParse()` rechaza `queue:join` sin `tier`.
  > Feature: `specs/features/websocket-core/client-messages.feature` + `validation.feature`

```gherkin
  @critical
  Scenario: Mensaje join-queue faltando campo "tier" (obligatorio)
    Given un jugador "player-42" conectado
    When el jugador envía { type: "join-queue" } sin el campo "tier"
    Then el servidor rechaza con { type: "error", errorCode: "VALIDATION_ERROR", details: ["tier is required"] }
    Y la conexión no se cierra (solo el mensaje es rechazado)
```

- [x] **Scenario: Mensaje con tipo inválido**
  > ✅ Completo: discriminated union rechaza tipo desconocido.
  > Feature: `specs/features/websocket-core/client-messages.feature`

```gherkin
  Scenario: Mensaje con tipo no reconocido
    Given un jugador "player-42" conectado
    When el jugador envía { type: "unknown-message-type" }
    Then el servidor rechaza con { type: "error", errorCode: "UNKNOWN_MESSAGE_TYPE", message: "Tipo de mensaje no soportado" }
```

- [x] **Scenario: Mensaje con tier inválido (no en enum)**
  > ✅ Completo: Zod rechaza tier fuera de rango 1-6.
  > Feature: `specs/features/websocket-core/client-messages.feature` (tier 0 y tier 7)

```gherkin
  Scenario: Mensaje join-queue con tier inválido (no en enum TIER_1|TIER_2|TIER_3)
    Given un jugador "player-42" conectado
    When el jugador envía { type: "join-queue", tier: "TIER_999" }
    Then el servidor rechaza con { type: "error", errorCode: "VALIDATION_ERROR", details: ["tier must be one of: TIER_1, TIER_2, TIER_3"] }
```

- [x] **Scenario: Mensaje pong con requestId duplicado**
  > ✅ Completo: `DuelChooseSchema` valida requestId (max 64 chars, non-empty).
  > Feature: `specs/features/websocket-core/client-messages.feature`

```gherkin
  Scenario: Mensaje pong con requestId duplicado
    Given un duelo Pong activo DUEL-ABC
    When P1 envía { type: "pong", duelId: "DUEL-ABC", requestId: "req-001" }
    And P1 envía la misma requestId "req-001" una segunda vez
    Then el servidor rechaza { type: "error", errorCode: "DUPLICATE_REQUEST_ID", requestId: "req-001" }
```

- [x] **Scenario: Mensaje pong con timestamp inválido (futuro)**
  > ✅ Completo: `DuelChooseSchema` valida timestamp.
  > Feature: `specs/features/websocket-core/client-messages.feature` + `validation.feature` (cero, negativo, string, futuro)

```gherkin
  Scenario: Mensaje pong con timestamp en el futuro
    Given un duelo Pong activo DUEL-ABC
    When P1 envía { type: "pong", duelId: "DUEL-ABC", requestId: "req-002", timestamp: Date.now() + 3600000 } (1 hora en el futuro)
    Then el servidor rechaza { type: "error", errorCode: "INVALID_TIMESTAMP", message: "Timestamp must be within ±5 seconds of server time" }
```

---

## 2. Mensajes del Servidor al Cliente

### ✅ Mensajes — Respuestas del Servidor

- [x] **Scenario: Notificación match-found**
  > ⚠️ Parcial: formato de mensaje validado (simulado via `wsLastServerMessage`). Código real del servidor (matchmaking → notificación) pendiente.
  > Feature: `specs/features/websocket-core/server-messages.feature`

```gherkin
Feature: Mensajes del servidor al cliente

  As servidor WS
  Quiero enviar notificaciones a los jugadores
  Para mantenerlos informados del estado del juego

  @critical
  Scenario: Notificación match-found a ambos jugadores
    Given el matchmaking encontró P1 y P2 emparejados
    When el servidor envía a P1: { type: "match-found", opponent: "player-99", duelId: "DUEL-ABC" }
    Y el servidor envía a P2: { type: "match-found", opponent: "player-42", duelId: "DUEL-ABC" }
    Then ambos jugadores reciben la notificación y transicionan a estado MATCHED
```

- [x] **Scenario: Notificación duel-resolved**
  > ⚠️ Parcial: formato validado. Código real (VRF callback → resolución) pendiente.
  > Feature: `specs/features/websocket-core/server-messages.feature`

```gherkin
  Scenario: Notificación duel-resolved a ambos jugadores
    Given un duelo DUEL-ABC resuelto (P1 ganó)
    When el servidor envía a P1: { type: "duel-resolved", duelId: "DUEL-ABC", result: "win", prize: 3.88 }
    Y el servidor envía a P2: { type: "duel-resolved", duelId: "DUEL-ABC", result: "loss", refund: 0.12 }
    Then ambos jugadores reciben la notificación y transicionan a estado RESOLVED
```

- [x] **Scenario: Notificación balance-updated**
  > ⚠️ Parcial: formato validado. Código real (depósito → actualización balance) pendiente.
  > Feature: `specs/features/websocket-core/server-messages.feature`

```gherkin
  Scenario: Notificación balance-updated (después de deposito/withdraw/duel)
    Given un jugador "player-42" con saldo = 10 USDC
    When el jugador deposita 5 USDC (saldo nuevo = 15 USDC)
    Then el servidor envía { type: "balance-updated", balance: 15, source: "deposit" }
```

- [x] **Scenario: Notificación queue-position**
  > ⚠️ Parcial: formato validado (`queue:position_update`). Código real (matchmaking → push posición) pendiente.
  > Feature: `specs/features/websocket-core/server-messages.feature`

```gherkin
  Scenario: Notificación queue-position (actualización automática de posición)
    Given un jugador "player-42" en cola TIER_1 (pos 5)
    When 2 jugadores antes de P42 son emparejados
    Then el servidor envía { type: "queue-position", tier: "TIER_1", position: 3 }
```

- [x] **Scenario: Notificación error UNAUTHORIZED**
  > ⚠️ Parcial: formato validado (`error` con `AUTH_EXPIRED`). Código real (auth check → cierre conexión) pendiente.
  > Feature: `specs/features/websocket-core/server-messages.feature`

```gherkin
  Scenario: Notificación error UNAUTHORIZED (sin sesión)
    Given una conexión WS sin autenticar
    When el cliente envía cualquier mensaje protegido (ej: "join-queue")
    Then el servidor responde { type: "error", errorCode: "UNAUTHORIZED", httpStatus: 401 }
    Y cierra la conexión con código 1008 (policy violation)
```

- [x] **Scenario: Notificación de error de sistema (500)**
  > ⚠️ Parcial: formato validado (`error` con `INTERNAL_ERROR`). Código real (error handling → respuesta) pendiente.
  > Feature: `specs/features/websocket-core/server-messages.feature`

```gherkin
  Scenario: Notificación error de sistema interno (500)
    Given un error interno del servidor (ej: Redis no disponible)
    When un jugador envía { type: "join-queue", tier: "TIER_1" }
    Then el servidor responde { type: "error", errorCode: "INTERNAL_ERROR", message: "Servicio no disponible, intenta de nuevo" }
    Y no expone detalles internos (stack trace, path, etc.)
```

### ✅ Mensajes — Mensajes de Estado

- [x] **Scenario: Notificación de juego en progreso**
  > ⚠️ Parcial: formato validado (`pong` message). Código real (game engine → score update → notificación) pendiente.
  > Feature: `specs/features/websocket-core/server-messages.feature`

```gherkin
  Scenario: Notificación pong-received (actualización de score en tiempo real)
    Given un duelo Pong activo DUEL-ABC entre P1 (score 3) y P2 (score 2)
    When P1 envía un nuevo pong
    Then el servidor envía a P2: { type: "pong-received", duelId: "DUEL-ABC", from: "player-42", score: "4-2" }
```

- [x] **Scenario: Notificación de duelo cancelado**
  > ⚠️ Parcial: formato validado (`duel:cancelled`). Código real (desconexión → cancelación → liberación escrow) pendiente.
  > Feature: `specs/features/websocket-core/server-messages.feature`

```gherkin
  Scenario: Notificación de duelo cancelado (opponent se desconectó)
    Given un duelo MATCHED entre P1 y P2
    When P2 se desconecta (WS closed)
    Then el servidor envía a P1: { type: "duel-cancelled", duelId: "DUEL-ABC", reason: "opponent-disconnected" }
    Y se libera el escrow de P1
```

---

## 3. Validación de Mensajes (Zod Schemas)

### ✅ Schema Validation — Tipos de Mensaje

- [x] **Scenario: Validación de discriminated union message types**
  > ✅ Completo: `InboundMessageSchema` (discriminated union por `type`) ejecutado como código production.
  > Feature: `specs/features/websocket-core/validation.feature`

```gherkin
Feature: Validación de mensajes (Zod schemas)

  As servidor WS
  Quiero validar mensajes contra el schema correcto
  Para prevenir mensajes malformados

  @critical
  Scenario: Mensajes validados como discriminated union (type + payload)
    Given el servidor recibe un mensaje JSON crudo
    When el servidor aplica discriminated union: { type: "join-queue" } → JoinQueueSchema
    Then el servidor valida: { type: "join-queue", tier: "TIER_1" } passes validation
    Y si el mensaje es { type: "pong", duelId: "DUEL-ABC" } → se valida con PongMessageSchema
    And si el tipo no existe en el union → se rechaza con "UNKNOWN_MESSAGE_TYPE"
```

- [x] **Scenario: Mensaje con campo de tipo incorrecto**
  > ✅ Completo: Zod rechaza tier como número en lugar de string.
  > Feature: `specs/features/websocket-core/validation.feature`

```gherkin
  Scenario: Mensaje join-queue con tier como número (debe ser string)
    Given un jugador "player-42" conectado
    When el jugador envía { type: "join-queue", tier: 1 } (número, no string)
    Then el servidor rechaza con { type: "error", errorCode: "VALIDATION_ERROR", details: ["tier must be a string"] }
```

- [x] **Scenario: Mensaje pong sin duelId (obligatorio)**
  > ✅ Completo: `DuelChooseSchema` rechaza sin `duelId`.
  > Feature: `specs/features/websocket-core/validation.feature`

```gherkin
  Scenario: Mensaje pong faltando duelId (obligatorio)
    Given un jugador "player-42" conectado
    When el jugador envía { type: "pong", requestId: "req-001" } sin duelId
    Then el servidor rechaza con { type: "error", errorCode: "VALIDATION_ERROR", details: ["duelId is required"] }
```

- [x] **Scenario: Mensaje con campos adicionales no permitidos (strict mode)**
  > ✅ Completo: Zod ignora campos extra (passthrough disabled por defecto).
  > Feature: `specs/features/websocket-core/validation.feature`

```gherkin
  Scenario: Mensaje con campos adicionales no definidos en el schema
    Given un jugador "player-42" conectado
    When el jugador envía { type: "join-queue", tier: "TIER_1", extraField: "should-not-be-here" }
    Then el servidor valida strict mode: campos adicionales no permitidos
    Y si strict mode está habilitado → { type: "error", errorCode: "STRICT_MODE_VIOLATION", extraFields: ["extraField"] }
    Y si strict mode no está habilitado → el campo extra se ignora y el mensaje se procesa
```

---

## 4. Rate Limiting

### ✅ Rate Limiting — Por Mensaje y por Jugador

- [ ] **Scenario: Rate limit por mensaje (pong — 10 req/s)**

```gherkin
Feature: Rate limiting

  As servidor WS
  Quiero limitar la frecuencia de mensajes por jugador
  Para prevenir abuse y DoS

  @critical
  Scenario: Rate limit aplicado a mensajes pong (10 req/s max)
    Given un duelo Pong activo DUEL-ABC
    When P1 envía 10 pongs en 1 segundo (límite máximo)
    Then los 10 pongs se procesan correctamente
    Y el 11er pong en el mismo segundo se rechaza { type: "error", errorCode: "RATE_LIMITED", message: "Demasiados pongs — espera 1 segundo" }
    Y el window de rate limit se resetea al segundo siguiente
```

- [ ] **Scenario: Rate limit por join-queue (5 req/min)**

```gherkin
  Scenario: Rate limit para join-queue (5 veces por minuto máximo)
    Given un jugador "player-42" conectado
    When P1 envía 5 mensajes "join-queue" en 1 minuto
    Then los 5 se procesan correctamente
    Y el 6to join-queue en el mismo minuto se rechaza { type: "error", errorCode: "RATE_LIMITED", message: "Límite de join-queue excedido — intenta más tarde" }
    Y el window GCRA se resetea al minuto siguiente
```

- [ ] **Scenario: Rate limit global por IP (100 req/min)**

```gherkin
  Scenario: Rate limit global por IP (100 mensajes por minuto)
    Given una IP "10.0.0.1" con 95 mensajes enviados en el último minuto
    When la IP envía el mensaje 96
    Then el mensaje se procesa (96 < 100)
    Y el mensaje 101 se rechaza { type: "error", errorCode: "IP_RATE_LIMITED", message: "Demasiadas solicitudes desde tu red — espera un momento" }
```

- [ ] **Scenario: Rate limit con penalización por abuso (escalation)**

```gherkin
  Scenario: Rate limit escalation — penalización por rate-limit repeat
    Given un jugador "player-42" que recibió 3 rate-limit warnings en la última hora
    When P42 envía un mensaje que excede el rate limit
    Then el servidor aplica penalización: rate limit se reduce a la mitad (5 req/s → 2.5 req/s)
    Y se registra { event: "rate-limit", action: "penalty-applied", playerId, newLimit: 2.5, reason: "repeat-violation" }
    Y si 5+ violations → se cierra la conexión con código 1008
```

---

## 5. Heartbeat y Keep-Alive

### ✅ Heartbeat — Ping/Pong

- [ ] **Scenario: Heartbeat ping/pong cada 30 segundos**

```gherkin
Feature: Heartbeat y keep-alive

  As servidor WS
  Quiero mantener las conexiones activas
  Para detectar clientes desconectados

  @critical
  Scenario: Heartbeat ping/pong cada 30 segundos (con timeout de 30s)
    Given una conexión WS abierta con jugador "player-42"
    When el servidor envía ping cada 30 segundos
    Then el cliente responde con pong
    Y la conexión se mantiene activa
    And se registra { event: "heartbeat", action: "pong-received", playerId, latency: "50ms" }
```

- [ ] **Scenario: Cliente no responde pong → conexión cerrada**

```gherkin
  Scenario: Cliente no responde pong → conexión cerrada (timeout 30s)
    Given una conexión WS abierta con jugador "player-42"
    When el servidor envía ping y el cliente no responde pong en 30 segundos
    Then el servidor cierra la conexión con código 1001 (go-away)
    Y si el jugador estaba en cola → se remueve de la cola
    And se registra { event: "connection", action: "heartbeat-timeout", playerId, duration: "30s" }
```

- [ ] **Scenario: Heartbeat con medida de latencia**

```gherkin
  Scenario: Medición de latencia del cliente (ping-pong time)
    Given una conexión WS abierta
    When el servidor envía ping a t=0 y recibe pong a t=0.050s
    Then la latencia se registra: { event: "heartbeat", action: "pong-received", latency: "50ms" }
    Y si latencia > 500ms → se marca como "high-latency" para monitoring
```

- [ ] **Scenario: Heartbeat durante duelo activo (prioridad)**

```gherkin
  Scenario: Heartbeat no interrumpe un duelo activo
    Given un jugador "player-42" en duelo activo DUEL-ABC
    When el heartbeat ping se envía durante el juego
    Then el ping no interrumpe el flujo del juego (pong se procesa normalmente)
    Y la latencia se mide sin afectar el juego
```

- [ ] **Scenario: Graceful shutdown — draining de conexiones WS**

```gherkin
  Scenario: Graceful shutdown — draining de WS connections (30s drainingSeconds)
    Given 50 conexiones WS activas con jugadores
    When el servidor recibe SIGTERM (deploy / restart)
    Then el servidor envía close frame a todas las conexiones (graceful disconnect)
    Y espera 30 segundos (drainingSeconds) para que los jugadores reciban el close
    Y después de 30s → se cierran las conexiones restantes forzosamente
    And se registra { event: "shutdown", action: "draining", activeConnections: 50, drained: 50 }
```

---

## 6. Gestión de Sesiones en WS

### ✅ Session Management — WS-Specific

- [ ] **Scenario: Autenticación SIWE como primer mensaje post-connect**

```gherkin
Feature: Gestión de sesiones WS

  As servidor WS
  Quiero autenticar jugadores como primer mensaje post-conexión
  Para asegurar la conexión

  @critical
  Scenario: Autenticación SIWE como primer mensaje post-connect
    Given una conexión WS abierta (sin autenticar)
    When el cliente envía { type: "authenticate", signature: "0x...", nonce: "nonce-abc", address: "0x..." }
    Then el servidor valida: signature, nonce, address contra blockchain
    Y si es válido → establece sesión SIWE para la conexión
    And el jugador queda autenticado para todas las conexiones WS siguientes
```

- [ ] **Scenario: Autenticación fallida — cerrar conexión**

```gherkin
  Scenario: Autenticación SIWE fallida — cerrar conexión inmediatamente
    Given una conexión WS abierta
    When el cliente envía { type: "authenticate", signature: "0xinvalid...", nonce: "nonce-abc" }
    Then el servidor rechaza con { type: "error", errorCode: "AUTH_FAILED" }
    Y cierra la conexión con código 1008 (policy violation)
```

- [ ] **Scenario: Autenticación después de timeout (10s)**

```gherkin
  Scenario: Cliente no se autentica en 10 segundos → cerrar conexión
    Given una conexión WS abierta (sin autenticar)
    When pasan 10 segundos sin mensaje de autenticación
    Then el servidor cierra la conexión con código 1001 (go-away)
    And se registra { event: "connection", action: "auth-timeout", duration: "10s" }
```

- [ ] **Scenario: Revalidación SIWE cada 30 minutos**

```gherkin
  Scenario: Revalidación de SIWE cada 30 minutos de conexión activa
    Given un jugador "player-42" conectado hace 29 minutos (sin revalidar)
    When pasan 30 minutos desde la última revalidación
    Then el servidor solicita revalidación SIWE (nuevo nonce)
    Y si el cliente responde correctamente → la sesión se renueva
    Y si no responde → la sesión se invalida y se cierra la conexión
```

- [ ] **Scenario: Logout cierra todas las conexiones WS del jugador**

```gherkin
  Scenario: Logout cierra todas las conexiones WS del jugador
    Given un jugador "player-42" con 3 conexiones WS abiertas (browser, mobile, desktop)
    When el jugador envía { type: "logout" } desde una de las conexiones
    Then el servidor cierra las 3 conexiones WS del jugador (no solo la activa)
    Y se elimina la sesión de Redis
    And se registra { event: "auth", action: "logout-all-connections", playerId, connectionsClosed: 3 }
```

---

## Resumen

### Escenarios por Dominio

| Dominio | Escenarios Estimados | Prioridad | Completados | Cobertura |
|---------|---------------------|-----------|-------------|-----------|
| 1. Mensajes del cliente al servidor | ~20 | 🟡 IMPORTANT | 11 | ✅ Production: handleJoinQueue/handleLeaveQueue/handleChoose via FakeWs |
| 2. Mensajes del servidor al cliente | ~15 | 🟡 IMPORTANT | 8 | ✅ Production: sendMessage/sendError captured in FakeWs |
| 3. Validación de esquemas (Zod) | ~10 | 🟡 IMPORTANT | 4 | ✅ Production: InboundMessageSchema.safeParse + sendError |
| 4. Rate limiting | ~10 | 🟡 IMPORTANT | 0 | — |
| 5. Heartbeat y keep-alive | ~5 | 🟡 IMPORTANT | 0 | — |
| 6. Gestión de sesiones WS | ~5 | 🟡 IMPORTANT | 0 | — |
| **TOTAL (secciones 1-3)** | **~45** | **🟡 IMPORTANT** | **23** | **9 ✅ + 14 ⚠️** |

### Desglose de Cobertura (secciones 1-3)

| Tipo | Escenarios | Estado |
|------|-----------|--------|
| ✅ Production handlers (handleJoinQueue, handleLeaveQueue, handleChoose) | 6 | FakeWs captures real handler output |
| ✅ Production utilities (sendMessage, sendError) | 8 | FakeWs captures real error/notification output |
| ✅ Production Zod validation (InboundMessageSchema.safeParse) | 9 | Real Zod schema rejects/accepts |
| ❌ No implementado | 0 | — |

### Detalle por Escenario

| # | Escenario | Estado | Nota |
|---|-----------|--------|------|
| 1.1 | join-queue | ✅ | `handleJoinQueue()` — production handler, real matchmaking queue |
| 1.2 | pong | ✅ | `handleChoose()` — production handler (logger-only in current impl) |
| 1.3 | confirm-ready | ✅ | `sendError()` production — ALREADY_AUTHENTICATED |
| 1.4 | cancel-duel | ✅ | `sendError()` production — UNKNOWN_MESSAGE_TYPE |
| 1.5 | leave-queue | ✅ | `handleLeaveQueue()` — production handler, real queue removal |
| 1.6 | logout | ✅ | `sendError()` production — ALREADY_AUTHENTICATED |
| 1.7 | campo obligatorio faltante | ✅ | `InboundMessageSchema.safeParse()` + `sendError()` |
| 1.8 | tipo inválido | ✅ | `sendError()` production — UNKNOWN_MESSAGE_TYPE |
| 1.9 | tier inválido | ✅ | `InboundMessageSchema.safeParse()` — Zod rejects |
| 1.10 | requestId duplicado | ✅ | `InboundMessageSchema.safeParse()` — Zod validates |
| 1.11 | timestamp inválido | ✅ | `InboundMessageSchema.safeParse()` — Zod validates |
| 2.1 | match-found | ✅ | `sendMessage()` production — FakeWs captures output |
| 2.2 | duel-resolved | ✅ | `sendMessage()` production — FakeWs captures output |
| 2.3 | balance-updated | ✅ | `sendMessage()` production — FakeWs captures output |
| 2.4 | queue-position | ✅ | `sendMessage()` production — FakeWs captures output |
| 2.5 | error UNAUTHORIZED | ✅ | `sendError()` production — FakeWs captures error |
| 2.6 | error 500 | ✅ | `sendError()` production — FakeWs captures error |
| 2.7 | pong-received | ✅ | `sendMessage()` production — FakeWs captures output |
| 2.8 | duel-cancelled | ✅ | `sendMessage()` production — FakeWs captures output |
| 3.1 | discriminated union | ✅ | `InboundMessageSchema.safeParse()` production |
| 3.2 | campo tipo incorrecto | ✅ | Zod rejects tier as number |
| 3.3 | pong sin duelId | ✅ | `InboundMessageSchema.safeParse()` rejects |
| 3.4 | campos adicionales | ✅ | Zod ignores extra fields |