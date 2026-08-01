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
    And actualiza inDuel = false en Redis
    And el jugador puede crear un nuevo duelo inmediatamente

  @bdd
  Scenario: inDuel se libera tras DuelCancelled on-chain
    Given un jugador "player-42" con inDuel = true
    And el duelo fue cancelado on-chain (DuelCancelled event)
    When el on-chain event listener procesa DuelCancelled
    Then el worker libera escrow: vault.freeEscrow(player-42, 2000000)
    And actualiza inDuel = false en Redis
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

  @bdd
  Scenario: Duel resuelto on-chain pero VRF callback no procesado
    Given un jugador "player-42" con inDuel = true
    And el duelo fue resuelto on-chain pero el worker no procesó el callback (RPC error)
    When el worker retry la lectura on-chain (poll cada 5s)
    Then eventualmente detecta DuelResolved on-chain
    And libera inDuel = false en Redis
    And se registra el evento { event: "inDuel", action: "delayed-release" }

  @bdd
  Scenario: inDuel stuck — timeout de emergencia después de 24h
    Given un jugador "player-42" con inDuel = true desde hace 24 horas
    And el duelo DUEL-ABC está en estado ACTIVE (sin resolver)
    When el sistema detecta stuck duel (24h > max-duel-duration)
    Then el sistema fuerza liberación de inDuel = false
    And escrow se libera al jugador (refund completo)
    And se registra el evento { event: "inDuel", action: "emergency-release", reason: "stuck-duel-24h" }
    And se alerta al equipo { alert: "stuck-duel", severity: "critical" }
