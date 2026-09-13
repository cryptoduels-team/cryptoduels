Feature: Depósito USDC
  Como jugador
  Quiero depositar USDC en el vault de CryptoDuels
  Para poder participar en duelos con premios

  @bdd @critical @auth-siwe
  Scenario: Depósito exitoso con approval previa
    Given un jugador "player-42" con saldo = 20 USDC
    And el jugador aprobó vault "0xabc...def" para 20 USDC previa transacción approve
    When el jugador deposita 20 USDC via vault.deposit(20_000_000n)
    Then el vault balance del jugador es 20 USDC (BigInt)

  @bdd @critical @auth-siwe
  Scenario: Depósito falla — usuario no tiene suficientes USDC
    Given un jugador "player-42" con USDC balance en wallet = 3 USDC
    When el jugador intenta depositar 5 USDC
    And el vault balance del jugador es 0 USDC

  @bdd @auth-siwe
  Scenario: Depósito con 0 USDC
    Given un jugador "player-42" autenticado con USDC balance = 100
    When el jugador intenta depositar 0 USDC
    And el vault balance del jugador permanece en 0

  @bdd @auth-siwe
  Scenario: Depósito max_uint256 (precisión decimal completa)
    Given un jugador con 999999999999999999999999999 USDC (BigInt)
    When el jugador deposita 999999999999999999999999999 (max precision)
    Then el vault balance reflects exactly 999999999999999999999999999
