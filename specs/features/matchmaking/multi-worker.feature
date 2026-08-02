Feature: Coordinacion entre multiples workers (C4)
  Como operador del backend
  Quiero que la cola de matchmaking funcione correctamente con multiples instancias del worker
  Para que no haya colisiones ni estado corrupto al emparejar jugadores

  @bdd @critical @c4
  Scenario: Extraccion de par atomica via script Lua
    Given un jugador "0xaaa" en cola TIER_1 via Redis
    And un jugador "0xbbb" en cola TIER_1 via Redis
    When el sistema ejecuta tryMatch via Redis en TIER_1
    Then el emparejamiento via Redis tiene 2 jugadores
    And ambos jugadores estan en el conjunto induel via Redis

  @bdd @skip @critical @c4
  Scenario: Limite de tamano de cola (MAX_QUEUE_SIZE = 100)
    Given 100 jugadores en cola TIER_1 via Redis
    When un jugador "0xzzz2" intenta unirse a TIER_1 via Redis
    Then el resultado via Redis tiene errorCode="QUEUE_FULL"

  @bdd @skip @critical @c4
  Scenario: Convencion de nombres de clave (PREFIX:queue:tierId:gameSuffix)
    Given un jugador "0xaaa" en cola TIER_3 via Redis
    Then la clave de cola existe con patron "cryptoduels:mm:queue:3:instant"

  @bdd @critical @c4
  Scenario: Guard induel (SISMEMBER) impide emparejar jugador ya en duelo
    Given un jugador "0xaaa" esta en duelo activo via Redis
    When un jugador "0xbbb" se une a TIER_1 via Redis
    Then el jugador "0xaaa" no se puede emparejar de nuevo via Redis

  @bdd @skip @critical @c4
  Scenario: ClearDuel libera ambos jugadores del induel
    Given los jugadores "0xaaa" y "0xbbb" estan emparejados via Redis
    When se ejecuta clearDuel via Redis en "0xaaa"
    Then ambos jugadores "0xaaa" y "0xbbb" no estan en induel via Redis

  @bdd @skip @critical @c4
  Scenario: Profundidad de cola despues de emparejar
    Given un jugador "0xaaa" en cola TIER_1 via Redis
    And un jugador "0xbbb" en cola TIER_1 via Redis
    And un jugador "0xccc" en cola TIER_1 via Redis
    When el sistema ejecuta tryMatch via Redis en TIER_1
    Then la profundidad de la cola via Redis es 1

  @bdd @skip @critical @c4
  Scenario: Limpieza de informacion del jugador tras emparejamiento
    Given un jugador "0xaaa" en cola TIER_1 via Redis
    And un jugador "0xbbb" en cola TIER_1 via Redis
    When el sistema ejecuta tryMatch via Redis en TIER_1
    Then el jugador "0xaaa" no tiene clave de player en Redis
    And el jugador "0xbbb" no tiene clave de player en Redis

  @bdd @skip @critical @c4
  Scenario: Colas de tiers multiples son independientes
    Given un jugador "0xaaa" en cola TIER_1 via Redis
    And un jugador "0xbbb" en cola TIER_5 via Redis
    When el sistema ejecuta tryMatch via Redis en TIER_1
    Then el emparejamiento via Redis no cruza tier

  @bdd @critical @c4
  Scenario: Buckets de gameType multiples son independientes
    Given un jugador "0xaaa" en cola TIER_1 "CoinFlip" via Redis
    And un jugador "0xbbb" en cola TIER_1 "Dice" via Redis
    When el sistema ejecuta tryMatch via Redis en TIER_1 "CoinFlip"
    Then el emparejamiento via Redis no cruza gameType

  @bdd @skip @critical @c4
  Scenario: TTL en claves de jugador (PLAYER_KEY_TTL_SECONDS = 600)
    Given un jugador "0xaaa" en cola TIER_1 via Redis
    Then la clave de player "0xaaa" tiene TTL de 600 segundos
