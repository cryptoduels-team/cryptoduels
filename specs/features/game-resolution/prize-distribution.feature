@bdd @prize-distribution
Feature: Distribución de premio y cálculo de tasas

  En CryptoDuels, cada duelo genera un pot (pozo) igual al doble del monto de entrada.
  La tasa se calcula sobre el pot con basis points del tier.
  El premio es pot - fee. La distribución on-chain ocurre en el contrato CryptoDuelsVault,
  con split de fee: 20% RON, 20% Treasury, 60% Ops.

  Los bps de esta feature son los de la tabla canónica docs/product/SPEC.md §4.1.
  No se copian aquí como fuente de verdad: el step los lee de TIERS
  (packages/shared/src/constants/tiers.ts), que es su espejo exacto. Los números
  del texto existen para que un humano pueda leer el escenario.

  Rules:
    - pot = entryAmount * 2
    - fee = (pot * feeBps) / 10000
    - prize = pot - fee
    - Fee split: RON 20%, Treasury 20%, Ops 60% (remainder from BigInt truncation goes to Ops)
    - Draw in skill games = refund ambos jugadores, 0 fee
    - Todos los cálculos usan BigInt (6 decimales USDC)

  Background:
    Given un duelo activo en tier Nano (1000 bps) con entryAmount = 1 USDC

  @bdd
Scenario: Distribución estándar — tier Standard (5% fee)
    Given un player "0x1111111111111111111111111111111111111111"
    And un player "0x2222222222222222222222222222222222222222"
    And el duelo usa tier "Standard" (500 bps, entry 10 USDC)
    When se resuelve la distribución de premio para el jugador "0x1111111111111111111111111111111111111111"
    Then el pot calculado es "20_000_000n" (20 USDC)
    And la tasa calculada es "1_000_000n" (1.00 USDC)
    And el premio calculado es "19_000_000n" (19.00 USDC)
    And el premio más la tasa suma el pot: "20_000_000n"

  @bdd
Scenario: Distribución — tier Nano (10% fee)
    Given el duelo usa tier "Nano" (1000 bps, entry 1 USDC)
    When se resuelve la distribución de premio para el jugador "0x1111111111111111111111111111111111111111"
    Then el pot calculado es "2_000_000n" (2 USDC)
    And la tasa calculada es "200_000n" (0.20 USDC)
    And el premio calculado es "1_800_000n" (1.80 USDC)
    And el premio más la tasa suma el pot: "2_000_000n"

  @bdd
Scenario: Distribución — tier Champion (2.5% fee)
    Given un player "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
    And un player "0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"
    And el duelo usa tier "Champion" (250 bps, entry 100 USDC)
    When se resuelve la distribución de premio para el jugador "0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"
    Then el pot calculado es "200_000_000n" (200 USDC)
    And la tasa calculada es "5_000_000n" (5.00 USDC)
    And el premio calculado es "195_000_000n" (195.00 USDC)
    And el premio más la tasa suma el pot: "200_000_000n"

  @bdd
Scenario: Distribución de empate — skill game
    Given un skill game como "Ajedrez" (gameType=3)
    And un empate en el duelo
    When se procesa el empate como draw on-chain

  @bdd
Scenario: Fee distribution — 20/20/60 split
    Given un fee total de "1_000_000n" (1.00 USDC, tier Standard)
    When se distribuye la fee entre wallets on-chain

  @bdd
Scenario: Fee distribution — remainder handling (BigInt truncation)
    Given un fee total de "1_000_999n" con remainder por truncación BigInt
    When se distribuye la fee con split 20/20/60

  @bdd
Scenario: Prize conservation invariant — todos los tiers conservan valor
    And para cada tier en [Nano, Micro, Standard, Pro, Elite, Champion]
    When se verifica el invariant: prize + fee == pot * 2

  @bdd
Scenario: BigInt precision — pool impar
    Given un pool de "3_000_000n" (3 USDC entero, exacto en BigInt)
    And un tier con feeBps = 500 (Standard)
    When se calcula fee y premio sobre pool impar
    Then la fee es "150_000n" (exacto: 3_000_000 * 500 / 10000)
    And el premio es "2_850_000n" (exacto: 3_000_000 - 150_000)
    And la suma prize + fee = pool: "3_000_000n"
    And no hay pérdida de precisión con BigInt

  @bdd
Scenario: BigInt precision — pool grande
    Given un pool de "500_000_000n" (500 USDC, pool grande)
    And un tier con feeBps = 300 (Elite)
    When se calcula fee y premio sobre pool grande
    Then la fee es "15_000_000n" (exacto: 500_000_000 * 300 / 10000)
    And el premio es "485_000_000n" (exacto: 500_000_000 - 15_000_000)
    And la suma prize + fee = pool: "500_000_000n"
    And no hay pérdida de precisión en pools grandes

  @bdd
Scenario: Fee mínimo — pool pequeño sin dust
    Given un pool de "2_000_000n" (2 USDC, mínimo del tier Nano)
    And un tier "Nano" con feeBps = 1000
    When se calcula fee mínima
    Then la fee es "200_000n" (0.20 USDC mínimo)
    And el premio es "1_800_000n" (1.80 USDC)
    And no hay problema de dust: fee > 0

  @bdd @game-resolution @prize-distribution
  Scenario: Distribución 95%/5% — VRF instant game (tier Pro, feeBps=400)
    Given un player "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
    And un player "0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"
    And el duelo usa tier "Pro" (400 bps, entry 25 USDC)
    When se resuelve la distribución de premio para el jugador "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
    Then el pot calculado es "50_000_000n" (50 USDC)
    And la tasa calculada es "2_000_000n" (2.00 USDC, 4% de 50 USDC)
    And el premio calculado es "48_000_000n" (48.00 USDC)
    And el premio más la tasa suma el pot: "50_000_000n"
    And el perdedor recibe: 0 satoshis (VRF win, no refund)

  @bdd @game-resolution @prize-distribution
  Scenario: Fee distribution — eventos on-chain FeeCollected
    Given un fee total de "1_000_000n" (1.00 USDC)
    And feeReceiverRON = "0x1000000000000000000000000000000000000000"
    And feeReceiverTreasury = "0x2000000000000000000000000000000000000000"
    And feeReceiverOps = "0x3000000000000000000000000000000000000000"
    When se distribuye la fee entre wallets on-chain

  @bdd @game-resolution @prize-distribution
  Scenario: Draw refund — eventos on-chain SkillDuelDraw
    Given un skill game como "Ajedrez" (gameType=3)
    And un empate en el duelo
    And entryAmount = 10_000_000 (10 USDC)
    When se procesa el empate como draw on-chain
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
      | Nano      | 1_000_000  | 1000   | 200_000     | 1_800_000     |
      | Micro     | 5_000_000  | 600    | 600_000     | 9_400_000     |
      | Standard  | 10_000_000 | 500    | 1_000_000   | 19_000_000    |
      | Pro       | 25_000_000 | 400    | 2_000_000   | 48_000_000    |
      | Elite     | 50_000_000 | 300    | 3_000_000   | 97_000_000    |
      | Champion  | 100_000_000| 250    | 5_000_000   | 195_000_000   |
