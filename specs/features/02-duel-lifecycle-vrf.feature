Feature: Resolución de duelos con VRF

  As el sistema del worker
  Quiero resolver duelos cuando el VRF devuelve el resultado
  Para distribuir premios correctamente

  @critical
  @bdd
  @capa1
  Scenario: VRF resolve Pong duel — player1 gana
    Given un duelo Pong activo ENTRE "player-42" (P1) Y "player-99" (P2)
    And P1 envió 10 pong messages, P2 envió 9 pong messages
    And el VRF seed fue consumido on-chain
    When el worker procesa el evento VRF_fulfilled (DuelResolved)
    Then el worker interpreta: player1_ganó (10 > 9)
    And player1 recibe 97% del prize pool = 1940000
    And player2 recibe 3% del prize pool = 60000 (refund)
    And se emite DuelResolved(on-chain) con winner = P1

  @critical
  @bdd
  @capa1
  Scenario: VRF resolve Pong duel — empate (draw)
    Given un duelo Pong activo ENTRE P1 Y P2
    And ambos enviaron el mismo número de pongs (ej: 8-8)
    When el VRF devuelve resultado DRAW
    Then el worker distribuye: 50% a P1, 50% a P2
    And se emite DuelResolved(on-chain) con winner = DRAW

  @bdd
  @capa1
  Scenario: VRF resolve Pong duel — player2 gana
    Given un duelo Pong activo ENTRE P1 Y P2
    And P1 envió 7 pongs, P2 envió 12 pongs
    When el VRF devuelve resultado: P2 gana
    Then P2 recibe 97% del prize pool
    And P1 recibe 3% como refund
    And DuelResolved emit on-chain con winner = P2

  @bdd
  @capa1
  Scenario: VRF callback llega tarde (duelo ya cancelado on-chain)
    Given un duelo DUEL-ABC en estado CANCELLED (cancelado hace 5 min)
    And el VRF callback de ese duelo llega ahora (retraso de blockchain)
    When el worker procesa el DuelResolved evento on-chain
    Then el worker verifica: duel.status == CANCELLED (no ACTIVE)
    And el worker permite la transición CANCELLED → RESOLVED (on-chain es autoritativo)

  Scenario: VRF devuelve seed mínimo (0)
    Given un duelo ACTIVE DUEL-XYZ
    When el VRF devuelve seed = 0 (mínimo posible)
    Then el worker interpreta el seed según gameType rules (ej: Pong → player1_wins si seed < 0.5)
    And no crash (handle edge case gracefully)

  @bdd
  @capa1
  Scenario: VRF devuelve seed máximo (uint256 max)
    Given un duelo ACTIVE DUEL-XYZ
    When el VRF devuelve seed = 115792089237316195423570985008687907853269984665640564039457584007913129639935 (max uint256 max)
    Then el worker interpreta el seed como valor extremo (≥ 0.5 → player2 wins en Pong)
