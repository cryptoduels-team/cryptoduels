Feature: Timeouts y expiración de cola
  Como jugador que busca duelo
  Quiero que los timeouts eliminen jugadores que esperan demasiado
  Para mantener la cola actualizada y liberar posiciones

  # NOTE: Full timeout wiring (startQueueTimeout → removePlayer callback)
  # is tested by unit tests in queue-timeout.test.ts.
  # BDD scenarios here test the timeout lookup configuration at the seam level.
  # Fake-timer scenarios (vi.useFakeTimers) cannot run in Cucumber context
  # because Vitest requires its own test runner.

  @bdd @c5
  Scenario: getQueueTimeout retorna 30s para TIER_1
    When se consulta timeout de "TIER_1"
    Then el timeout es 30 segundos

  @bdd @c5
  Scenario: getQueueTimeout retorna 45s para TIER_5
    When se consulta timeout de "TIER_5"
    Then el timeout es 45 segundos

  @bdd @c5
  Scenario: getQueueTimeout retorna 60s para TIER_10
    When se consulta timeout de "TIER_10"
    Then el timeout es 60 segundos

  @bdd @c5
  Scenario: getQueueTimeout retorna 120s para TIER_50
    When se consulta timeout de "TIER_50"
    Then el timeout es 120 segundos

  @bdd @c5
  Scenario: getQueueTimeout retorna 60s para tier desconocido (default)
    When se consulta timeout de "TIER_999"
    Then el timeout es 60 segundos
