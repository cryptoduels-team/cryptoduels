Feature: Retiro USDC — errores y validaciones de vault
  Como jugador
  Quiero retirar USDC del vault de CryptoDuels
  Para poder sacar mis fondos cuando lo necesite

  @bdd @critical @auth-withdraw
  Scenario: Retiro con 0 USDC — ZeroAmount error
    Given un jugador "player-42" con saldo = 100 USDC
    When el jugador invoca vault.withdraw(0n)
    Then la transacción revert con error "ZeroAmount"
    And el vault balance del jugador es 100 USDC

  @bdd @critical @auth-withdraw
  Scenario: Retiro con saldo insuficiente — InsufficientBalance
    Given un jugador "player-42" con saldo = 5 USDC
    When el jugador invoca vault.withdraw(10_000_000n)
    Then la transacción revert con error "InsufficientBalance"
    And el vault balance del jugador es 5 USDC

  @bdd @critical @auth-withdraw
  Scenario: Retiro con inDuel — PlayerHasActiveDuel
    Given un jugador "player-42" con saldo = 100 USDC
    And el jugador tiene un duelo activo (inDuel = true)
    When el jugador intenta retirar 50 USDC del vault
    Then el vault reject con custom error "PlayerHasActiveDuel"

  @bdd @auth-withdraw
  Scenario: Retiro con monto por debajo del mínimo — BelowMinWithdraw
    Given un jugador "player-42" con saldo = 5 USDC
    And el vault tiene minimum withdraw = 1 USDC on-chain
    When el jugador intenta retirar 0.50 USDC (menos de 1 USDC minimum)
    Then la transacción revert con custom error "BelowMinWithdraw"
    And el vault balance del jugador es 5 USDC

  @bdd @auth-withdraw
  Scenario: Retiro que deja saldo justo en mínimo
    Given un jugador "player-42" con saldo = 1.5 USDC
    And el vault tiene minimum withdraw = 1 USDC on-chain
    When el jugador invoca vault.withdraw(500_000n)
    Then la transacción revert con custom error "BelowMinWithdraw"
    And el vault balance del jugador es 1.5 USDC (BigInt 1500000n)

  @bdd @auth-withdraw @critical
  Scenario: Retiro total — withdraw all
    Given un jugador "player-42" con saldo = 10 USDC
    When el jugador invoca vault.withdraw(10_000_000n)
    Then el saldo "player-42" se actualiza a 0 USDC
    And el USDC balance exterior del jugador es 10 USDC (BigInt)

  @bdd @auth-withdraw
  Scenario: Retiro — listener llamado
    Given un jugador "player-42" con saldo = 25 USDC
    When el jugador invoca vault.withdraw(15_000_000n)
    Then el saldo "player-42" se reduce a 10 USDC
    And el USDC balance exterior del jugador es 15 USDC (BigInt)

  @bdd @auth-withdraw
  Scenario: Retiro en cuenta — event log del vault
    Given un jugador "player-42" con saldo = 50 USDC
    When el jugador invoca vault.withdraw(25_000_000n)
    Then el vault balance del jugador es 25 USDC (BigInt)
    And el USDC balance exterior del jugador es 25 USDC (BigInt)

