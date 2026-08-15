Feature: Emparejamiento FIFO y filtros
  Como jugador que busca duelo
  Quiero que el emparejamiento respete el orden FIFO, filtre por gameType
  y permita emparejamiento cross-tier cuando sea necesario
  Para garantizar equidad y disponibilidad de matches

  @bdd
  @c2
  @bdd
Scenario: FIFO — primer en cola es primero emparejado
    Given 3 jugadores ya en cola "TIER_1" instant: P1, P2, P3
    When se intenta emparejar "TIER_1" instant
    Then el match tiene player1 y player2
    And player1 fue encolado antes que player2
    And la cola "TIER_1" instant tiene depth=1

  @bdd
  @c2
  @bdd
Scenario: gameType Pong solo empareja con Pong
    Given un jugador "0xaaa" se unio a "TIER_1" Pong
    And un jugador "0xbbb" se unio a "TIER_1" Pong
    When se intenta emparejar "TIER_1" Pong
    Then el match tiene gameType=Pong
    And el match tiene player1 y player2
    And la cola "TIER_1" Pong tiene depth=0

  @bdd
  @c2
  @bdd
Scenario: gameType diferente no empareja
    Given un jugador "0xaaa" se unio a "TIER_1" Pong
    And un jugador "0xbbb" se unio a "TIER_1" Dice
    When se intenta emparejar "TIER_1" Pong
    Then no hay match
    And la cola "TIER_1" Pong tiene depth=1
    And la cola "TIER_1" Dice tiene depth=1

  @bdd
  @c2
  @bdd
Scenario: cross-tier empareja TIER_1 con TIER_2
    Given un jugador "0xaaa" se unio a "TIER_1" instant
    And un jugador "0xbbb" se unio a "TIER_2" instant
    When se intenta emparejar tiered "TIER_1" instant
    Then el match tiene crossTier=true
    And el match tiene player1 y player2

  @bdd
  @c2
  @bdd
Scenario: cross-tier prioriza same-tier
    Given 2 jugadores ya en cola "TIER_1" instant: P1, P2
    And un jugador "0xccc" se unio a "TIER_2" instant
    When se intenta emparejar tiered "TIER_1" instant
    Then el match tiene crossTier=false
    And el match tiene player1 y player2
    And la cola "TIER_1" instant tiene depth=0
    And la cola "TIER_2" instant tiene depth=1

  @bdd
  @c2
  @bdd
Scenario: emparejar con solo un jugador no produce match
    Given un jugador "0xaaa" se unio a "TIER_1" instant
    When se intenta emparejar "TIER_1" instant
    Then no hay match
    And la cola "TIER_1" instant tiene depth=1

  @bdd
  @c2
  @bdd
Scenario: emparejar cola vacia no produce match
    Given el motor de matchmaking esta vacio
    When se intenta emparejar "TIER_1" instant
    Then no hay match
