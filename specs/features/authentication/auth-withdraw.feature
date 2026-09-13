Feature: Retiro USDC
  Como jugador
  Quiero retirar USDC del vault de CryptoDuels
  Para poder sacar mis fondos cuando lo necesite

  @bdd @critical @auth-siwe
  Scenario: Intentar retirar cuando hay un duelo activo (inDuel = true)
    Given un jugador "player-42" con saldo = 100 USDC
    And el jugador tiene un duelo activo (inDuel = true, escrowed 2 USDC)
    When el jugador intenta retirar 50 USDC del vault
    Then el vault reject con custom error "PlayerHasActiveDuel"
    And el vault balance del jugador es 100 USDC
