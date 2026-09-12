Feature: Bloqueo inDuel (no duelos simultáneos)

  As el sistema
  Quiero prevenir que un jugador tenga 2 duelos activos
  Para evitar race conditions y griefing

  @critical
  @bdd
  Scenario: inDuel = true bloquea createDuel
    Given un jugador "player-42" con inDuel = true (duelo activo en vault)
    When el jugador intenta createDuel() una segunda vez
    Then el vault revert con "PlayerAlreadyInDuel"
    And no se crea el segundo duelo
    And se registra el evento { event: "duel", action: "concurrent-duel-attempt-blocked" }

  @critical
  @bdd
  Scenario: inDuel se libera tras DuelResolved on-chain
    Given un jugador "player-42" con inDuel = true (duelo DUEL-ABC activo)
    And el duelo DUEL-ABC fue resuelto on-chain (DuelResolved event)
    When el on-chain event listener procesa DuelResolved
    Then el worker libera escrow: vault.freeEscrow(player-42, 2000000)
    And el jugador puede crear un nuevo duelo inmediatamente

  @bdd
  Scenario: inDuel se libera tras DuelCancelled on-chain
    Given un jugador "player-42" con inDuel = true
    And el duelo fue cancelado on-chain (DuelCancelled event)
    When el on-chain event listener procesa DuelCancelled
    Then el worker libera escrow: vault.freeEscrow(player-42, 2000000)
    And el jugador puede crear un nuevo duelo

  @bdd
  Scenario: inDuel persiste en Redis tras crash del worker
    Given un jugador "player-42" con inDuel = true en Redis
    And el worker crash (proceso muere)
    When el worker se reinicia desde Redis checkpoint
    Then el worker reconstruye inDuel para "player-42" = true desde on-chain
    And el jugador no puede crear otro duelo (on-chain check: inDuel = true)
    And el estado se mantiene consistente tras recovery

  @bdd
  Scenario: Sincronización de inDuel on-chain vs Redis
    Given on-chain vault dice que "player-42" inDuel = true
    But Redis tiene inDuel("player-42") = false (desincronizado)
    When el jugador "player-42" intenta createDuel()
    Then el vault on-chain bloquea con "PlayerAlreadyInDuel"
    And el worker detecta la discrepancia y corrige Redis: inDuel = true
    And se registra el evento { event: "inDuel", action: "synced", source: "on-chain" }
