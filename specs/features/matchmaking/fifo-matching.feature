Feature: Emparejamiento FIFO (C2)
  Como jugador del lobby
  Quiero ser emparejado respetando el orden FIFO
  Para que el primero en llegar sea el primero en recibir duelo

  @bdd @critical @c2
  Scenario: FIFO emparejamiento — primer en cola es primero emparejado
    Given el motor de matchmaking esta vacio
    And un jugador "0xaaa" se unio a "TIER_1" CoinFlip
    And un jugador "0xbbb" se unio a "TIER_1" CoinFlip
    When se intenta emparejar
    Then el emparejamiento tiene 2 jugadores
    And deberia seguir FIFO

  @bdd @critical @c2
  Scenario: Emparejamiento con gameType especifico (mismo bucket Pong)
    Given el motor de matchmaking esta vacio
    And un jugador "0xaaa" se unio a "TIER_1" Pong
    And un jugador "0xbbb" se unio a "TIER_1" Pong
    When se intenta emparejar
    Then el emparejamiento tiene 2 jugadores

  @bdd @critical @c2
  Scenario: Players de gameType diferente NO se emparejan
    Given el motor de matchmaking esta vacio
    And un jugador "0xaaa" se unio a "TIER_1" Dice
    And un jugador "0xbbb" se unio a "TIER_1" Pong
    When se intenta emparejar
    Then el emparejamiento no se produce

  @bdd @critical @c2
  Scenario: Emparejamiento cross-tier (±1 tier)
    Given el motor de matchmaking esta vacio
    And un jugador "0xaaa" se unio a "TIER_2" CoinFlip
    And un jugador "0xbbb" se unio a "TIER_3" CoinFlip
    When se intenta emparejar cross-tier para "TIER_2"
    Then el emparejamiento tiene 2 jugadores
    And el emparejamiento es cross-tier

  @bdd @critical @c2
  Scenario: Prevencion de doble match (inDuel gate)
    Given un jugador "0xaaa" esta "en duelo activo"
    When intento unir a "0xaaa" en "TIER_1" instant
    Then el resultado tiene errorCode="ALREADY_IN_DUEL"
