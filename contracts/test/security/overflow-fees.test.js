import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { parseUnits } from 'viem';
import { resolveDuelWithSeed } from '../helpers/duels.js';
import { deployFixture } from '../helpers/fixtures.js';
/**
 * Security: Fee calculation edge cases — overflow and underflow.
 *
 * Fee formula: fee = (pot * feeBps) / 10000, where pot = 2 * entryAmount
 *
 * Edge cases:
 * - Minimum entry: very small amount where fee could underflow to 0
 * - Maximum reasonable entry: large amounts that should not overflow
 * - Zero fee: feeBps = 0 should result in exactly 0 fee
 *
 * The contract uses uint256, so overflow is not possible for reasonable amounts.
 * However, we verify that the math is correct at the boundaries.
 */
describe('Security: Fee Overflow/Underflow', () => {
    it('minimum entry amount (1 USDC): no underflow, fee rounds to expected value', async () => {
        const { vault, usdc, vrfCoordinator, owner, operator, player1, player2, feeRON, feeTreasury, feeOps, } = await deployFixture();
        // Configure a tier with minimum amount (1 USDC = 1_000_000 raw)
        const minAmount = parseUnits('1', 6); // 1 USDC
        const feeBps = 400; // 4%
        await vault.write.setTier([10, minAmount, feeBps, true], { account: owner.account });
        // Deposit and create duel
        const depositAmount = parseUnits('10', 6);
        await usdc.write.mint([player1.account.address, depositAmount]);
        await usdc.write.mint([player2.account.address, depositAmount]);
        await usdc.write.approve([vault.address, depositAmount], { account: player1.account });
        await usdc.write.approve([vault.address, depositAmount], { account: player2.account });
        await vault.write.deposit([depositAmount], { account: player1.account });
        await vault.write.deposit([depositAmount], { account: player2.account });
        await vault.write.createDuel([player1.account.address, player2.account.address, 0, 10], {
            account: operator.account,
            value: parseUnits('0.02', 18),
        });
        await resolveDuelWithSeed({ vault, vrfCoordinator, duelId: 1n, seed: 0n });
        // pot = 2 * 1_000_000 = 2_000_000
        // fee = 2_000_000 * 400 / 10000 = 80_000 (0.08 USDC)
        // prize = 2_000_000 - 80_000 = 1_920_000
        const totalFees = (await vault.read.accumulatedFees([feeRON.account.address])) +
            (await vault.read.accumulatedFees([feeTreasury.account.address])) +
            (await vault.read.accumulatedFees([feeOps.account.address]));
        const expectedFee = (minAmount * 2n * BigInt(feeBps)) / 10000n;
        assert.equal(totalFees, expectedFee, `Fee should be ${expectedFee}, got ${totalFees}`);
        assert.ok(totalFees > 0n, 'Fee should not underflow to 0');
        // Verify no dust lost
        const p1Bal = await vault.read.balances([player1.account.address]);
        const prize = p1Bal - (depositAmount - minAmount); // balance - (deposit - entry)
        assert.equal(prize + totalFees, minAmount * 2n, 'prize + fee must equal pot');
    });
    it('maximum reasonable entry (10000 USDC): no overflow in fee calculation', async () => {
        const { vault, usdc, vrfCoordinator, owner, operator, player1, player2, feeRON, feeTreasury, feeOps, } = await deployFixture();
        // Configure a tier with large amount
        const largeAmount = parseUnits('10000', 6); // 10,000 USDC
        const feeBps = 400; // 4%
        await vault.write.setTier([11, largeAmount, feeBps, true], { account: owner.account });
        // Fund players generously
        const depositAmount = parseUnits('20000', 6);
        await usdc.write.mint([player1.account.address, depositAmount]);
        await usdc.write.mint([player2.account.address, depositAmount]);
        await usdc.write.approve([vault.address, depositAmount], { account: player1.account });
        await usdc.write.approve([vault.address, depositAmount], { account: player2.account });
        await vault.write.deposit([depositAmount], { account: player1.account });
        await vault.write.deposit([depositAmount], { account: player2.account });
        await vault.write.createDuel([player1.account.address, player2.account.address, 0, 11], {
            account: operator.account,
            value: parseUnits('0.02', 18),
        });
        await resolveDuelWithSeed({ vault, vrfCoordinator, duelId: 1n, seed: 0n });
        // pot = 2 * 10_000_000_000 = 20_000_000_000
        // fee = 20_000_000_000 * 400 / 10000 = 800_000_000 (800 USDC)
        const totalFees = (await vault.read.accumulatedFees([feeRON.account.address])) +
            (await vault.read.accumulatedFees([feeTreasury.account.address])) +
            (await vault.read.accumulatedFees([feeOps.account.address]));
        const expectedFee = (largeAmount * 2n * BigInt(feeBps)) / 10000n;
        assert.equal(totalFees, expectedFee);
        assert.equal(expectedFee, parseUnits('800', 6));
        // Verify fee distribution 20/20/60
        const ronFees = await vault.read.accumulatedFees([feeRON.account.address]);
        const treasuryFees = await vault.read.accumulatedFees([feeTreasury.account.address]);
        const opsFees = await vault.read.accumulatedFees([feeOps.account.address]);
        assert.equal(ronFees, parseUnits('160', 6)); // 20% of 800
        assert.equal(treasuryFees, parseUnits('160', 6)); // 20% of 800
        assert.equal(opsFees, parseUnits('480', 6)); // 60% of 800
        assert.equal(ronFees + treasuryFees + opsFees, expectedFee, 'Fee splits must sum to total');
    });
    it('feeBps = 0: fee is exactly 0, winner gets full pot', async () => {
        const { vault, usdc, vrfCoordinator, owner, operator, player1, player2, feeRON, feeTreasury, feeOps, } = await deployFixture();
        // Configure a zero-fee tier
        const amount = parseUnits('50', 6);
        await vault.write.setTier([12, amount, 0, true], { account: owner.account });
        // Fund players
        const depositAmount = parseUnits('100', 6);
        await usdc.write.mint([player1.account.address, depositAmount]);
        await usdc.write.mint([player2.account.address, depositAmount]);
        await usdc.write.approve([vault.address, depositAmount], { account: player1.account });
        await usdc.write.approve([vault.address, depositAmount], { account: player2.account });
        await vault.write.deposit([depositAmount], { account: player1.account });
        await vault.write.deposit([depositAmount], { account: player2.account });
        await vault.write.createDuel([player1.account.address, player2.account.address, 0, 12], {
            account: operator.account,
            value: parseUnits('0.02', 18),
        });
        await resolveDuelWithSeed({ vault, vrfCoordinator, duelId: 1n, seed: 0n });
        // Fee should be exactly 0
        const ronFees = await vault.read.accumulatedFees([feeRON.account.address]);
        const treasuryFees = await vault.read.accumulatedFees([feeTreasury.account.address]);
        const opsFees = await vault.read.accumulatedFees([feeOps.account.address]);
        assert.equal(ronFees, 0n, 'RON fees should be 0 with feeBps=0');
        assert.equal(treasuryFees, 0n, 'Treasury fees should be 0 with feeBps=0');
        assert.equal(opsFees, 0n, 'Ops fees should be 0 with feeBps=0');
        // Winner should get the full pot (2 * 50 = 100 USDC)
        const p1Bal = await vault.read.balances([player1.account.address]);
        // deposit=100, entry=50, balance after entry=50, + prize=100 = 150
        assert.equal(p1Bal, parseUnits('150', 6), 'Winner should get full pot with zero fees');
        // Loser should have deposit - entry
        const p2Bal = await vault.read.balances([player2.account.address]);
        assert.equal(p2Bal, parseUnits('50', 6), 'Loser balance = deposit - entry');
    });
});
//# sourceMappingURL=overflow-fees.test.js.map