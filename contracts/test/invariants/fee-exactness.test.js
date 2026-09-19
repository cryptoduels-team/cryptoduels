import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { parseUnits } from 'viem';
import { TIER_1, TIER_2, TIER_3 } from '../helpers/constants.js';
import { resolveDuelWithSeed } from '../helpers/duels.js';
import { withDepositsFixture } from '../helpers/fixtures.js';
/**
 * Invariant: fee == (2 * entryAmount * feeBps) / 10000
 *
 * The fee is calculated on the TOTAL pot (2x entry), not per-player.
 * Formula: fee = (pot * feeBps) / 10000 where pot = 2 * entryAmount
 *
 * Prize = pot - fee. No dust should be lost (fee + prize == pot).
 */
/** Helper: create duel for a specific tier and resolve, returning balance deltas */
async function createAndResolveDuel(base, tierId) {
    const { vault, vrfCoordinator, operator, player1, player2, feeRON, feeTreasury, feeOps } = base;
    const p1BalBefore = await vault.read.balances([player1.account.address]);
    const p2BalBefore = await vault.read.balances([player2.account.address]);
    // Create duel (CoinFlip = gameType 0)
    await vault.write.createDuel([player1.account.address, player2.account.address, 0, tierId], {
        account: operator.account,
        value: parseUnits('0.02', 18),
    });
    const duelId = await vault.read.duelCounter();
    // Resolve with seed=0 -> player1 wins
    await resolveDuelWithSeed({ vault, vrfCoordinator, duelId, seed: 0n });
    const p1BalAfter = await vault.read.balances([player1.account.address]);
    const p2BalAfter = await vault.read.balances([player2.account.address]);
    const ronFees = await vault.read.accumulatedFees([feeRON.account.address]);
    const treasuryFees = await vault.read.accumulatedFees([feeTreasury.account.address]);
    const opsFees = await vault.read.accumulatedFees([feeOps.account.address]);
    const totalFees = ronFees + treasuryFees + opsFees;
    return {
        p1Delta: p1BalAfter - p1BalBefore, // Should be prize - entry = prize - amount
        p2Delta: p2BalAfter - p2BalBefore, // Should be -entry (lost)
        totalFees,
    };
}
describe('INV-FeeExactness (example-based)', () => {
    it('Tier 1: 5 USDC entry, 400 bps -> fee = 0.40, prize = 9.60', async () => {
        const base = await withDepositsFixture();
        const { p1Delta, p2Delta, totalFees } = await createAndResolveDuel(base, TIER_1.id);
        const entry = TIER_1.amount; // 5_000_000 (5 USDC)
        const pot = entry * 2n; // 10_000_000 (10 USDC)
        const expectedFee = (pot * BigInt(TIER_1.feeBps)) / 10000n; // 400_000 (0.40 USDC)
        const expectedPrize = pot - expectedFee; // 9_600_000 (9.60 USDC)
        // Fee exactness
        assert.equal(totalFees, expectedFee, `Fee should be ${expectedFee}, got ${totalFees}`);
        assert.equal(expectedFee, parseUnits('0.4', 6));
        // Prize exactness: winner gains (prize - entry)
        assert.equal(p1Delta, expectedPrize - entry, 'Winner delta = prize - entry');
        // Loser loses exactly entry
        assert.equal(p2Delta, -entry, 'Loser delta = -entry');
        // No dust: fee + prize == pot
        assert.equal(totalFees + expectedPrize, pot, 'fee + prize must equal pot');
    });
    it('Tier 2: 25 USDC entry, 300 bps -> fee = 1.50, prize = 48.50', async () => {
        const base = await withDepositsFixture();
        const { p1Delta, p2Delta, totalFees } = await createAndResolveDuel(base, TIER_2.id);
        const entry = TIER_2.amount; // 25_000_000 (25 USDC)
        const pot = entry * 2n; // 50_000_000 (50 USDC)
        const expectedFee = (pot * BigInt(TIER_2.feeBps)) / 10000n; // 1_500_000 (1.50 USDC)
        const expectedPrize = pot - expectedFee; // 48_500_000 (48.50 USDC)
        assert.equal(totalFees, expectedFee, `Fee should be ${expectedFee}, got ${totalFees}`);
        assert.equal(expectedFee, parseUnits('1.5', 6));
        assert.equal(p1Delta, expectedPrize - entry, 'Winner delta = prize - entry');
        assert.equal(p2Delta, -entry, 'Loser delta = -entry');
        assert.equal(totalFees + expectedPrize, pot, 'fee + prize must equal pot');
    });
    it('Tier 3: 100 USDC entry, 200 bps -> fee = 4.00, prize = 196.00', async () => {
        // Need more deposits for tier 3 (100 USDC entry requires 100 USDC balance)
        const base = await withDepositsFixture();
        const { p1Delta, p2Delta, totalFees } = await createAndResolveDuel(base, TIER_3.id);
        const entry = TIER_3.amount; // 100_000_000 (100 USDC)
        const pot = entry * 2n; // 200_000_000 (200 USDC)
        const expectedFee = (pot * BigInt(TIER_3.feeBps)) / 10000n; // 4_000_000 (4.00 USDC)
        const expectedPrize = pot - expectedFee; // 196_000_000 (196.00 USDC)
        assert.equal(totalFees, expectedFee, `Fee should be ${expectedFee}, got ${totalFees}`);
        assert.equal(expectedFee, parseUnits('4', 6));
        assert.equal(p1Delta, expectedPrize - entry, 'Winner delta = prize - entry');
        assert.equal(p2Delta, -entry, 'Loser delta = -entry');
        assert.equal(totalFees + expectedPrize, pot, 'fee + prize must equal pot');
    });
});
//# sourceMappingURL=fee-exactness.test.js.map