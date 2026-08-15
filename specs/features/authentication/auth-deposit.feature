Feature: Depósito USDC
  Como jugador
  Quiero depositar USDC en el vault de CryptoDuels
  Para poder participar en duelos con premios

  @bdd @critical @auth-siwe
  Scenario: Depósito exitoso con approval previa
    Given un jugador "player-42" autenticado con saldo = 20 USDC
    And el jugador aprobó vault "0xabc...def" para 20 USDC previa transacción approve
    When el jugador deposita 20 USDC via vault.deposit(20_000_000n)
    Then la transacción se confirma en blockchain Ronin
    And el saldo del jugador "player-42" se actualiza a 20 USDC (BigInt)
    And se emiten eventos { event: "deposit", action: "completed", playerId, amount }
    And se notifica al jugador por WS { type: "balance-updated", balance: 20 }

  @bdd @critical @auth-siwe
  Scenario: Depósito falla — usuario no tiene suficientes USDC
    Given un jugador "player-42" con USDC balance en wallet = 3 USDC
    When el jugador intenta depositar 5 USDC (5_000_000)
    Then la transacción revert con error "ERC20InsufficientBalance"
    And el saldo del jugador permanece en 0 (no se actualiza)
    And se registra { event: "deposit", action: "failed", playerId, reason: "insufficient-balance" }

  @bdd @auth-siwe
  Scenario: Depósito con 0 USDC
    Given un jugador "player-42" autenticado con USDC balance = 100
    When el jugador intenta depositar 0 (ZERO_AMOUNT)
    Then la transacción revert con error "AmountZero" (custom error on Vault contract)
    And no se actualiza el saldo del jugador

  @bdd @auth-siwe
  Scenario: Depósito max_uint256 (precisión decimal completa)
    Given un jugador con 100000000000000000000000000 USDC (BigInt)
    When el jugador deposita 100000000000000000000000000 (max precision)
    Then el vault balance reflects exactly 100_000_000_000_000_000_000_000_000
    And no hay truncación ni loss de precisión en el cálculo

  @bdd @auth-siwe
  Scenario: Approval de USDC unificada a vault antes de depositar
    Given un jugador "player-42" sin approval previa a vault
    When el jugador envía tx { to: VAULT_ADDRESS, data: approve(20_000_000n) }
    Then el vault approval registra allowance = 20 USDC (6 dec)
    And el jugador ve UI confirmada "Aprobado 20 USDC para CryptoDuels Vault"
    And la UI muestra exactamente 20 USDC (NO símbolo de infinito "∞")

  @bdd @auth-siwe
  Scenario: Aprobación exacta al monto del depósito
    Given el jugador quiere depositar exactamente 7.5 USDC
    When se calcula amount in satoshi: parseUnits("7.5", 6) = 7_500_000n
    Then la approval es exactamente para 7_500_000 (USDC 6 decimales)
    And la UI muestra "Aprobar 7.50 USDC" sin redondeo ni truncación

  @bdd @auth-siwe
  Scenario: Revisar approval después de depositar exitosamente
    Given un jugador con approval previa = 20 USDC del vault
    And depositó 20 USDC correctamente
    When la UI consulta allowance(PLAYER_ADDRESS, VAULT_ADDRESS) post deposit
    Then el allowance on-chain debería ser 0 (o close a 0) after vault claim
    And se recomienda al usuario revisar su approval si no fue revocada automáticamente

  @bdd @auth-siwe
  Scenario: Depósito sin approval previa requiere flujo de 2 pasos
    Given un jugador "player-42" sin approval previa a vault
    When el jugador intenta depositar 10 USDC sin haber hecho approve antes
    Then la UI muestra 2 botones secuenciales: 1) "Aprobar 10 USDC" 2) "Depositar 10 USDC"
    And después del approve, el segundo botón (deposit) se activa y se puede invocar

  @bdd @auth-siwe
  Scenario: Intentar depositar USDC de Ethereum Mainnet en Vault Ronin
    Given un usuario tiene USDC en Ethereum Mainnet (no Ronin)
    When el jugador intenta depositar en Vault Ronin USDC del Mainnet
    Then la transacción revert con error "TOKEN_NOT_ON_CHAIN" (vault detect mismatch)
    And se muestra al usuario "USDC debe estar en red Ronin, no en Ethereum Mainnet"

  @bdd @auth-siwe
  Scenario: Depósito de USDC CCIP bridged (mismo contrato en Ronin post-L2)
    Given USDC bridged CCIP está en "0x0b7007c13325c48911f73a2dad5fa5dcbf808adc" en Ronin
    When el jugador deposita 5 USDC del CCIP-USDC contract al vault
    Then el vault acepta porque es ERC-20 compatible y same 6 decimal precision
    And el saldo "player-42" se incrementa en 5 USDC

  @bdd @auth-siwe
  Scenario: Depósito simultáneo desde 2 tabs del mismo browser
    Given un jugador "player-42" con balance = 20 USDC en Redis
    When el jugador envía deposit 15 USDC desde tab 1 Y deposit 15 USDC desde tab 2
    Then la primera tx se confirma (saldo → 5 USDC)
    And la segunda revert con "ERC20InsufficientBalance" (saldo real = 5, no 20)
    And se registra event { event: "deposit", action: "concurrent_rejected", playerId }

  @bdd @auth-siwe
  Scenario: Depósito de 1 wei (monto mínimo posible)
    Given un jugador "player-42" con balance = 0.100001 USDC (100001 satoshis)
    When el jugador deposita 0.000001 USDC (1 wei satoshi — 1n en BigInt)
    Then el deposit se procesa con 1n sin truncación
    And el nuevo saldo = 99_999n = 0.099999 USDC
    And se registra { event: "deposit", action: "micro_deposit", amount: 1n, playerId }
