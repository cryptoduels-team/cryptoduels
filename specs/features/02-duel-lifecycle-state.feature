Feature: Transiciones de estado del duelo

  As el sistema del worker
  Quiero transicionar el duelo entre estados validados
  Para mantener la integridad del flujo

  @critical
  @bdd
  @capa1
  Scenario: Transición WAITING → MATCHED
    Given un duelo en estado WAITING (creado pero sin opponent)
    And el duelo { duelId: "DUEL-001", player1: "p42", player2: "p99", gameType: 4, tierId: 1, entryAmount: 2000000 }
    When el matchmaking encuentra opponent y emite MatchFound
    Then el duelo transiciona a estado MATCHED

  @critical
  @bdd
  @capa1
  Scenario: Transición MATCHED → ACTIVE (VRF solicitado)
    Given un duelo en estado MATCHED
    And ambos jugadores confirman que están listos
    And el VRF seed se solicita on-chain
    Then el duelo transiciona a estado ACTIVE

  @bdd
  @capa1
  Scenario: Transición ACTIVE → RESOLVED (VRF callback completado)
    Given un duelo en estado ACTIVE
    And el VRF seed se consumió on-chain
    When el VRF callback llega (DuelResolved event on-chain)
    Then el duelo transiciona a estado RESOLVED
    And se distribuyen premios (97% ganador, 3% refund perdedor)

  @bdd
  @capa1
  Scenario: Transición WAITING → CANCELLED (timeout sin opponent)
    Given un duelo WAITING creado hace 30 segundos sin opponent
    When el timeout de matchmaking expira
    Then el duelo transiciona a estado CANCELLED
    And el escrow se libera al jugador

  @bdd
  @capa1
  Scenario: Transición MATCHED → CANCELLED (cancelación mutua)
    Given un duelo en estado MATCHED
    When ambos jugadores aceptan cancelar el duelo
    Then el duelo transiciona a estado CANCELLED
    And el escrow se libera a ambos jugadores (1:1 split)

  @bdd
  @capa1
  Scenario: Transición ACTIVE → RESOLVED (VRF tardío sobre cancelación)
    Given un duelo CANCELLED (cancelado hace 5 min)
    And el VRF callback de ese duelo llega ahora (retraso de blockchain)
    When el worker procesa DuelResolved on-chain
    Then el duelo transiciona de CANCELLED a RESOLVED (on-chain es autoritativo)

  @critical
  @bdd
  @capa1
  Scenario: Intentar transición inválida (RESOLVED → ACTIVE)
    Given un duelo en estado RESOLVED
    When el sistema intenta transicionar a ACTIVE
    Then se rechaza con InvalidTransitionError
    And el estado permanece como RESOLVED

  @bdd
  @capa1
  Scenario: Intentar transición inválida (CANCELLED → ACTIVE)
    Given un duelo en estado CANCELLED
    When se intenta transicionar a ACTIVE
    Then se rechaza con InvalidTransitionError
    And el estado permanece como CANCELLED

  @bdd
  @capa1
  Scenario: Intentar transición inválida (ACTIVE → WAITING)
    Given un duelo en estado ACTIVE
    When se intenta transicionar de vuelta a WAITING
    Then se rechaza con InvalidTransitionError
    And el estado permanece como ACTIVE
