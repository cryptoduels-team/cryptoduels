Feature: Reconexión después de desconexión
  Como jugador que se desconecta del servidor
  Quiero mantener mi posición en la cola durante un periodo de gracia
  Para poder reconectarme y continuar buscando duelo sin perder mi lugar

  # NOTE: Grace period expiry (15s timeout) is tested by unit tests
  # in queue.test.ts (reconnect.test.ts). Cucumber cannot use vi.useFakeTimers()
  # because Vitest requires its own test runner.

  @bdd
  @c3
  @bdd
Scenario: Reconexión dentro del grace period restaura posición
    Given un jugador "0xaaa" se unio a "TIER_1" instant
    And un jugador "0xbbb" se unio a "TIER_1" instant
    When "0xaaa" se desconecta de la cola
    And "0xaaa" se reconecta a "TIER_1" instant
    Then "0xaaa" tiene position=1 en la cola
    And la cola "TIER_1" instant tiene depth=2

  @bdd
  @c3
  @bdd
Scenario: Desconexión sin reconexión — jugador entra en grace period
    Given un jugador "0xaaa" se unio a "TIER_1" instant
    When "0xaaa" se desconecta de la cola
    Then "0xaaa" esta en grace period

  @bdd
  @c3
  @bdd
Scenario: Reconexión con duelo activo — ALREADY_IN_DUEL
    Given un jugador "0xaaa" esta "en duelo activo"
    When "0xaaa" se reconecta a "TIER_1" instant
    Then el resultado tiene errorCode="ALREADY_IN_DUEL"

  @bdd
  @c3
  @bdd
Scenario: Reconexión con tier diferente — entrada fresca
    Given un jugador "0xaaa" se unio a "TIER_1" instant
    And un jugador "0xbbb" se unio a "TIER_1" instant
    When "0xaaa" se desconecta de la cola
    And "0xaaa" se reconecta a "TIER_2" instant
    Then "0xaaa" tiene position=1 en la cola
    And la cola "TIER_1" instant tiene depth=1
    And la cola "TIER_2" instant tiene depth=1
