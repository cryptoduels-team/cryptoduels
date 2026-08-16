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

  # ── C2-NEW: Cross-tier with wait timeout ─────────────────────────

  @bdd @important @c2
  Scenario: Cross-tier tras timeout de espera en tier (60s sin match)
    Given un jugador "0xaaa" se unio a "TIER_1" instant
    And se espera a que pase 60 segundos sin match
    And un jugador "0xbbb" se unio a "TIER_2" instant
    When se intenta emparejar cross-tier para "TIER_1"
    Then el emparejamiento tiene 2 jugadores
    And el emparejamiento es cross-tier

  @bdd @important @c2
  Scenario: Same-tier tiene prioridad sobre cross-tier
    Given 2 jugadores "0xaaa" y "0xbbb" se unieron a "TIER_1" instant
    And un jugador "0xccc" se unio a "TIER_2" instant
    When se intenta emparejar tiered "TIER_1" instant
    Then el match tiene crossTier=false
    And la cola "TIER_1" instant tiene depth=0
    And la cola "TIER_2" instant tiene depth=1

  @bdd @important @c2
  Scenario: Cross-tier tier-1 (fallback a tier inferior)
    Given un jugador "0xaaa" se unio a "TIER_2" instant
    And un jugador "0xbbb" se unio a "TIER_1" instant
    When se intenta emparejar tiered "TIER_2" instant
    Then el emparejamiento tiene 2 jugadores
    And el emparejamiento es cross-tier

  @bdd @important @c2
  Scenario: Cross-tier no cruza si hay par same-tier disponible
    Given un jugador "0xaaa" se unio a "TIER_1" instant
    And un jugador "0xbbb" se unio a "TIER_1" instant
    And un jugador "0xccc" se unio a "TIER_2" instant
    When se intenta emparejar "TIER_1" instant
    Then el match tiene player1 y player2
    And el match tiene crossTier=false
    And la cola "TIER_2" instant tiene depth=1

  @bdd @important @c2
  Scenario: Emparejamiento con 4 jugadores — dos pares FIFO
    Given 4 jugadores en cola "TIER_1" instant: P1, P2, P3, P4
    When se intenta emparejar "TIER_1" instant
    Then el emparejamiento tiene 2 jugadores
    And se intenta emparejar de nuevo "TIER_1" instant
    Then el emparejamiento tiene 2 jugadores
    And la cola "TIER_1" instant tiene depth=0

  @bdd @important @c2
  Scenario: Emparejamiento instant game — juego random asignado
    Given un jugador "0xaaa" se unio a "TIER_1" instant
    And un jugador "0xbbb" se unio a "TIER_1" instant
    When se intenta emparejar "TIER_1" instant
    Then el emparejamiento tiene 2 jugadores
    And el match tiene un gameType asignado
