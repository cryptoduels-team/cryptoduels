Feature: Resolucion de juegos instantaneos con VRF

  As el sistema del vault
  Quiero resolver duelos instantaneos con VRF
  Para distribuir premios de forma verificable y justa

  Background:
    Given un duelo ACTIVE DUEL-1

  @bdd @game-resolution @vrf
  Scenario: VRF request — createDuel solicita VRF para instant game CoinFlip
    Given un duelo ACTIVE DUEL-1 ENTRE "0x0000000000000000000000000000000000000001" (P1) Y "0x0000000000000000000000000000000000000002" (P2)
    And gameType = COIN_FLIP (0)
    When createDuel() se ejecuta para instant game
    Then el vault solicita VRF randomness (reqHash != bytes32(0))
    And vrfRequestToDuelId[reqHash] = DUEL-1
    And duel.vrfRequestHash = reqHash (bytes32 no nulo)
    And duel.status = ACTIVE

  @bdd @game-resolution @vrf
  Scenario: VRF callback — resolve distribuye prize al ganador
    Given un duelo ACTIVE DUEL-1 ENTRE "0x0000000000000000000000000000000000000001" (P1) Y "0x0000000000000000000000000000000000000002" (P2)
    And gameType = COIN_FLIP (0)
    And entryAmount = 1000000 (1 USDC)
    And feeBps = 300 (3%)
    When VRF callback: reqHash → randomSeed = 42
    Then GameResolver.resolve(COIN_FLIP, 42) retorna winner = 1
    And winnerAddr = P1 (0x0000000000000000000000000000000000000001)
    And pot = 2000000, fee = 60000, prize = 1940000
    And balances[P1] += 1940000
    And duel.status = RESOLVED
    And se emite DuelResolved(DUEL-1, P1, 42, COIN_FLIP, 1940000, 60000)

  @bdd @game-resolution @vrf
  Scenario: VRF callback — late callback (duelo ya no ACTIVE)
    Given un duelo DUEL-1 en estado RESOLVED (ya resuelto)
    And vrfRequestToDuelId[reqHash] = DUEL-1 (mapeo vigente)
    When VRF callback llega tarde: reqHash → randomSeed = 999
    Then _fulfillRandomSeed verifica: duel.status != ACTIVE
    And se ejecuta late-callback path: delete vrfRequestToDuelId[reqHash]
    And se emite LateVrfCallback(DUEL-1, reqHash, RESOLVED)
    And duel.status permanece RESOLVED (sin cambios)
    And no se distribuye premio (ya distribuido)

  @bdd @game-resolution @vrf
  Scenario: VRF — CoinFlip seed interpretation (seed % 2 → winner)
    Given un duelo ACTIVE DUEL-1 con gameType = COIN_FLIP (0)
    When GameResolver.resolve(COIN_FLIP, seed=0) se ejecuta
    Then p1_value = 0 % 2 = 0 → P1 gana (par = 0 → player1)
    And winner = 1

    When GameResolver.resolve(COIN_FLIP, seed=1) se ejecuta
    Then p1_value = 1 % 2 = 1 → P2 gana (impar = 1 → player2)
    And winner = 2

    When GameResolver.resolve(COIN_FLIP, seed=42) se ejecuta
    Then p1_value = 42 % 2 = 0 → P1 gana (par = 0 → player1)
    And winner = 1

    When GameResolver.resolve(COIN_FLIP, seed=115792089237316195423570985008687907853269984665640564039457584007913129639935) se ejecuta (max uint256)
    Then max_uint256 % 2 = 1 → P2 gana (impar → player2)
    And winner = 2

  @bdd @game-resolution @vrf
  Scenario: VRF — Dice seed interpretation (P1 = seed%6+1, P2 = (seed>>8)%6+1, tiebreaker = (seed>>16)%2)
    Given un duelo ACTIVE DUEL-1 con gameType = DICE (1)
    When GameResolver.resolve(DICE, seed=0x00000000000000000000000000000001) se ejecuta
    Then p1 = (1 % 6) + 1 = 2, p2 = (0 % 6) + 1 = 1 → P1 > P2
    And tiebreaker = (0 >> 16) % 2 = 0 → P1 gana
    And winner = 1

    When GameResolver.resolve(DICE, seed=0x00010000000000000000000000000001) se ejecuta
    Then p1 = (5 % 6) + 1 = 6, p2 = (4 % 6) + 1 = 5 → P1 > P2
    And winner = 1

    When GameResolver.resolve(DICE, seed=0x00000100000000000000000000000001) se ejecuta
    Then p1 = (5 % 6) + 1 = 6, p2 = (4 % 6) + 1 = 5 → P1 > P2
    And p1 = (seed % 6) + 1 = (5 % 6) + 1 = 6, p2 = ((seed >> 8) % 6) + 1 = (4 % 6) + 1 = 5
    And winner = 1

    When GameResolver.resolve(DICE, seed=0x00000000000000000000000000000002) se ejecuta
    Then p1 = (2 % 6) + 1 = 3, p2 = (0 % 6) + 1 = 1 → P1 > P2
    And winner = 1

    When GameResolver.resolve(DICE, seed=0x00010000000000000000000000000002) se ejecuta
    Then p1 = (0 % 6) + 1 = 1, p2 = (4 % 6) + 1 = 5 → P2 > P1 (no empate)
    And winner = 2

  @bdd @game-resolution @vrf
  Scenario: VRF — HigherLower seed interpretation (P1 = seed%100+1, P2 = (seed>>8)%100+1, tiebreaker = (seed>>16)%2)
    Given un duelo ACTIVE DUEL-1 con gameType = HIGHER_LOWER (2)
    When GameResolver.resolve(HIGHER_LOWER, seed=0x00000000000000000000000000000001) se ejecuta
    Then p1 = (1 % 100) + 1 = 2, p2 = (0 % 100) + 1 = 1 → P1 > P2
    And winner = 1

    When GameResolver.resolve(HIGHER_LOWER, seed=0x00000000000000000000000000000002) se ejecuta
    Then p1 = (2 % 100) + 1 = 3, p2 = (0 % 100) + 1 = 1 → P1 > P2
    And winner = 1

    When GameResolver.resolve(HIGHER_LOWER, seed=0x00640000000000000000000000000002) se ejecuta
    Then p1 = (2 % 100) + 1 = 3, p2 = (0 % 100) + 1 = 1 → P1 > P2
    And winner = 1

    When GameResolver.resolve(HIGHER_LOWER, seed=0x00000000000000000000000000000000) se ejecuta
    Then p1 = (0 % 100) + 1 = 1, p2 = (0 % 100) + 1 = 1 → empate
    And tiebreaker = (0 >> 16) % 2 = 0 → P1 gana
    And winner = 1

  @bdd @game-resolution @vrf
  Scenario: VRF — skill game skip (Chess createDuel → NO VRF request, reqHash = bytes32(0))
    Given un duelo ACTIVE DUEL-1 ENTRE "0x0000000000000000000000000000000000000001" (P1) Y "0x0000000000000000000000000000000000000002" (P2)
    And gameType = CHESS (3)
    And isSkillGameType[CHESS] = true
    When createDuel() se ejecuta para skill game
    Then NO se solicita VRF (reqHash = bytes32(0))
    And vrfRequestToDuelId[bytes32(0)] no se setea
    And duel.vrfRequestHash = bytes32(0)
    And duel.status = ACTIVE
    And resolution via operator resolveSkillDuel() (no VRF)

  @bdd @game-resolution @vrf
  Scenario: VRF — tiebreaker resolution (valores iguales → bit 16 decide)
    Given un duelo ACTIVE DUEL-1 con gameType = DICE (1)
    And entryAmount = 2000000 (2 USDC)
    When GameResolver.resolve(DICE, seed=0x00010000000000000000000000000001) se ejecuta
    Then p1 = (5 % 6) + 1 = 6, p2 = (4 % 6) + 1 = 5 → P1 > P2
    And tiebreaker = (79228162514264337593543950336 >> 16) % 2 = 0 → P1 gana
    And winner = 1

    When GameResolver.resolve(DICE, seed=0x00020000000000000000000000000002) se ejecuta
    Then p1 = (4 % 6) + 1 = 5, p2 = (2 % 6) + 1 = 3 → P1 > P2
    And tiebreaker = (158456325028528675187087900672 >> 16) % 2 = 0 → P1 gana
    And winner = 1

    When GameResolver.resolve(DICE, seed=0x00030000000000000000000000000003) se ejecuta
    Then p1 = (3 % 6) + 1 = 4, p2 = (0 % 6) + 1 = 1 → P1 > P2
    And tiebreaker = (237684487542793012780631851008 >> 16) % 2 = 0 → P1 gana
    And winner = 1

    When GameResolver.resolve(HIGHER_LOWER, seed=0x00010001000000000000000000000000) se ejecuta
    Then p1 = (32 % 100) + 1 = 33, p2 = (72 % 100) + 1 = 73 → P2 > P1
    And winner = 2

  @bdd @game-resolution @vrf
  Scenario: VRF — winner is always 1 or 2 (NEVER 0)
    Given un duelo ACTIVE DUEL-1 con gameType = COIN_FLIP (0)
    When GameResolver.resolve(COIN_FLIP, seed=0) se ejecuta
    Then winner = 1 (valid)

    When GameResolver.resolve(COIN_FLIP, seed=1) se ejecuta
    Then winner = 2 (valid)

    Given un duelo ACTIVE DUEL-1 con gameType = DICE (1)
    When GameResolver.resolve(DICE, seed=0) se ejecuta
    Then winner = 1 (valid, tiebreaker resolves)

    When GameResolver.resolve(DICE, seed=42) se ejecuta
    Then winner = 1 or 1 (valid, no zero)

    When GameResolver.resolve(DICE, seed=115792089237316195423570985008687907853269984665640564039457584007913129639935) se ejecuta (max uint256)
    Then winner = 2 or 2 (valid, never 0)

    Given un duelo ACTIVE DUEL-1 con gameType = HIGHER_LOWER (2)
    When GameResolver.resolve(HIGHER_LOWER, seed=0) se ejecuta
    Then winner = 1 (valid, tiebreaker resolves)

    When GameResolver.resolve(HIGHER_LOWER, seed=999) se ejecuta
    Then winner = 1 or 1 (valid, no zero)

  @bdd @game-resolution @vrf
  Scenario: VRF timeout — 60s sin callback, cancela duelo y refund
    Given un duelo ACTIVE (VRF_PENDING) creado hace 60 segundos
    When el VRF callback no llega después de 60s (timeout)
    Then el worker cancela el duelo (status = CANCELLED)
    And libera el escrow de vuelta a ambos jugadores (2 USDC cada uno)
    And emite on-chain event: DuelCancelled(player1, reason: "vrf-timeout")
    And emite on-chain event: DuelCancelled(player2, reason: "vrf-timeout")
    And notifica { type: "duel-cancelled", reason: "vrf-timeout" } a ambos jugadores

  @bdd @game-resolution @vrf
  Scenario: VRF request — gas payment on-chain
    Given un jugador invocó createDuel() on-chain con gameType COIN_FLIP
    When el Vault registra el duelo y solicita VRF seed
    Then el worker envía msg.value = VRF.gasPriceToFulfill (30 gwei base fee)
    And el worker entra en estado VRF_PENDING (esperando callback)
    And se registra { event: "vrf", action: "request_sent", gasPrice: "30 gwei" }

  @bdd @game-resolution @vrf
  Scenario: VRF request ID se mapea al duelId
    Given un duelo ACTIVE con duelId = 42
    When el Vault solicita VRF seed
    Then el vrfRequestHash se almacena en vrfRequestToDuelId mapping
    And el mapping permite resolver el duelId desde el requestHash en el callback