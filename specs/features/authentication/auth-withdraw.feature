Feature: Retiro USDC
  Como jugador
  Quiero retirar USDC del vault de CryptoDuels
  Para poder sacar mis fondos cuando lo necesite

  @bdd @critical @auth-siwe
  Scenario: Retiro exitoso de 15 USDC
    Given un jugador "player-42" con saldo = 25 USDC
    When el jugador invoca vault.withdraw(15_000_000n)
    Then el vault envía 15 USDC al wallet del jugador "0xabc...def"
    And el saldo "player-42" se reduce a 10 USDC
    And se emite { event: "withdraw", action: "completed", playerId, amount: 15 }
    And se notifica por WS { type: "balance-updated", balance: 10 }

  @bdd @auth-siwe
  Scenario: Retiro con monto 0 (ZeroAmount error)
    Given un jugador "player-42" con saldo = 100 USDC
    When el jugador intenta retirar 0 USDC
    Then la transacción revert con error "AmountZero"
    And no cambia el saldo del jugador

  @bdd @critical @auth-siwe
  Scenario: Retiro mayor que el saldo disponible
    Given un jugador "player-42" con saldo = 10 USDC
    When el jugador intenta retirar 50 USDC
    Then la transacción revert con error "InsufficientBalance" (custom error on Vault)
    And el saldo permanece en 10 USDC (sin cambios)
    And no se envían fondos al jugador

  @bdd @auth-siwe
  Scenario: Retirar exactamente todo el saldo (withdraw all)
    Given un jugador "player-42" con saldo = 5.23 USDC (5_230_000)
    When el jugador invoca vault.withdraw(5_230_000n)
    Then el vault envía 5.23 USDC al player wallet
    And el saldo "player-42" se actualiza a 0 USDC
    And se notifica { type: "balance-updated", balance: 0 } por WS

  @bdd @auth-siwe
  Scenario: Retiro duplicado por retry de transacción fallida
    Given un jugador "player-42" con saldo = 20 USDC
    And el jugador intentó retirar 10 USDC pero el tx no confirmó (timeout)
    When el jugador reintenta retirar los mismos 10 USDC (con nonce incrementado)
    Then la segunda tx se confirma (nonce único por tx)
    And el saldo "player-42" se actualiza correctamente a 10 USDC
    And no se duplica el envío de fondos

  @bdd @critical @auth-siwe
  Scenario: Intentar retirar cuando hay un duelo activo (inDuel = true)
    Given un jugador "player-42" con saldo = 100 USDC
    And el jugador tiene un duelo activo (inDuel = true, escrowed 2 USDC)
    When el jugador intenta retirar 50 USDC del vault
    Then el vault reject con custom error "PlayerHasActiveDuel"
    And el saldo permanece sin cambios
    And se registra { event: "withdraw", action: "rejected_inDuel", playerId }

  @bdd @auth-siwe
  Scenario: Retiro menor que el mínimo permitido (min withdraw 1 USDC on-chain)
    Given un jugador "player-42" con saldo = 0.50 USDC
    And el vault tiene minimum withdraw = 1 USDC on-chain
    When el jugador intenta retirar 0.50 USDC (menos de 1 USDC minimum)
    Then la transacción revert con error "BelowMinWithdraw"
    And no se actualiza el saldo del jugador

  @bdd @auth-siwe
  Scenario: Retiro menor que 1 USDC sin minimum on-chain configurado
    Given un jugador "player-42" con saldo = 0.50 USDC
    When el jugador intenta retirar 0.50 USDC (menos de 1 USDC minimum)
    Then se permite y envía los 0.50 USDC si no hay minimum on-chain
    And el saldo se actualiza a 0 USDC

  @bdd @auth-siwe
  Scenario: Worker actualiza balance on-chain tras withdraw confirmado
    Given el jugador "player-42" envió tx de withdrawal 15 USDC confirmada en bloque #57281
    When el on-chain event listener detecta el evento Withdrawn(player, 15_000_000n, 57281)
    Then el worker actualiza Redis { key: "balance:player-42", value: currentBalance - 15 }
    And emite { type: "balance-updated", balance: newBalance } por WS al jugador

  @bdd @auth-siwe
  Scenario: Retiro fallido — transacción revertida en blockchain
    Given el jugador "player-42" envió tx withdraw 10 USDC que resultó en revert on-chain
    When el worker recibe el evento o detecta tx reverted (receipt status = 0)
    Then el worker NO actualiza el Redis balance
    And notifica al jugador { type: "withdrawal-failed", reason: "tx-reverted" } por WS
    And se registra { event: "withdraw", action: "tx-reverted", playerId, txHash }
