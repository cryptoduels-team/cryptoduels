@bdd
Feature: Mensajes del cliente al servidor (WS)

  Como jugador
  Quiero enviar mensajes validados al servidor WebSocket
  Para interactuar con el matchmaking y los duelos

  @bdd @critical
  Scenario: Unirse a la cola con tier 1 y coin flip
    Given un jugador autenticado con wallet "0x0000000000000000000000000000000000000001"
    When el jugador envia el mensaje { type: "queue:join", payload: { tier: 1, gameType: 0 } }
    Then debe recibirse mensaje de confirmacion "queue:joined"

  @bdd @critical
  Scenario: Unirse a la cola con tier 3 y dados
    Given un jugador autenticado con wallet "0x0000000000000000000000000000000000000002"
    When el jugador envia el mensaje { type: "queue:join", payload: { tier: 3, gameType: 1 } }
    Then debe recibirse mensaje de confirmacion "queue:joined"

  @bdd @critical
  Scenario: Unirse a la cola con tier 6 y mayor o menor
    Given un jugador autenticado con wallet "0x0000000000000000000000000000000000000003"
    When el jugador envia el mensaje { type: "queue:join", payload: { tier: 6, gameType: 2 } }
    Then debe recibirse mensaje de confirmacion "queue:joined"

  @bdd
  Scenario: Unirse a la cola sin gameType (pool instant)
    Given un jugador autenticado con wallet "0x0000000000000000000000000000000000000004"
    When el jugador envia el mensaje { type: "queue:join", payload: { tier: 2 } }
    Then debe recibirse mensaje de confirmacion "queue:joined"

  @bdd @critical
  Scenario: Enviar pong con gameId y requestId
    Given un jugador autenticado con wallet "0x0000000000000000000000000000000000000005"
    When el jugador envia el mensaje { type: "ping" }
    Then debe recibirse mensaje de confirmacion "pong"

  @bdd
  Scenario: Confirmar listo para jugar
    Given un jugador autenticado con wallet "0x0000000000000000000000000000000000000006"
    When el jugador envia el mensaje { type: "queue:bot_accepted" }
    Then debe recibirse mensaje de confirmacion "queue:bot_accepted"

  @bdd
  Scenario: Cancelar duelo
    Given un jugador autenticado con wallet "0x0000000000000000000000000000000000000007"
    When el jugador envia el mensaje { type: "duel:cancel", payload: { duelId: "123" } }
    Then debe recibirse mensaje de confirmacion "duel:cancelled"

  @bdd
  Scenario: Separarse de la cola
    Given un jugador autenticado con wallet "0x0000000000000000000000000000000000000008"
    When el jugador envia el mensaje { type: "queue:leave" }
    Then debe recibirse mensaje de confirmacion "queue:left"

  @bdd
  Scenario: Cerrar sesion
    Given un jugador autenticado con wallet "0x0000000000000000000000000000000000000009"
    When el jugador envia el mensaje { type: "queue:leave" }
    Then debe recibirse mensaje de confirmacion "queue:left"

  @bdd @critical
  Scenario: Validacion — campo requerido faltante (tier)
    Given un jugador autenticado con wallet "0x0000000000000000000000000000000000000010"
    When el jugador envia el mensaje { type: "queue:join", payload: { gameType: 0 } }
    Then debe recibirse mensaje de error "INVALID_MESSAGE"

  @bdd @critical
  Scenario: Validacion — tipo de mensaje desconocido
    Given un jugador autenticado con wallet "0x0000000000000000000000000000000000000011"
    When el jugador envia el mensaje { type: "unknown:message" }
    Then debe recibirse mensaje de error "UNKNOWN_MESSAGE_TYPE"

  @bdd @critical
  Scenario: Validacion — tier invalido fuera de rango (0)
    Given un jugador autenticado con wallet "0x0000000000000000000000000000000000000012"
    When el jugador envia el mensaje { type: "queue:join", payload: { tier: 0, gameType: 0 } }
    Then debe recibirse mensaje de error "INVALID_MESSAGE"

  @bdd @critical
  Scenario: Validacion — tier invalido fuera de rango (7)
    Given un jugador autenticado con wallet "0x0000000000000000000000000000000000000013"
    When el jugador envia el mensaje { type: "queue:join", payload: { tier: 7, gameType: 0 } }
    Then debe recibirse mensaje de error "INVALID_MESSAGE"

  @bdd @critical
  Scenario: Validacion — gameType invalido fuera de rango (5)
    Given un jugador autenticado con wallet "0x0000000000000000000000000000000000000014"
    When el jugador envia el mensaje { type: "queue:join", payload: { tier: 1, gameType: 5 } }
    Then debe recibirse mensaje de error "INVALID_MESSAGE"

  @bdd @critical
  Scenario: Validacion — gameType negativo
    Given un jugador autenticado con wallet "0x0000000000000000000000000000000000000015"
    When el jugador envia el mensaje { type: "queue:join", payload: { tier: 1, gameType: -1 } }
    Then debe recibirse mensaje de error "INVALID_MESSAGE"

  @bdd
  Scenario: Validacion — requestId duplicado en duel:choose
    Given un jugador autenticado con wallet "0x0000000000000000000000000000000000000016"
    When el jugador envia el mensaje { type: "duel:choose", requestId: "abc123", payload: { duelId: "456", choice: "CARA", timestamp: 1700000000 } }
    And el jugador envia el mensaje { type: "duel:choose", requestId: "abc123", payload: { duelId: "789", choice: "CRUZ", timestamp: 1700000001 } }
    Then debe recibirse mensaje de error "DUPLICATE_REQUEST_ID"

  @bdd
  Scenario: Validacion — timestamp en el futuro
    Given un jugador autenticado con wallet "0x0000000000000000000000000000000000000017"
    When el jugador envia el mensaje { type: "duel:choose", requestId: "future1", payload: { duelId: "100", choice: "CARA", timestamp: 9999999999 } }
    Then debe recibirse mensaje de error "CHOICE_INVALID"

  @bdd
  Scenario: Validacion — eleccion invalida en duel:choose
    Given un jugador autenticado con wallet "0x0000000000000000000000000000000000000018"
    When el jugador envia el mensaje { type: "duel:choose", requestId: "badchoice", payload: { duelId: "200", choice: "TRASERA", timestamp: 1700000000 } }
    Then debe recibirse mensaje de error "CHOICE_INVALID"

  @bdd
  Scenario: Validacion — payload faltante en queue:join
    Given un jugador autenticado con wallet "0x0000000000000000000000000000000000000019"
    When el jugador envia el mensaje { type: "queue:join" }
    Then debe recibirse mensaje de error "INVALID_MESSAGE"

  @bdd
  Scenario: Validacion — payload no es objeto en queue:join
    Given un jugador autenticado con wallet "0x0000000000000000000000000000000000000020"
    When el jugador envia el mensaje { type: "queue:join", payload: "no es un objeto" }
    Then debe recibirse mensaje de error "INVALID_MESSAGE"

  @bdd
  Scenario: Enviar auth SIWE con firma valida
    Given un jugador autenticado con wallet "0x0000000000000000000000000000000000000021"
    When el jugador envia el mensaje { type: "auth:siwe", payload: { message: "Sign in with Ethereum", signature: "0x1234567890abcdef1234567890abcdef1234567890abcdef1234567890abcdef1234567890abcdef1234567890abcdef1234567890abcdef1234567890abcdef12" } }
    Then debe recibirse mensaje de confirmacion "auth:success"

  @bdd
  Scenario: Validacion — auth SIWE sin signature
    Given un jugador autenticado con wallet "0x0000000000000000000000000000000000000022"
    When el jugador envia el mensaje { type: "auth:siwe", payload: { message: "Sign in with Ethereum" } }
    Then debe recibirse mensaje de error "INVALID_MESSAGE"

  @bdd
  Scenario: Validacion — mensaje JSON invalido
    Given un jugador autenticado con wallet "0x0000000000000000000000000000000000000023"
    When el jugador envia el mensaje { type: "queue:join", payload: { tier: 1 } } con valor "no es json valido {["
    Then debe recibirse mensaje de error "INVALID_JSON"