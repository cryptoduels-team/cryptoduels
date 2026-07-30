Feature: Duelo matching
  Como jugador
  Quiero ser emparejado con otro jugador de mi tier
  Para poder iniciar un duelo

  Scenario Outline: Player se empareja con otro del mismo tier
    Given un jugador conectado con wallet "<wallet>"
    When el jugador busca un duelo en tier "<tier>"
    Then debería recibir un emparejamiento válido
    And el emparejamiento debe ser del mismo tier "<tier>"

    Examples:
      | wallet | tier   |
      | 0xABC  | TIER_1 |
      | 0xDEF  | TIER_2 |
      | 0x123  | TIER_3 |