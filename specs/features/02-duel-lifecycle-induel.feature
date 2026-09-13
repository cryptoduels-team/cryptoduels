Feature: Bloqueo inDuel (no duelos simultáneos)

  As el sistema
  Quiero prevenir que un jugador tenga 2 duelos activos
  Para evitar race conditions y griefing

  @critical
  @bdd
  @capa1
  Scenario: inDuel = true bloquea createDuel
    Given un jugador "player-42" con inDuel = true (duelo activo en vault)
    When el jugador intenta createDuel() una segunda vez
    And no se crea el segundo duelo

  @critical
  @bdd
  @capa1
  Scenario: inDuel se libera tras DuelResolved on-chain
    Given un jugador "player-42" con inDuel = true (duelo DUEL-ABC activo)
    And el duelo DUEL-ABC fue resuelto on-chain (DuelResolved event)
    When el on-chain event listener procesa DuelResolved
    Then el worker libera escrow: vault.freeEscrow(player-42, 2000000)
    And el jugador puede crear un nuevo duelo inmediatamente

  @bdd
  @capa1
  Scenario: inDuel se libera tras DuelCancelled on-chain
    Given un jugador "player-42" con inDuel = true
    And el duelo fue cancelado on-chain (DuelCancelled event)
    When el on-chain event listener procesa DuelCancelled
    Then el worker libera escrow: vault.freeEscrow(player-42, 2000000)
    And el jugador puede crear un nuevo duelo

  @bdd
  @capa1
  Scenario: inDuel persiste en Redis tras crash del worker
    Given un jugador "player-42" con inDuel = true en Redis
    And el worker crash (proceso muere)
    When el worker se reinicia desde Redis checkpoint
    And el jugador no puede crear otro duelo (on-chain check: inDuel = true)

  @bdd
  @capa1
  Scenario: Sincronización de inDuel on-chain vs Redis
    Given on-chain vault dice que "player-42" inDuel = true
    But Redis tiene inDuel("player-42") = false (desincronizado)
    When el jugador "player-42" intenta createDuel()
