@bdd
Feature: Limitacion de frecuencia WebSocket

  Como servidor
  Quiero limitar la frecuencia de mensajes por jugador
  Para prevenir abuse y DoS

  @bdd @critical
  Scenario: Rate limit por tipo queue:join (3 tokens burst, 1/s refill)
    Given un jugador autenticado con wallet "0x0000000000000000000000000000000000000001"
    When el jugador envia 4 mensajes "queue:join" en rapida sucesion
    Then los primeros 3 mensajes son aceptados
    And el 4to mensaje es rechazado con error "RATE_LIMITED"

  @bdd @critical
  Scenario: Rate limit por tipo duel:choose (2 tokens burst, 1/s refill)
    Given un jugador autenticado con wallet "0x0000000000000000000000000000000000000002"
    When el jugador envia 3 mensajes "duel:choose" en rapida sucesion
    Then los primeros 2 mensajes son aceptados
    And el 3er mensaje es rechazado con error "RATE_LIMITED"

  @bdd @important
  Scenario: Rate limit default bucket (10 msg burst, 5/s refill)
    Given un jugador autenticado con wallet "0x0000000000000000000000000000000000000003"
    When el jugador envia 11 mensajes validos en rapida sucesion
    Then los primeros 10 mensajes son aceptados
    And el 11ro mensaje es rechazado con error "RATE_LIMITED"

  @bdd @critical
  Scenario: 3 violaciones de rate limit cierran la conexion
    Given un jugador autenticado con wallet "0x0000000000000000000000000000000000000004"
    When el jugador excede el rate limit 3 veces
    Then la conexion se cierra con codigo 4003

  @bdd
  Scenario: Tokens se agotan en burst y rechazan siguientes
    Given un jugador autenticado con wallet "0x0000000000000000000000000000000000000005"
    When el jugador envia 5 mensajes "queue:join" (agota el burst)
    Then los primeros 3 mensajes son aceptados
    And el 4to mensaje es rechazado con error "RATE_LIMITED"
