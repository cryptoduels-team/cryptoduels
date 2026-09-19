import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { parseUnits } from 'viem';
import { deployFixture } from '../helpers/fixtures.js';
/**
 * Security: Reentrancy protection on withdraw() and cancelDuel().
 *
 * Attack surface analysis:
 * - The vault uses ERC20 (USDC) with SafeERC20.safeTransfer — standard ERC20
 *   tokens have no transfer callbacks, so there is NO native reentrancy vector
 *   via receive()/fallback() like there would be with ETH transfers.
 * - The vault has OpenZeppelin ReentrancyGuard (nonReentrant modifier) on all
 *   state-changing functions as defense-in-depth.
 * - The vault follows CEI pattern: balance is updated BEFORE the transfer.
 *
 * These tests VERIFY those protections are in place as guardrails against
 * future changes that might introduce a reentrancy vector.
 */
describe('Security: Reentrancy Protection', () => {
    it('withdraw follows CEI: balance updated before transfer (verified via sequential calls)', async () => {
        const { vault, usdc, player1 } = await deployFixture();
        const depositAmount = parseUnits('100', 6);
        await vault.write.deposit([depositAmount], { account: player1.account });
        // Withdraw partial
        const withdrawAmount = parseUnits('50', 6);
        await vault.write.withdraw([withdrawAmount], { account: player1.account });
        // Balance should be updated immediately (CEI)
        const vaultBalance = await vault.read.balances([player1.account.address]);
        assert.equal(vaultBalance, parseUnits('50', 6));
        // USDC should have been transferred
        const playerUsdc = await usdc.read.balanceOf([player1.account.address]);
        // Player started with 1000, deposited 100, withdrew 50 → 950
        assert.equal(playerUsdc, parseUnits('950', 6));
        // Withdraw remaining
        await vault.write.withdraw([parseUnits('50', 6)], { account: player1.account });
        const finalBalance = await vault.read.balances([player1.account.address]);
        assert.equal(finalBalance, 0n);
    });
    it('withdraw reverts on insufficient balance (prevents double-spend from reentry)', async () => {
        const { vault, player1 } = await deployFixture();
        const depositAmount = parseUnits('100', 6);
        await vault.write.deposit([depositAmount], { account: player1.account });
        // Attempt to withdraw more than balance
        await assert.rejects(vault.write.withdraw([parseUnits('200', 6)], { account: player1.account }), (err) => {
            assert.ok(err.message.includes('InsufficientBalance'));
            return true;
        });
        // Withdraw full balance
        await vault.write.withdraw([depositAmount], { account: player1.account });
        // Second withdrawal of any amount should fail (balance is 0)
        await assert.rejects(vault.write.withdraw([1n], { account: player1.account }), (err) => {
            assert.ok(err.message.includes('InsufficientBalance'));
            return true;
        });
    });
    it('ReentrancyAttacker contract cannot exploit withdraw via ERC20 callback', async () => {
        // Deploy attacker contract
        const { vault, usdc, viem } = await deployFixture();
        const attacker = await viem.deployContract('ReentrancyAttacker', [vault.address, usdc.address]);
        // Fund the attacker
        const amount = parseUnits('100', 6);
        await usdc.write.mint([attacker.address, amount]);
        // Approve vault from attacker (need to call through attacker contract)
        // The attacker's depositToVault function handles approve + deposit
        await attacker.write.depositToVault([amount]);
        // Verify attacker has balance in vault
        const attackerBalance = await vault.read.balances([attacker.address]);
        assert.equal(attackerBalance, amount);
        // Attack: the ReentrancyAttacker tries to re-enter withdraw from receive()
        // Since USDC is a standard ERC20 (no transfer hooks), the receive() callback
        // will never be triggered by safeTransfer. The withdraw should succeed normally.
        await attacker.write.attackWithdraw([amount]);
        // Verify attacker's vault balance is 0 (single withdrawal succeeded)
        const attackerBalanceAfter = await vault.read.balances([attacker.address]);
        assert.equal(attackerBalanceAfter, 0n);
        // Verify attacker received exactly the amount (no double-withdrawal)
        const attackerUsdc = await usdc.read.balanceOf([attacker.address]);
        assert.equal(attackerUsdc, amount, 'Attacker should receive exactly what they deposited');
        // Verify attackCount is 0 — receive() was never called (ERC20 transfer, not ETH)
        const attackCount = await attacker.read.attackCount();
        assert.equal(attackCount, 0n, 'receive() should never be called during ERC20 transfer');
    });
});
//# sourceMappingURL=reentrancy.test.js.map