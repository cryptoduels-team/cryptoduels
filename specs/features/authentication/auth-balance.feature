Feature: Consulta de saldo
  Como jugador
  Quiero consultar mi saldo USDC
  Para saber cuánto puedo usar en duelos y retiros

  @bdd @auth-siwe
  Scenario: Consultar saldo on-chain del vault para un jugador
    Given un jugador "player-42" autenticado
    When se llama readContract({ contract: Vault, function: balanceOf("0xabc...def"), args: [address] })
    Then la lectura on-chain devuelve el saldo exacto del jugador (como BigInt / string)
    And el worker lo convierte a formato humano: formatUnits(balance, 6) = "42.500000"
    And se muestra en la UI "Saldo: 42.50 USDC"

  @bdd @auth-siwe
  Scenario: Consulta de saldo desde Redis cache
    Given la caché Redis almacena { key: "balance:player-42", value: 42_500_000n }
    When el jugador consulta su saldo
    Then el worker devuelve balance de Redis: { balance: 42.50, source: "cache" }

  @bdd @auth-siwe
  Scenario: Caché stale (> 30s) — refresco on-chain en background
    Given la caché Redis almacena { key: "balance:player-42", value: 42_500_000n }
    And la caché está stale (> 30s)
    When el jugador consulta su saldo
    Then si la caché está stale (> 30s), se refresca on-chain en background
    And se notifica cuando la caché se actualiza

  @bdd @auth-siwe
  Scenario: Sincronización automática on-chain con Redis
    Given Redis tiene balance player-42 = "42 500 000"
    And on-chain Vault tiene balanceOf(player-42) = "45 000 000" (difference = 2.50 USDC)
    When el worker detecta discrepancia (on-chain read vs Redis)
    Then el worker actualiza Redis a la valor on-chain correcto de "45_000_000"
    And emite { type: "balance-synced", balance: 45.00, source: "on-chain", playerId }
    And un evento de alerta { event: "balance_sync", discrepancy: "+2.50", playerId }

  @bdd @auth-siwe
  Scenario: Consultar el saldo de un jugador distinto (solo publico)
    Given un jugador "player-42" autenticado
    When consulta el saldo de "player-99" (otro jugador) en la pantalla de matchmaking
    Then se muestra el balance solo si el otro jugador lo hizo público explícitamente
    And si no es público, se muestra "-" o "No revelado"

  @bdd @critical @auth-siwe
  Scenario: Intentar obtener el saldo sin estar autenticado
    Given un cliente sin conexión WS autenticada (sin SIWE)
    When intenta GET /api/wallet/balance
    Then el servidor rechaza con 401 { errorCode: "UNAUTHORIZED" }
    And no revela ningún balance (ni el de ningún jugador)

  @bdd @auth-siwe
  Scenario: Saldo muestra escrow en duelo activo
    Given un jugador "player-42" con balance total = 100 USDC
    And tiene 2 ESCROW (duelo activo): 1 USDC cada uno (2 USDC en escrow)
    When el jugador consulta su saldo disponible
    Then el worker devuelve { available: 98, escrowed: 2, total: 100 }
    And no puede retirar los 2 USDC en escrow mientras el duelo esté activo

  @bdd @auth-siwe
  Scenario: Saldo incluyendo reembolso de duelo cancelado
    Given un jugador "player-42" con escrow de 2 USDC en duelo DUEL-42
    And el jugador canceló el duelo exitosamente
    When el worker detecta DuelCancelled on-chain y procesa el reembolso
    Then el escrow de 2 USDC se libera de vuelta al balance "player-42"
    And se actualiza { available: 100, escrowed: 0, total: 100 }
    And se notifica { type: "duel-cancelled-refund", amount: 2 } por WS

  @bdd @auth-siwe
  Scenario: Balance muestra saldo "pending" durante depósito en confirmación
    Given un jugador "player-42" envía deposit 10 USDC con status "pending"
    When el jugador consulta balance antes de que la tx se confirme
    Then el worker devuelve { available: 90, pending: 10, projected: 100 }

  @bdd @auth-siwe
  Scenario: La tx de depósito falla — se elimina el pending
    Given un jugador "player-42" envía deposit 10 USDC con status "pending"
    When el jugador consulta balance antes de que la tx se confirme
    And la tx de depósito falla
    Then si la tx falla, se elimina el pending y se muestra { available: 90, pending: 0 }

  @bdd @auth-siwe
  Scenario: La tx de depósito se confirma — se actualiza el saldo disponible
    Given un jugador "player-42" envía deposit 10 USDC con status "pending"
    When el jugador consulta balance antes de que la tx se confirme
    And la tx de depósito se confirma
    Then si la tx se confirma, se actualiza a { available: 100, pending: 0 }
