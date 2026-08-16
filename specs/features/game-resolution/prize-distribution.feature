@bdd @prize-distribution
Feature: Distribución de premio y cálculo de tasas

  En CryptoDuels, cada duelo genera un pot (pozo) igual al doble del monto de entrada.
  La tasa se calcula sobre el pot con basis points del tier.
  El premio es pot - fee. La distribución on-chain ocurre en el contrato CryptoDuelsVault,
  con split de fee: 20% RON, 20% Treasury, 60% Ops.

  Rules:
    - pot = entryAmount * 2
    - fee = (pot * feeBps) / 10000
    - prize = pot - fee
    - Fee split: RON 20%, Treasury 20%, Ops 60% (remainder from BigInt truncation goes to Ops)
    - Draw in skill games = refund ambos jugadores, 0 fee
    - Todos los cálculos usan BigInt (6 decimales USDC)

  Background:
    Given un duelo activo en tier Nano (500 bps) con entryAmount = 1 USDC

  @bdd
Scenario: Distribución estándar — tier Standard (3.5% fee)
    Given un player "0x1111111111111111111111111111111111111111"
    And un player "0x2222222222222222222222222222222222222222"
    And el duelo usa tier "Standard" (350 bps, entry 10 USDC)
    When se resuelve la distribución de premio para el jugador "0x1111111111111111111111111111111111111111"
    Then el pot calculado es "20_000_000n" (20 USDC)
    And la tasa calculada es "700_000n" (0.70 USDC)
    And el premio calculado es "19_300_000n" (19.30 USDC)
    And el premio más la tasa suma el pot: "20_000_000n"

  @bdd
Scenario: Distribución — tier Nano (5% fee)
    Given el duelo usa tier "Nano" (500 bps, entry 1 USDC)
    When se resuelve la distribución de premio para el jugador "0x1111111111111111111111111111111111111111"
    Then el pot calculado es "2_000_000n" (2 USDC)
    And la tasa calculada es "100_000n" (0.10 USDC)
    And el premio calculado es "1_900_000n" (1.90 USDC)
    And el premio más la tasa suma el pot: "2_000_000n"

  @bdd
Scenario: Distribución — tier Champion (2% fee)
    Given un player "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
    And un player "0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"
    And el duelo usa tier "Champion" (200 bps, entry 100 USDC)
    When se resuelve la distribución de premio para el jugador "0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"
    Then el pot calculado es "200_000_000n" (200 USDC)
    And la tasa calculada es "4_000_000n" (4.00 USDC)
    And el premio calculado es "196_000_000n" (196.00 USDC)
    And el premio más la tasa suma el pot: "200_000_000n"

  @bdd
Scenario: Distribución de empate — skill game
    Given un skill game como "Ajedrez" (gameType=3)
    And un empate en el duelo
    When se procesa el empate como draw on-chain
    Then ambos jugadores obtienen reembolso total: "1_000_000n" cada uno
    And la tasa es "0n" (0, sin fee en empate)
    And el pot total "2_000_000n" se devuelve íntegramente (0 fee)

  @bdd
Scenario: Fee distribution — 20/20/60 split
    Given un fee total de "700_000n" (0.70 USDC, tier Standard)
    When se distribuye la fee entre wallets on-chain
    Then la wallet RON recibe "140_000n" (20% de fee)
    And la wallet Treasury recibe "140_000n" (20% de fee)
    And la wallet Ops recibe "420_000n" (60% de fee)
    And la suma de las distribuciones iguala la fee total: "700_000n"

  @bdd
Scenario: Fee distribution — remainder handling (BigInt truncation)
    Given un fee total de "1_000_999n" con remainder por truncación BigInt
    When se distribuye la fee con split 20/20/60
    Then RON recibe "200_199n" (20% truncado)
    And Treasury recibe "200_199n" (20% truncado)
    And Ops recibe "600_601n" (60% + remainder)
    And la suma de las distribuciones iguala la fee total: "1_000_999n"

  @bdd
Scenario: Prize conservation invariant — todos los tiers conservan valor
    And para cada tier en [Nano, Micro, Standard, Pro, Elite, Champion]
    When se verifica el invariant: prize + fee == pot * 2
    Then el invariant se cumple para todos los tiers

  @bdd
Scenario: BigInt precision — pool impar
    Given un pool de "3_000_000n" (3 USDC entero, exacto en BigInt)
    And un tier con feeBps = 350 (Standard)
    When se calcula fee y premio sobre pool impar
    Then la fee es "105_000n" (exacto: 3_000_000 * 350 / 10000)
    And el premio es "2_895_000n" (exacto: 3_000_000 - 105_000)
    And la suma prize + fee = pool: "3_000_000n"
    And no hay pérdida de precisión con BigInt

  @bdd
Scenario: BigInt precision — pool grande
    Given un pool de "500_000_000n" (500 USDC, pool grande)
    And un tier con feeBps = 250 (Elite)
    When se calcula fee y premio sobre pool grande
    Then la fee es "12_500_000n" (exacto: 500_000_000 * 250 / 10000)
    And el premio es "487_500_000n" (exacto: 500_000_000 - 12_500_000)
    And la suma prize + fee = pool: "500_000_000n"
    And no hay pérdida de precisión en pools grandes

  @bdd
Scenario: Fee mínimo — pool pequeño sin dust
    Given un pool de "2_000_000n" (2 USDC, mínimo del tier Nano)
    And un tier "Nano" con feeBps = 500
    When se calcula fee mínima
    Then la fee es "100_000n" (0.10 USDC mínimo)
    And el premio es "1_900_000n" (1.90 USDC)
    And no hay problema de dust: fee > 0

  @bdd @game-resolution @prize-distribution
  Scenario: Distribución 97%/3% — VRF instant game (tier Pro, feeBps=300)
    Given un player "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
    And un player "0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"
    And el duelo usa tier "Pro" (300 bps, entry 25 USDC)
    When se resuelve la distribución de premio para el jugador "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
    Then el pot calculado es "50_000_000n" (50 USDC)
    And la tasa calculada es "1_500_000n" (1.50 USDC, 3% de 50 USDC)
    And el premio calculado es "48_500_000n" (48.50 USDC)
    And el premio más la tasa suma el pot: "50_000_000n"
    And el perdedor recibe: 0 satoshis (VRF win, no refund)

  @bdd @game-resolution @prize-distribution
  Scenario: Fee distribution — eventos on-chain FeeCollected
    Given un fee total de "700_000n" (0.70 USDC)
    And feeReceiverRON = "0x1000000000000000000000000000000000000000"
    And feeReceiverTreasury = "0x2000000000000000000000000000000000000000"
    And feeReceiverOps = "0x3000000000000000000000000000000000000000"
    When se distribuye la fee entre wallets on-chain
    Then la wallet RON recibe "140_000n" (20% de fee)
    And la wallet Treasury recibe "140_000n" (20% de fee)
    And la wallet Ops recibe "420_000n" (60% de fee)
    And se emite FeesAccumulated(feeReceiverRON, 140_000)
    And se emite FeesAccumulated(feeReceiverTreasury, 140_000)
    And se emite FeesAccumulated(feeReceiverOps, 420_000)

  @bdd @game-resolution @prize-distribution
  Scenario: Draw refund — eventos on-chain SkillDuelDraw
    Given un skill game como "Ajedrez" (gameType=3)
    And un empate en el duelo
    And entryAmount = 10_000_000 (10 USDC)
    When se procesa el empate como draw on-chain
    Then cada jugador recibe 10_000_000 satoshis de vuelta
    And la tasa es "0n" (0, sin fee en empate)
    And se emite SkillDuelDraw on-chain

  @bdd @game-resolution @prize-distribution
  Scenario Outline: Fee por tier — validación de fórmula
    Given un duelo con tier "<tierName>" y entryAmount = <entry> satoshis
    And feeBps = <feeBps>
    When se calcula el fee
    Then fee = <expectedFee> satoshis
    And prize = <expectedPrize> satoshis

    Examples:
      | tierName  | entry      | feeBps | expectedFee | expectedPrize |
      | Nano      | 1_000_000  | 500    | 100_000     | 1_900_000     |
      | Micro     | 5_000_000  | 400    | 400_000     | 9_600_000     |
      | Standard  | 10_000_000 | 350    | 700_000     | 19_300_000    |
      | Pro       | 25_000_000 | 300    | 1_500_000   | 48_500_000    |
      | Elite     | 50_000_000 | 250    | 2_500_000   | 97_500_000    |
      | Champion  | 100_000_000| 200    | 4_000_000   | 196_000_000   |n
