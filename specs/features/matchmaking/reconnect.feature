Feature: Reconexion (C3)
  Como jugador que se desconecta momentaneamente
  Quiero recuperar mi posicion en la cola al reconectar
  Para no perder mi lugar en el emparejamiento FIFO

  @bdd @critical @c3
  Scenario: Reconexion dentro del grace period mantiene posicion
    Given el motor de matchmaking esta vacio
    And un jugador "0xaaa" se unio a "TIER_1" instant
    And un jugador "0xbbb" se unio a "TIER_1" instant
    When el jugador "0xaaa" se desconecta
    And el jugador "0xaaa" se reconecta dentro del grace period
    Then el jugador "0xaaa" esta en la cola
    And el jugador "0xaaa" conserva position=1

  # @skip: BDD runner no soporta fake timers — no se puede avanzar 15s.
  # Unit tests en reconnect.test.ts cubren este caso con vi.advanceTimersByTime.
  @skip @bdd @c3
  Scenario: Reconexion fuera del grace period pierde posicion
    Given el motor de matchmaking esta vacio
    And un jugador "0xaaa" se unio a "TIER_1" instant
    When el jugador "0xaaa" se desconecta
    And se espera a que expire el grace period
    And el jugador "0xaaa" se reconecta
    Then el jugador "0xaaa" conserva position=1

  @bdd @critical @c3
  Scenario: Reconexion con duelo activo es rechazada
    Given un jugador "0xaaa" esta "en duelo activo"
    When intento unir a "0xaaa" en "TIER_1" instant
    Then el resultado tiene errorCode="ALREADY_IN_DUEL"

  @bdd @critical @c3
  Scenario: Reconexion con wallet diferente no restaura sesion
    Given el motor de matchmaking esta vacio
    And un jugador "0xaaa" se unio a "TIER_1" instant
    When el jugador "0xaaa" se desconecta
    And el jugador se une con una wallet diferente "0xbbb"
    Then el jugador "0xaaa" esta en grace period
    And el jugador "0xbbb" conserva position=1

  @bdd @critical @c3
  Scenario: Reconexion con matchmaking en progreso notifica match pendiente
    Given el motor de matchmaking esta vacio
    And un jugador "0xaaa" se unio a "TIER_1" instant
    And un jugador "0xbbb" se unio a "TIER_1" instant
    And los jugadores "0xaaa" y "0xbbb" fueron emparejados
    When el jugador "0xaaa" se desconecta
    And el jugador "0xaaa" se reconecta detectando match
    Then el jugador "0xaaa" recibe notificacion de match pendiente
    And el jugador "0xaaa" tiene un duelo activo

  @bdd @c3
  Scenario: Reconexion con decorrelated jitter backoff
    Given una conexion WS con estrategia de backoff decorrelated jitter
    When la conexion falla en el intento 1
    Then el delay de reconexion es 2 segundos
    When la conexion falla en el intento 2
    Then el delay de reconexion es 6 segundos
    When la conexion falla en el intento 3
    Then el delay de reconexion es 18 segundos