Feature: Deposito USDC — errores y validaciones de vault
  Como jugador
  Quiero depositar USDC en el vault de CryptoDuels
  Para poder participar en duelos con premios

  @bdd @critical @auth-deposit
  Scenario: Deposito con 0 USDC — ZeroAmount error
    Given un jugador "player-42" autenticado con USDC balance = 100
    When el jugador deposita 0 USDC via vault.deposit(0n)
    Then la transacción revert con error "ZeroAmount"
    And no se actualiza el saldo del jugador

  @bdd @critical @auth-deposit
  Scenario: Deposito con saldo insuficiente en wallet
    Given un jugador "player-42" con USDC balance en wallet = 5 USDC
    When el jugador intenta depositar 10 USDC via vault.deposit(10_000_000n)
    Then la transacción revert con error "InsufficientBalance"
    And el saldo del jugador permanece en 0 (no se actualiza)
    And se registra { event: "deposit", action: "failed", reason: "insufficient-balance" }

  @bdd @auth-deposit @critical
  Scenario: Deposito exitoso — vault balance actualizado
    Given un jugador "player-42" autenticado con USDC balance = 50
    When el jugador deposita 25 USDC via vault.deposit(25_000_000n)
    Then el vault balance del jugador es 25 USDC (BigInt)
    And el USDC balance exterior del jugador es 25 USDC (BigInt)
    And se emiten eventos { event: "deposit", action: "completed", playerId, amount }

  @bdd @auth-deposit
  Scenario: Deposito múltiple acumulativo
    Given un jugador "player-42" autenticado con USDC balance = 100
    And el jugador ya depositó 10 USDC al vault
    When el jugador deposita 20 USDC via vault.deposit(20_000_000n)
    Then el vault balance del jugador es 30 USDC (BigInt)
    And el USDC balance exterior del jugador es 70 USDC (BigInt)

  @bdd @auth-deposit
  Scenario: Deposito con pending por inDuel
    Given un jugador "player-42" con USDC balance = 50
    And el jugador tiene un duelo activo (inDuel = true)
    When el jugador deposita 10 USDC via vault.deposit(10_000_000n)
    Then el vault balance del jugador es 10 USDC (BigInt)
    And el pending deposit del jugador es 10 USDC (BigInt)
    And el USDC balance exterior del jugador es 40 USDC (BigInt)

  @bdd @auth-deposit
  Scenario: Deposito de 100000000000000000000000000 — overflow BigInt
    Given un jugador con 100000000000000000000000000 USDC (BigInt)
    When el jugador deposita 100000000000000000000000000 (max precision)
    Then el vault balance reflects exactly 100_000_000_000_000_000_000_000_000
    And no hay truncación ni loss de precisión en el cálculo

  @bdd @auth-deposit
  Scenario: Deposito de 1 wei satoshi — edge case mínimo
    Given un jugador "player-42" con USDC balance = 100
    When el jugador deposita 0.000001 USDC via vault.deposit(1n)
    Then el vault balance del jugador es 0.000001 USDC (BigInt 1n)
    And el USDC balance exterior del jugador es 99.999999 USDC (BigInt)
    And se registra { event: "deposit", action: "micro_deposit", amount: 1n, playerId }

  @bdd @auth-deposit
  Scenario: Deposito falla — error insalvable del vault
    Given un jugador "player-42" sin USDC balance en wallet
    When el jugador intenta depositar 1 USDC via vault.deposit(1_000_000n)
    Then la transacción revert con error "InsufficientBalance"
    And el vault balance del jugador permanece en 0

  @bdd @auth-deposit
  Scenario: Deposito — listener de evento llamado
    Given un jugador "player-42" autenticado con USDC balance = 100
    When el jugador deposita 50 USDC via vault.deposit(50_000_000n)
    Then la transacción se confirma en blockchain Ronin
    And el jugador es notificado por WS { type: "balance-updated", balance: 50 }
    And se emiten eventos { event: "deposit", action: "completed", playerId, amount }