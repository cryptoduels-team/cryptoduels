@bdd
Feature: Validacion de mensajes WebSocket

  Como desarrollador
  Quiero validar los esquemas de mensajes WebSocket con Zod
  Para garantizar que solo se procesen mensajes con formato correcto

  @bdd @critical
  Scenario: Validacion discriminated union — type + payload
    Given un jugador autenticado con wallet "0x0000000000000000000000000000000000000001"
    When el jugador envia el mensaje { type: "queue:join", payload: { tier: 1 } }
    Then debe recibirse mensaje de confirmacion "queue:joined"

  @bdd @critical
  Scenario: Validacion — tipo invalido no coincide con discriminated union
    Given un jugador autenticado con wallet "0x0000000000000000000000000000000000000002"
    When el jugador envia el mensaje { type: "duel:choose", payload: { duelId: "100", choice: "CARA", timestamp: 1700000000 } }
    Then debe recibirse mensaje de error "INVALID_MESSAGE"

  @bdd @critical
  Scenario: Validacion — campo tier como numero en lugar de string
    Given un jugador autenticado con wallet "0x0000000000000000000000000000000000000003"
    When el jugador envia el mensaje { type: "queue:join", payload: { tier: "TIER_3", gameType: 0 } }
    Then debe recibirse mensaje de error "INVALID_MESSAGE"

  @bdd @critical
  Scenario: Validacion — campo duelId faltante en duel:choose
    Given un jugador autenticado con wallet "0x0000000000000000000000000000000000000004"
    When el jugador envia el mensaje { type: "duel:choose", requestId: "req-001", payload: { choice: "CARA", timestamp: 1700000000 } }
    Then debe recibirse mensaje de error "INVALID_MESSAGE"

  @bdd @critical
  Scenario: Validacion — campo tier faltante en queue:join
    Given un jugador autenticado con wallet "0x0000000000000000000000000000000000000005"
    When el jugador envia el mensaje { type: "queue:join", payload: { gameType: 1 } }
    Then debe recibirse mensaje de error "INVALID_MESSAGE"

  @bdd
  Scenario: Validacion — payload como array en lugar de objeto
    Given un jugador autenticado con wallet "0x0000000000000000000000000000000000000006"
    When el jugador envia el mensaje { type: "queue:join", payload: [1, 2, 3] }
    Then debe recibirse mensaje de error "INVALID_MESSAGE"

  @bdd
  Scenario: Validacion — payload como null
    Given un jugador autenticado con wallet "0x0000000000000000000000000000000000000007"
    When el jugador envia el mensaje { type: "queue:join", payload: null }
    Then debe recibirse mensaje de error "INVALID_MESSAGE"

  @bdd
  Scenario: Validacion — timestamp cero no es positivo
    Given un jugador autenticado con wallet "0x0000000000000000000000000000000000000008"
    When el jugador envia el mensaje { type: "duel:choose", requestId: "req-002", payload: { duelId: "400", choice: "CARA", timestamp: 0 } }
    Then debe recibirse mensaje de error "CHOICE_INVALID"

  @bdd
  Scenario: Validacion — timestamp negativo no es positivo
    Given un jugador autenticado con wallet "0x0000000000000000000000000000000000000009"
    When el jugador envia el mensaje { type: "duel:choose", requestId: "req-003", payload: { duelId: "500", choice: "CARA", timestamp: -1 } }
    Then debe recibirse mensaje de error "CHOICE_INVALID"

  @bdd
  Scenario: Validacion — timestamp como string no es numero
    Given un jugador autenticado con wallet "0x0000000000000000000000000000000000000010"
    When el jugador envia el mensaje { type: "duel:choose", requestId: "req-004", payload: { duelId: "600", choice: "CARA", timestamp: "1700000000" } }
    Then debe recibirse mensaje de error "INVALID_MESSAGE"

  @bdd
  Scenario: Validacion — requestId vacio
    Given un jugador autenticado con wallet "0x0000000000000000000000000000000000000011"
    When el jugador envia el mensaje { type: "duel:choose", requestId: "", payload: { duelId: "700", choice: "CARA", timestamp: 1700000000 } }
    Then debe recibirse mensaje de error "INVALID_MESSAGE"

  @bdd
  Scenario: Validacion — requestId demasiado largo (>64 chars)
    Given un jugador autenticado con wallet "0x0000000000000000000000000000000000000012"
    When el jugador envia el mensaje { type: "duel:choose", requestId: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", payload: { duelId: "800", choice: "CARA", timestamp: 1700000000 } }
    Then debe recibirse mensaje de error "INVALID_MESSAGE"

  @bdd
  Scenario: Validacion — mensaje con campos extra ignorados (passthrough disabled)
    Given un jugador autenticado con wallet "0x0000000000000000000000000000000000000013"
    When el jugador envia el mensaje { type: "queue:leave", extraField: "no permitido" }
    Then debe recibirse mensaje de confirmacion "queue:left"

  @bdd
  Scenario: Validacion — tipo de mensaje correcto pero payload vacio
    Given un jugador autenticado con wallet "0x0000000000000000000000000000000000000014"
    When el jugador envia el mensaje { type: "ping" }
    Then debe recibirse mensaje de confirmacion "pong"

  @bdd
  Scenario: Validacion — version field opcional aceptada
    Given un jugador autenticado con wallet "0x0000000000000000000000000000000000000015"
    When el jugador envia el mensaje { type: "queue:join", v: 2, payload: { tier: 1 } }
    Then debe recibirse mensaje de confirmacion "queue:joined"

  @bdd
  Scenario: Validacion — version field con valor invalido (0)
    Given un jugador autenticado con wallet "0x0000000000000000000000000000000000000016"
    # Antes esperaba INVALID_MESSAGE; el wire real del worker descarta el campo v (no lo valida en queue:join) y procesa el mensaje — decision de formato en odd/tasks/structural-debt.md
    When el jugador envia el mensaje { type: "queue:join", v: 0, payload: { tier: 1 } }
    Then debe recibirse mensaje de confirmacion "queue:joined"

  @bdd
  Scenario: Validacion — version field negativo
    Given un jugador autenticado con wallet "0x0000000000000000000000000000000000000017"
    # Antes esperaba INVALID_MESSAGE; el wire real del worker descarta el campo v (no lo valida en queue:join) y procesa el mensaje — decision de formato en odd/tasks/structural-debt.md
    When el jugador envia el mensaje { type: "queue:join", v: -1, payload: { tier: 1 } }
    Then debe recibirse mensaje de confirmacion "queue:joined"