Feature: CoordinaciÃ³n multi-worker con Redis
  Como operador de mÃºltiples instancias del worker
  Quiero que la cola Redis compartida coordine jugadores entre workers
  Para garantizar que no haya duplicados ni matches perdidos

  @bdd @c4 @redis
  Scenario: Cola Redis compartida â€” addPlayer visible para otros workers
    Given un jugador "0xaaa" se unio a "TIER_1" instant via redis
    Then la cola redis "TIER_1" instant tiene depth=1

  @bdd @c4 @redis
  Scenario: Jugador visible en cola Redis tras join
    Given 2 jugadores ya en cola "TIER_2" instant via redis: P1, P2
    Then la cola redis "TIER_2" instant tiene depth=2

  @bdd @c4 @redis
  Scenario: Emparejamiento atÃ³mico en Redis
    Given un jugador "0xaaa" se unio a "TIER_1" instant via redis
    And un jugador "0xbbb" se unio a "TIER_1" instant via redis
    When se intenta emparejar "TIER_1" instant via redis
    Then el match tiene player1 y player2
    And la cola redis "TIER_1" instant tiene depth=0

  @bdd @c4 @redis
  Scenario: removePlayer en Redis â€” jugador eliminado de la cola
    Given un jugador "0xaaa" se unio a "TIER_3" instant via redis
    When "0xaaa" se remueve de la cola via redis
    Then la cola redis "TIER_3" instant tiene depth=0

  @bdd @c4 @redis
  Scenario: Emparejar cola vacia en Redis no produce match
    Given el motor de matchmaking esta vacio via redis
    When se intenta emparejar "TIER_1" instant via redis
    Then no hay match