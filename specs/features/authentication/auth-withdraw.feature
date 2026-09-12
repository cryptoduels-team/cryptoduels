Feature: Retiro USDC
  Como jugador
  Quiero retirar USDC del vault de CryptoDuels
  Para poder sacar mis fondos cuando lo necesite

  Scenario: Retiro con monto 0 (ZeroAmount error)
    Given un jugador "player-42" con saldo = 100 USDC
    When el jugador intenta retirar 0 USDC
    Then la transacción revert con error "AmountZero"
    And el vault balance del jugador es 100 USDC

  @bdd @critical @auth-siwe
  Scenario: Retiro mayor que el saldo disponible
    Given un jugador "player-42" con saldo = 10 USDC
    When el jugador intenta retirar 50 USDC
    Then la transacción revert con error "InsufficientBalance" (custom error on Vault)

  @bdd @auth-siwe
  Scenario: Retirar exactamente todo el saldo (withdraw all)
    Given un jugador "player-42" con saldo = 5.23 USDC (5_230_000)
    When el jugador invoca vault.withdraw(5_230_000n)
    Then el vault envía 5.23 USDC al player wallet
    And el saldo "player-42" se actualiza a 0 USDC

  @bdd @auth-siwe
  Scenario: Retiro duplicado por retry de transacción fallida
    Given un jugador "player-42" con saldo = 20 USDC
    And el jugador intentó retirar 10 USDC pero el tx no confirmó (timeout)
    When el jugador reintenta retirar los mismos 10 USDC (con nonce incrementado)
    Then la segunda tx se confirma (nonce único por tx)
    And el saldo "player-42" se actualiza correctamente a 10 USDC

  @bdd @critical @auth-siwe
  Scenario: Intentar retirar cuando hay un duelo activo (inDuel = true)
    Given un jugador "player-42" con saldo = 100 USDC
    And el jugador tiene un duelo activo (inDuel = true, escrowed 2 USDC)
    When el jugador intenta retirar 50 USDC del vault
    Then el vault reject con custom error "PlayerHasActiveDuel"
    And el vault balance del jugador es 100 USDC

  @bdd @auth-siwe
  Scenario: Retiro menor que el mínimo permitido (min withdraw 1 USDC on-chain)
    Given un jugador "player-42" con saldo = 0.50 USDC
    And el vault tiene minimum withdraw = 1 USDC on-chain
    When el jugador intenta retirar 0.50 USDC (menos de 1 USDC minimum)
    Then la transacción revert con error "BelowMinWithdraw"
    And el vault balance del jugador es 0.50 USDC (BigInt 500000n)

  @bdd @auth-siwe
  Scenario: Retiro menor que 1 USDC sin minimum on-chain configurado
    Given un jugador "player-42" con saldo = 0.50 USDC
    When el jugador intenta retirar 0.50 USDC (menos de 1 USDC minimum)
    Then se permite y envía los 0.50 USDC si no hay minimum on-chain
    And el saldo se actualiza a 0 USDC

