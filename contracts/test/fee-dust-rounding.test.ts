import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { parseUnits } from "viem";
import { deployFixture } from "./helpers/fixtures.js";

/**
 * Fee dust rounding in the 20/20/60 _distributeFee split.
 *
 * Formula: feeRON = fee * 2000 / 10000, feeTreasury = same, feeOps = fee - feeRON - feeTreasury.
 * The ops receiver absorbs any rounding dust so feeRON + feeTreasury + feeOps == fee exactly.
 *
 * We create custom tiers that produce odd fee values to stress the rounding.
 */

/** Deploy, deposit enough for both players, configure a custom tier, create + resolve a duel. */
async function createAndResolveWithFee(
  feeBps: number,
  entryAmount: bigint
): Promise<{
  totalFee: bigint;
  feeRON: bigint;
  feeTreasury: bigint;
  feeOps: bigint;
}> {
  const base = await deployFixture();
  const { vault, usdc, vrfCoordinator, owner, operator, player1, player2, feeRON, feeTreasury, feeOps } = base;

  // Mint extra if needed
  const needed = entryAmount * 2n; // each player needs entryAmount
  await usdc.write.mint([player1.account.address, needed]);
  await usdc.write.mint([player2.account.address, needed]);
  await usdc.write.approve([vault.address, needed], { account: player1.account });
  await usdc.write.approve([vault.address, needed], { account: player2.account });

  // Deposit
  await vault.write.deposit([entryAmount], { account: player1.account });
  await vault.write.deposit([entryAmount], { account: player2.account });

  // Configure custom tier (id=10)
  await vault.write.setTier([10, entryAmount, feeBps, true], { account: owner.account });

  // Create duel
  await vault.write.createDuel(
    [player1.account.address, player2.account.address, 0, 10],
    { account: operator.account, value: parseUnits("0.02", 18) }
  );

  const duelId = await vault.read.duelCounter();
  const duel = await vault.read.duels([duelId]);
  const reqHash = duel[7];

  // Resolve — seed 0 → player1 wins
  await vrfCoordinator.write.fulfillRandomSeed([vault.address, reqHash, 0n]);

  const ronFees = await vault.read.accumulatedFees([feeRON.account.address]);
  const treasuryFees = await vault.read.accumulatedFees([feeTreasury.account.address]);
  const opsFees = await vault.read.accumulatedFees([feeOps.account.address]);

  return {
    totalFee: ronFees + treasuryFees + opsFees,
    feeRON: ronFees,
    feeTreasury: treasuryFees,
    feeOps: opsFees,
  };
}

describe("Fee Dust Rounding: 20/20/60 _distributeFee Split", () => {
  it("odd fee amount: sum of splits equals total fee exactly", async () => {
    // Entry = 500_001 (0.500001 USDC), feeBps = 100 (1%)
    // pot = 1_000_002, fee = (1_000_002 * 100) / 10000 = 10_000 (integer, but let's try weirder)
    // Use feeBps = 333 to force odd fee: pot = 1_000_002, fee = (1_000_002 * 333) / 10000 = 33_300
    // Still even. Use entry = 500_003: pot = 1_000_006, fee = (1_000_006 * 333) / 10000 = 33_301
    // feeRON = 33_301 * 2000 / 10000 = 6660, feeTreasury = 6660, feeOps = 33_301 - 6660 - 6660 = 19981
    // 6660 + 6660 + 19981 = 33_301 ✓
    const { totalFee, feeRON, feeTreasury, feeOps } =
      await createAndResolveWithFee(333, 500_003n);

    const expectedPot = 500_003n * 2n;
    const expectedFee = (expectedPot * 333n) / 10_000n;

    assert.equal(totalFee, expectedFee, "Total fee matches formula");
    assert.equal(
      feeRON + feeTreasury + feeOps,
      totalFee,
      "RON + Treasury + Ops == totalFee (no dust lost)"
    );
    // Ops absorbs remainder
    assert.equal(feeOps, totalFee - feeRON - feeTreasury, "Ops absorbs remainder");
  });

  it("minimum fee (1 wei): 20% of 1 = 0, ops absorbs all", async () => {
    // We need a tier where fee = 1 wei USDC.
    // fee = (pot * feeBps) / 10000 = 1 → pot * feeBps = 10000
    // pot = 2 * entry. Let entry = 5000, feeBps = 1 → pot = 10000, fee = (10000*1)/10000 = 1
    const { totalFee, feeRON, feeTreasury, feeOps } =
      await createAndResolveWithFee(1, 5_000n);

    assert.equal(totalFee, 1n, "Fee should be exactly 1 wei");
    assert.equal(feeRON, 0n, "20% of 1 rounds down to 0");
    assert.equal(feeTreasury, 0n, "20% of 1 rounds down to 0");
    assert.equal(feeOps, 1n, "Ops absorbs the entire 1 wei");
  });

  it("fee = 3: rounding dust — 20% of 3 = 0, ops absorbs all", async () => {
    // fee = 3 → pot * feeBps / 10000 = 3
    // entry = 5000, feeBps = 3 → pot = 10000, fee = (10000*3)/10000 = 3
    const { totalFee, feeRON, feeTreasury, feeOps } =
      await createAndResolveWithFee(3, 5_000n);

    assert.equal(totalFee, 3n, "Fee should be exactly 3 wei");
    // 3 * 2000 / 10000 = 0 (integer division)
    assert.equal(feeRON, 0n, "20% of 3 = 0 (truncated)");
    assert.equal(feeTreasury, 0n, "20% of 3 = 0 (truncated)");
    assert.equal(feeOps, 3n, "Ops absorbs all 3 wei");
  });

  it("large fee (999_999_999): verify no loss in split", async () => {
    // entry = 500_000_000 (500 USDC), feeBps = 999 → pot = 1_000_000_000
    // fee = (1_000_000_000 * 999) / 10000 = 99_900_000
    // feeRON = 99_900_000 * 2000 / 10000 = 19_980_000
    // feeTreasury = 19_980_000
    // feeOps = 99_900_000 - 19_980_000 - 19_980_000 = 59_940_000
    const { totalFee, feeRON, feeTreasury, feeOps } =
      await createAndResolveWithFee(999, 500_000_000n);

    const expectedPot = 500_000_000n * 2n;
    const expectedFee = (expectedPot * 999n) / 10_000n;

    assert.equal(totalFee, expectedFee, "Fee matches formula for large amount");
    assert.equal(
      feeRON + feeTreasury + feeOps,
      totalFee,
      "No dust lost in large fee split"
    );
    // RON and Treasury should be equal (both 20%)
    assert.equal(feeRON, feeTreasury, "RON and Treasury splits should be equal");
  });
});
