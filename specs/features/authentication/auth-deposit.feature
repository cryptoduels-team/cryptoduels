Feature: Depósito USDC
  Como jugador
  Quiero depositar USDC en el vault de CryptoDuels
  Para poder participar en duelos con premios

  @bdd @critical @auth-siwe
  Scenario: Depósito exitoso con approval previa
    Given un jugador "player-42" con saldo = 20 USDC
    And el jugador aprobó vault "0xabc...def" para 20 USDC previa transacción approve
    When el jugador deposita 20 USDC via vault.deposit(20_000_000n)
    Then la transacción se confirma en blockchain Ronin
    And el saldo del jugador "player-42" se actualiza a 20 USDC (BigInt)
    And se emiten eventos { event: "deposit", action: "completed", playerId, amount }

  @bdd @critical @auth-siwe
  Scenario: Depósito falla — usuario no tiene suficientes USDC
    Given un jugador "player-42" con USDC balance en wallet = 3 USDC
    When el jugador intenta depositar 5 USDC
    Then la transacción revert con error "ERC20InsufficientBalance"
    And el saldo del jugador permanece en 0 (no se actualiza)
    And se registra { event: "deposit", action: "failed", playerId, reason: "insufficient-balance" }

  @bdd @auth-siwe
  Scenario: Depósito con 0 USDC
    Given un jugador "player-42" autenticado con USDC balance = 100
    When el jugador intenta depositar 0 USDC
    Then la transacción revert con error "AmountZero" (custom error on Vault contract)
    And no se actualiza el saldo del jugador

  @bdd @auth-siwe
  Scenario: Depósito max_uint256 (precisión decimal completa)
    Given un jugador con 999999999999999999999999999 USDC (BigInt)
    When el jugador deposita 999999999999999999999999999 (max precision)
    Then el vault balance reflects exactly 999999999999999999999999999
    And no hay truncación ni loss de precisión en el cálculo

    When la UI consulta allowance(PLAYER_ADDRESS, VAULT_ADDRESS) post deposit
    Then el allowance on-chain debería ser 0 (o close a 0) after vault claim

  Scenario: Intentar depositar USDC de Ethereum Mainnet en Vault Ronin
    Given un usuario tiene USDC en Ethereum Mainnet (no Ronin)
    When el jugador intenta depositar en Vault Ronin USDC del Mainnet
    Then la transacción revert con error "TOKEN_NOT_ON_CHAIN" (vault detect mismatch)

  @bdd @auth-siwe
  Scenario: Depósito de USDC CCIP bridged (mismo contrato en Ronin post-L2)
    When el jugador deposita 5 USDC del CCIP-USDC contract al vault
    Then el vault acepta porque es ERC-20 compatible y same 6 decimal precision
    And el saldo "player-42" se incrementa en 5 USDC

  @bdd @auth-siwe
  Scenario: Depósito simultáneo desde 2 tabs del mismo browser
    Given un jugador "player-42" con balance = 20 USDC
    When el jugador envía deposit 15 USDC desde tab 1 Y deposit 15 USDC desde tab 2
    Then la primera tx se confirma (saldo → 5 USDC)
    And la segunda revert con "ERC20InsufficientBalance" (saldo real = 5, no 20)

  @bdd @auth-siwe
  Scenario: Depósito de 1 wei (monto mínimo posible)
    Given un jugador "player-42" con balance = 0.1 USDC
    When el jugador deposita 0.000001 USDC (1 wei satoshi)
    Then el deposit se procesa con 1n sin truncación
    And el nuevo saldo = 99999n = 0.099999 USDC
    And se registra { event: "deposit", action: "micro_deposit", playerId }
