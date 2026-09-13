Feature: Cancelación de duelos

  As un jugador
  Quiero cancelar duelos en ciertos casos
  Para recuperar mis fondos

  @critical
  @bdd
  @capa1
  Scenario: Cancelación por timeout de matchmaking
    Given un jugador "player-42" creó duelo WAITING hace 30s
    When el timeout de matchmaking expira (30s sin opponent)
    Then el duelo transiciona a CANCELLED
    And se libera el escrow de 2000000 USDC al balance "player-42"

  @critical
  @bdd
  @capa1
  Scenario: Cancelación mutua (ambos jugadores aceptan)
    Given un duelo en estado MATCHED (listo para iniciar)
    When ambos jugadores envían "accept-cancel" por WS
    Then el duelo transiciona a CANCELLED
    And el escrow se divide 50/50 entre ambos jugadores

  @bdd
  @capa1
  Scenario: Cancelación unilateral del creador (antes de MATCHED)
    Given un duelo WAITING creado por "player-42" (sin opponent aún)
    When "player-42" envía "cancel-duel" por WS
    Then el duelo transiciona a CANCELLED
    And el escrow completo (2000000 USDC) se libera al creador "player-42"

  @bdd
  @capa1
  Scenario: Intentar cancelar un duelo ya resuelto (RESOLVED)
    Given un duelo en estado RESOLVED (ya resuelto)
    When "player-42" intenta cancelar el duelo
    Then la cancelación se rechaza con error "DUEL_ALREADY_RESOLVED"
    And no cambia el estado del duelo

  @bdd
  @capa1
  Scenario: Intentar cancelar un duelo activo (durante juego)
    Given un duelo en estado ACTIVE (juego en progreso)
    When "player-42" intenta cancelar el duelo
    Then la cancelación se rechaza con error "DUEL_IN_PROGRESS"

  @bdd
  @capa1
  Scenario: Cancelación porque el opponent se desconectó
    Given un duelo en estado MATCHED (listo para iniciar)
    And el opponent "player-99" se desconectó de WS hace 30 segundos
    When el timeout de disconnect expira (30s)
    Then el duelo transiciona a CANCELLED
    And el escrow se libera al jugador "player-42" (no conectado)

  @bdd
  @capa1
  Scenario: Reembolso completo tras timeout sin penalización
    Given un duelo WAITING creado por "player-42" hace 30s (timeout expirado)
    When el duelo se cancela por timeout
    Then el escrow se libera al jugador (2000000 USDC completos)
