Feature: Saga de creación de duelos

  As un jugador con saldo
  Quiero crear un duelo con otro jugador
  Para competir en un juego

  @critical
  @bdd
  Scenario: Saga de creación exitosa completa
    Given un jugador "player-42" con saldo = 20000000
    And el jugador selecciona gameType = 4 y tier = 1
    When el jugador invoca createDuel()
    Then la saga secuestra 2000000 (entryFee) del saldo del jugador (escrow)
    And emite evento DuelCreated on-chain
    And el matchmaking encuentra opponent "player-99" en cola TIER_1
    And notifica a ambos jugadores por WS con "match:pending"
    And la saga se marca como "completed"
    And el estado del duelo cambia a ACTIVE

  @critical
  @bdd
  Scenario: Saga cancelada porque opponent se desconectó
    Given un jugador "player-42" invocó createDuel()
    And el matchmaking encontró "player-99" como opponent
    And el opponent "player-99" está desconectado de WS
    When la saga intenta notificar "player-99" con "match:pending"
    Then la saga cancela la creación del duelo
    And libera el escrow de 2 USDC de vuelta al balance "player-42"
    And emite DuelCancelled on-chain
    And notifica a "player-42" por WS con { type: "duel:cancel", reason: "opponent-disconnected" }

  @bdd
  Scenario: Saga cancelada por timeout de matchmaking (30s sin opponent)
    Given un jugador "player-42" invocó createDuel()
    And no hay opponent disponible en TIER_1
    When el matchmaking no encuentra opponent durante 30 segundos
    Then la saga cancela la creación del duelo
    And libera el escrow de 2 USDC de vuelta al balance "player-42"
    And emite DuelCancelled on-chain
    And notifica a "player-42" con { type: "duel:cancel", reason: "matchmaking-timeout" }

  @bdd
  Scenario: Saga falla porque vault no tiene saldo suficiente
    Given un jugador "player-42" invocó createDuel() con fee 2000000
    And el vault tiene saldo insuficiente para payout
    When la saga intenta registrar el duelo on-chain
    Then la saga aborta con error "VAULT_INSUFFICIENT_LIQUIDITY"
    And el escrow se libera al jugador "player-42"
    And se registra el evento { event: "saga", action: "failed", reason: "vault-liquidity" }

  @bdd
  Scenario: Saga cancelada porque tx createDuel revertió on-chain
    Given un jugador "player-42" con saldo = 20000000
    When el jugador invoca createDuel() pero la tx revert con "InsufficientBalance"
    Then la saga detecta el revert y aborta inmediatamente
    And no se escrow ningún fondo
    And se notifica { type: "duel:create-failed", reason: "tx-reverted", error: "InsufficientBalance" }

  @critical
  @bdd
  Scenario: Intento de crear 2 duelos simultáneos (inDuel lock)
    Given un jugador "player-42" con inDuel = true
    When el jugador intenta crear un segundo duelo
    Then el vault revert con "PlayerAlreadyInDuel"
    And no se crea el segundo duelo
    And se registra el evento { event: "duel", action: "concurrent_creation_attempted" }

  @bdd
  Scenario: Saga compensa correctamente en step 3 de 4
    Given la saga ejecutó: approve, escrow, notify-match fallido (WS error)
    When la saga detecta fallo en step "notify-match"
    Then la saga ejecuta compensación: libera escrow de vuelta al jugador
    And emite DuelCancelled(on-chain) con reason "step3-failed"
    And notifica al jugador { type: "duel:cancel", reason: "step3-failed" }

  @bdd
  Scenario: Saga retry automático en step de notificación WS fallida
    Given la saga falló en step "notify-match" por timeout de WS (1er intento)
    When la saga retry con backoff exponencial (1s, 2s, 4s)
    Then al 3er intento la notificación se envía correctamente
    And la saga continúa con step siguiente "start-duel"
    And se registra el evento { event: "saga", action: "retry-success", retries: 3 }

  @bdd
  Scenario: Saga fallida después de 3 retries agotados
    Given la saga falló 3 veces en step "notify-match" (WS no disponible)
    When el 4er intento también falla (max retries = 3)
    Then la saga marca el estado como "completed" y no retry más
    And libera el escrow de vuelta al jugador
    And emite DuelCancelled(on-chain) con reason "max-retries-exhausted"
    And notifica al jugador { type: "duel:cancel", reason: "max-retries-exhausted" }
