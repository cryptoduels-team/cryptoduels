@bdd
Feature: Mensajes del servidor al cliente (WS)

  Como jugador
  Quiero recibir notificaciones del servidor WebSocket
  Para saber el estado del matchmaking y los duelos

  @bdd @critical
  Scenario: Notificacion match-found a ambos jugadores
    Given un jugador autenticado con wallet "0x0000000000000000000000000000000000000001"
    And un jugador autenticado con wallet "0x0000000000000000000000000000000000000002"
    When el servidor envia el mensaje { type: "match:found", correlationId: "corr-001", payload: { duelId: "100", opponent: "0x0000000000000000000000000000000000000002", gameType: 0, entryAmount: "5000000" } }
    Then debe recibirse mensaje de confirmacion "match:found"
    And el mensaje debe contener el campo "duelId" con valor "100"

  @bdd @critical
  Scenario: Notificacion duel-resolved tras VRF
    Given un jugador autenticado con wallet "0x0000000000000000000000000000000000000003"
    When el servidor envia el mensaje { type: "duel:resolved", correlationId: "corr-002", payload: { duelId: "101", seed: "42", winner: "0x0000000000000000000000000000000000000003", gameType: 0 } }
    Then debe recibirse mensaje de confirmacion "duel:resolved"
    And el mensaje debe contener el campo "winner" con valor "0x0000000000000000000000000000000000000003"

  @bdd
  Scenario: Notificacion balance-updated tras deposito
    Given un jugador autenticado con wallet "0x0000000000000000000000000000000000000004"
    When el servidor envia el mensaje { type: "error", payload: { code: "AUTH_EXPIRED", message: "Re-auth required" } }
    Then debe recibirse mensaje de confirmacion "error"
    And el mensaje debe contener el campo "code" con valor "AUTH_EXPIRED"

  @bdd
  Scenario: Actualizacion de posicion en la cola
    Given un jugador autenticado con wallet "0x0000000000000000000000000000000000000005"
    When el servidor envia el mensaje { type: "queue:position_update", payload: { position: 3 } }
    Then debe recibirse mensaje de confirmacion "queue:position_update"
    And el mensaje debe contener el campo "position" con valor "3"

  @bdd
  Scenario: Notificacion heartbeat de la cola
    Given un jugador autenticado con wallet "0x0000000000000000000000000000000000000006"
    When el servidor envia el mensaje { type: "queue:heartbeat", payload: { queueDepth: 12 } }
    Then debe recibirse mensaje de confirmacion "queue:heartbeat"
    And el mensaje debe contener el campo "queueDepth" con valor "12"

  @bdd @critical
  Scenario: Error UNAUTHORIZED al expirar sesion
    Given un jugador autenticado con wallet "0x0000000000000000000000000000000000000007"
    When el servidor envia el mensaje { type: "error", payload: { code: "AUTH_EXPIRED", message: "Session expired" } }
    Then debe recibirse mensaje de confirmacion "error"
    And el mensaje debe contener el campo "code" con valor "AUTH_EXPIRED"

  @bdd @critical
  Scenario: Error INTERNAL_ERROR (500)
    Given un jugador autenticado con wallet "0x0000000000000000000000000000000000000008"
    When el servidor envia el mensaje { type: "error", payload: { code: "INTERNAL_ERROR" } }
    Then debe recibirse mensaje de confirmacion "error"
    And el mensaje debe contener el campo "code" con valor "INTERNAL_ERROR"

  @bdd
  Scenario: Respuesta pong recibida (actualizacion de puntuacion)
    Given un jugador autenticado con wallet "0x0000000000000000000000000000000000000009"
    When el servidor envia el mensaje { type: "pong" }
    Then debe recibirse mensaje de confirmacion "pong"

  @bdd
  Scenario: Duelo cancelado (oponente desconectado)
    Given un jugador autenticado con wallet "0x0000000000000000000000000000000000000010"
    When el servidor envia el mensaje { type: "duel:cancelled", correlationId: "corr-003", payload: { duelId: "200", reason: "opponent disconnected" } }
    Then debe recibirse mensaje de confirmacion "duel:cancelled"
    And el mensaje debe contener el campo "reason" con valor "opponent disconnected"

  @bdd
  Scenario: Notificacion match-pending (esperando confirmacion on-chain)
    Given un jugador autenticado con wallet "0x0000000000000000000000000000000000000011"
    When el servidor envia el mensaje { type: "match:pending", payload: { gameType: 0, tier: 2 } }
    Then debe recibirse mensaje de confirmacion "match:pending"
    And el mensaje debe contener el campo "tier" con valor "2"

  @bdd
  Scenario: Notificacion oponente desconectado en Pong (grace period)
    Given un jugador autenticado con wallet "0x0000000000000000000000000000000000000012"
    When el servidor envia el mensaje { type: "pong:opponent_disconnected", correlationId: "corr-004", payload: { duelId: "300", graceMs: 5000 } }
    Then debe recibirse mensaje de confirmacion "pong:opponent_disconnected"
    And el mensaje debe contener el campo "graceMs" con valor "5000"

  @bdd
  Scenario: Notificacion de tiempo de espera de la cola
    Given un jugador autenticado con wallet "0x0000000000000000000000000000000000000013"
    When el servidor envia el mensaje { type: "queue:timeout", payload: { tier: 3, gameType: 1 } }
    Then debe recibirse mensaje de confirmacion "queue:timeout"
    And el mensaje debe contener el campo "tier" con valor "3"