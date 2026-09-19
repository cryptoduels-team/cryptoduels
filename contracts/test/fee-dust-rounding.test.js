import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { parseUnits } from 'viem';
import { DUEL_FIELD } from './helpers/constants.js';
import { deployFixture } from './helpers/fixtures.js';
/**
 * Fee dust rounding in the 20/20/60 _distributeFee split.
 *
 * Formula: feeRON = fee * 2000 / 10000, feeTreasury = same, feeOps = fee - feeRON - feeTreasury.
 * The ops receiver absorbs any rounding dust so feeRON + feeTreasury + feeOps == fee exactly.
 *
 * We create custom tiers that produce odd fee values to stress the rounding.
 */
/** Deploy, deposit enough for both players, configure a custom tier, create + resolve a duel. */
async function createAndResolveWithFee(feeBps, entryAmount) {
    const base = await deployFixture();
    const { vault, usdc, vrfCoordinator, owner, operator, player1, player2, feeRON, feeTreasury, feeOps, } = base;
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
    await vault.write.createDuel([player1.account.address, player2.account.address, 0, 10], {
        account: operator.account,
        value: parseUnits('0.02', 18),
    });
    const duelId = await vault.read.duelCounter();
    const duel = await vault.read.duels([duelId]);
    const reqHash = duel[DUEL_FIELD.vrfRequestHash];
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
describe('Fee Dust Rounding: 20/20/60 _distributeFee Split', () => {
    it('fee with truncation dust: 20% split truncates, ops absorbs remainder', async () => {
        // entry = 10_001 (0.010001 USDC), feeBps = 333
        // pot = 20_002, fee = (20_002 * 333) / 10000 = 6_660_666 / 10000 = 666
        // feeRON = 666 * 2000 / 10000 = 1_332_000 / 10000 = 133 (truncated from 133.2)
        // feeTreasury = 133
        // feeOps = 666 - 133 - 133 = 400
        // 133 + 133 + 400 = 666 ✓  — 20% truncation produces 0.2 dust per split
        const { totalFee, feeRON, feeTreasury, feeOps } = await createAndResolveWithFee(333, 10001n);
        const expectedPot = 10001n * 2n;
        const expectedFee = (expectedPot * 333n) / 10000n;
        assert.equal(totalFee, expectedFee, 'Total fee matches formula');
        assert.equal(totalFee, 666n, 'Fee should be 666 (not divisible by 5 → truncation dust)');
        assert.equal(feeRON + feeTreasury + feeOps, totalFee, 'RON + Treasury + Ops == totalFee (no dust lost)');
        // Independent computation: ops = fee - 2 * floor(fee * 2000 / 10000)
        const expectedOps = expectedFee - 2n * ((expectedFee * 2000n) / 10000n);
        assert.equal(feeOps, expectedOps, 'Ops absorbs remainder correctly');
    });
    it('minimum fee (1 wei): 20% of 1 = 0, ops absorbs all', async () => {
        // We need a tier where fee = 1 wei USDC.
        // fee = (pot * feeBps) / 10000 = 1 → pot * feeBps = 10000
        // pot = 2 * entry. Let entry = 5000, feeBps = 1 → pot = 10000, fee = (10000*1)/10000 = 1
        const { totalFee, feeRON, feeTreasury, feeOps } = await createAndResolveWithFee(1, 5000n);
        assert.equal(totalFee, 1n, 'Fee should be exactly 1 wei');
        assert.equal(feeRON, 0n, '20% of 1 rounds down to 0');
        assert.equal(feeTreasury, 0n, '20% of 1 rounds down to 0');
        assert.equal(feeOps, 1n, 'Ops absorbs the entire 1 wei');
    });
    it('fee = 3: rounding dust — 20% of 3 = 0, ops absorbs all', async () => {
        // fee = 3 → pot * feeBps / 10000 = 3
        // entry = 5000, feeBps = 3 → pot = 10000, fee = (10000*3)/10000 = 3
        const { totalFee, feeRON, feeTreasury, feeOps } = await createAndResolveWithFee(3, 5000n);
        assert.equal(totalFee, 3n, 'Fee should be exactly 3 wei');
        // 3 * 2000 / 10000 = 0 (integer division)
        assert.equal(feeRON, 0n, '20% of 3 = 0 (truncated)');
        assert.equal(feeTreasury, 0n, '20% of 3 = 0 (truncated)');
        assert.equal(feeOps, 3n, 'Ops absorbs all 3 wei');
    });
    it('large fee (99_900_000): verify no loss in split', async () => {
        // entry = 500_000_000 (500 USDC), feeBps = 999 → pot = 1_000_000_000
        // fee = (1_000_000_000 * 999) / 10000 = 99_900_000
        // feeRON = 99_900_000 * 2000 / 10000 = 19_980_000
        // feeTreasury = 19_980_000
        // feeOps = 99_900_000 - 19_980_000 - 19_980_000 = 59_940_000
        const { totalFee, feeRON, feeTreasury, feeOps } = await createAndResolveWithFee(999, 500000000n);
        const expectedPot = 500000000n * 2n;
        const expectedFee = (expectedPot * 999n) / 10000n;
        assert.equal(totalFee, expectedFee, 'Fee matches formula for large amount');
        assert.equal(feeRON + feeTreasury + feeOps, totalFee, 'No dust lost in large fee split');
        // RON and Treasury should be equal (both 20%)
        assert.equal(feeRON, feeTreasury, 'RON and Treasury splits should be equal');
        // Independent ops computation
        const expectedOps = expectedFee - 2n * ((expectedFee * 2000n) / 10000n);
        assert.equal(feeOps, expectedOps, 'Ops absorbs remainder correctly');
    });
});
//# sourceMappingURL=fee-dust-rounding.test.js.map