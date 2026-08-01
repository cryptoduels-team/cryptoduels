Feature: Cancelación de duelos

  As un jugador
  Quiero cancelar duelos en ciertos casos
  Para recuperar mis fondos

  @critical
  @bdd
  Scenario: Cancelación por timeout de matchmaking
    Given un jugador "player-42" creó duelo WAITING hace 30s
    When el timeout de matchmaking expira (30s sin opponent)
    Then el duelo transiciona a CANCELLED
    And se libera el escrow de 2000000 USDC al balance "player-42"
    And se notifica { type: "duel:cancel", reason: "matchmaking-timeout", refund: 2000000 }
    And se registra el evento { event: "duel", action: "timeout-cancelled", playerId: "player-42", refund: 2000000 }

  @critical
  @bdd
  Scenario: Cancelación mutua (ambos jugadores aceptan)
    Given un duelo en estado MATCHED (listo para iniciar)
    When ambos jugadores envían "accept-cancel" por WS
    Then el duelo transiciona a CANCELLED
    And el escrow se divide 50/50 entre ambos jugadores
    And ambos reciben { type: "duel:cancel", reason: "mutual", refund: 1000000 }

  @bdd
  Scenario: Cancelación unilateral del creador (antes de MATCHED)
    Given un duelo WAITING creado por "player-42" (sin opponent aún)
    When "player-42" envía "cancel-duel" por WS
    Then el duelo transiciona a CANCELLED
    And el escrow completo (2000000 USDC) se libera al creador "player-42"
    And se registra el evento { event: "duel", action: "creator-cancel" }

  @bdd
  Scenario: Intentar cancelar un duelo ya resuelto (RESOLVED)
    Given un duelo en estado RESOLVED (ya resuelto)
    When "player-42" intenta cancelar el duelo
    Then la cancelación se rechaza con error "DUEL_ALREADY_RESOLVED"
    And no cambia el estado del duelo

  @bdd
  Scenario: Intentar cancelar un duelo activo (durante juego)
    Given un duelo en estado ACTIVE (juego en progreso)
    When "player-42" intenta cancelar el duelo
    Then la cancelación se rechaza con error "DUEL_IN_PROGRESS"
    And se registra el evento { event: "duel", action: "cancel-during-game" }

  @bdd
  Scenario: Cancelación porque el opponent se desconectó
    Given un duelo en estado MATCHED (listo para iniciar)
    And el opponent "player-99" se desconectó de WS hace 30 segundos
    When el timeout de disconnect expira (30s)
    Then el duelo transiciona a CANCELLED
    And el escrow se libera al jugador "player-42" (no conectado)
    And se registra el evento { event: "duel", action: "opponent-disconnect-cancel" }

  @bdd
  Scenario: Reembolso completo tras timeout sin penalización
    Given un duelo WAITING creado por "player-42" hace 30s (timeout expirado)
    When el duelo se cancela por timeout
    Then el escrow se libera al jugador (2000000 USDC completos)
    And se registra el evento { event: "duel", action: "timeout-cancel", refund: 2000000, playerId: "player-42" }
