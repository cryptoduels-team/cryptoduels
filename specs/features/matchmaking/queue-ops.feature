Feature: Operaciones de cola
  Como jugador que busca duelo
  Quiero unirme a la cola del tier correspondiente
  Para ser emparejado con jugadores del mismo nivel

  @bdd @critical @c1
  Scenario: Unirse a la cola TIER_1 vacia (instant mode)
    Given el motor de matchmaking esta vacio
    And un jugador "0xaaa" se unio a "TIER_1" instant
    When se verifica que "0xaaa" esta la cola
    Then el jugador tiene position=1 en la cola

  @bdd @c1
  Scenario: Unirse a la cola TIER_2 con gameType Pong
    Given el motor de matchmaking esta vacio
    And un jugador "0xaaa" se unio a "TIER_2" Pong
    When se verifica que "0xaaa" esta la cola
    Then el jugador tiene position=1 en la cola

  @bdd @c1
  Scenario: Unirse a una cola ya existente con 2 jugadores (TIER_1 instant)
    Given 2 jugadores ya en cola "TIER_1" instant: P1, P2
    When "0xccc" se une a la cola "TIER_1" instant
    Then "0xccc" obtiene position=3

  @bdd @c1
  Scenario: Unirse a una cola creada anteriormente (3 jugadores ya en cola)
    Given 3 jugadores ya en cola "TIER_1" instant: P1 (pos 1), P2 (pos 2), P3 (pos 3)
    When P4 se une a la cola "TIER_1" instant
    Then P4 obtiene position=4

  @bdd @c1
  Scenario: Unirse a cola TIER_3 especificando gameType (Dice)
    Given el motor de matchmaking esta vacio
    When un jugador se une a "TIER_3" con gameType Dice
    Then el resultado es success=true con position=1

  @bdd @c1
  Scenario: Unirse a cola TIER_6 (Champion, 100 USDC)
    Given el motor de matchmaking esta vacio
    When un jugador se une a "TIER_6" instant
    Then el resultado es success=true con position=1

  @bdd @c1
  Scenario Outline: Join — distintos tiers
    Given el motor de matchmaking esta vacio
    When un jugador se une a "<tierName>" instant
    Then el resultado es success=true con position=1

    Examples:
      | tierName |
      | TIER_1   |
      | TIER_2   |
      | TIER_3   |
      | TIER_5   |
      | TIER_6   |

  @bdd @c1
  Scenario: Unirse a mismo tier despues de clear (cola vacia reinicia)
    Given "0xaaa" se unio a "TIER_1" instant
    And se elimina la cola
    When se une "0xaaa" a "TIER_1" instant
    Then el jugador tiene position=1

  @bdd @c1
  Scenario: Unirse a cola despues de clear (nueva cola)
    Given se elimina la cola
    And se verifica que la cola esta vacia
    When un jugador se une a "TIER_1" instant
    Then el resultado es success=true con position=1

  @bdd @c1
  Scenario: Unirse a cola vacia con diferentes gameTypes
    Given el motor de matchmaking esta vacio
    When un jugador se une a "TIER_1" instant
    Then el jugador tiene position=1 en la cola
    When otro jugador se une a "TIER_1" Pong
    Then el segundo jugador tiene position=1