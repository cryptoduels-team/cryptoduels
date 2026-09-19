import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { parseUnits } from 'viem';
import { assertAccountingInvariant } from '../helpers/assertions.js';
import { TIER_1, TIER_2, TIER_3 } from '../helpers/constants.js';
import { resolveDuelWithSeed } from '../helpers/duels.js';
import { withDepositsFixture } from '../helpers/fixtures.js';
/**
 * Invariant: Multi-tier concurrent duels — totalEscrow accumulation.
 *
 * Tests that totalEscrow tracks correctly when multiple duels at different
 * tiers are active simultaneously, and that resolving one doesn't corrupt others.
 *
 * Core invariant: sum(balances) + totalEscrow + sum(accFees) == USDC.balanceOf(vault)
 *
 * El helper `assertAccountingInvariant` se importa de `helpers/assertions.ts`
 * (compartido con `accounting.test.ts` y `vault.property.test.ts`).
 */
describe('INV-Accounting / multi-tier (example-based)', () => {
    it('concurrent duels at tiers 1, 2, 3 — totalEscrow == sum of all escrows', async () => {
        const base = await withDepositsFixture();
        const { vault, usdc, viem, operator, player1, player2, feeRON, feeTreasury, feeOps } = base;
        // Need more players for concurrent duels (each player can only be in 1 duel)
        const [, , , , , , , , extra1, extra2, extra3, extra4] = await viem.getWalletClients();
        // Mint and approve for extra players
        const bigAmount = parseUnits('500', 6);
        for (const p of [extra1, extra2, extra3, extra4]) {
            await usdc.write.mint([p.account.address, bigAmount]);
            await usdc.write.approve([vault.address, bigAmount], { account: p.account });
            await vault.write.deposit([bigAmount], { account: p.account });
        }
        // Duel 1: player1 vs player2 at tier 1 (5 USDC each)
        await vault.write.createDuel([player1.account.address, player2.account.address, 0, 1], {
            account: operator.account,
            value: parseUnits('0.02', 18),
        });
        // Duel 2: extra1 vs extra2 at tier 2 (25 USDC each)
        await vault.write.createDuel([extra1.account.address, extra2.account.address, 0, 2], {
            account: operator.account,
            value: parseUnits('0.02', 18),
        });
        // Duel 3: extra3 vs extra4 at tier 3 (100 USDC each)
        await vault.write.createDuel([extra3.account.address, extra4.account.address, 0, 3], {
            account: operator.account,
            value: parseUnits('0.02', 18),
        });
        const expectedEscrow = TIER_1.amount * 2n + TIER_2.amount * 2n + TIER_3.amount * 2n;
        const actualEscrow = await vault.read.totalEscrow();
        assert.equal(actualEscrow, expectedEscrow, 'totalEscrow == sum of all tier escrows');
        // Verify invariant with all accounts (auto-discovered via viem)
        await assertAccountingInvariant({
            vault,
            usdc,
            players: [
                player1.account.address,
                player2.account.address,
                extra1.account.address,
                extra2.account.address,
                extra3.account.address,
                extra4.account.address,
            ],
            feeReceivers: [feeRON.account.address, feeTreasury.account.address, feeOps.account.address],
        });
    });
    it('resolve one duel while others active — totalEscrow decreases correctly', async () => {
        const base = await withDepositsFixture();
        const { vault, usdc, viem, vrfCoordinator, operator, player1, player2, feeRON, feeTreasury, feeOps, } = base;
        const [, , , , , , , , extra1, extra2] = await viem.getWalletClients();
        const bigAmount = parseUnits('500', 6);
        for (const p of [extra1, extra2]) {
            await usdc.write.mint([p.account.address, bigAmount]);
            await usdc.write.approve([vault.address, bigAmount], { account: p.account });
            await vault.write.deposit([bigAmount], { account: p.account });
        }
        // Duel 1: tier 1 (5 USDC each)
        await vault.write.createDuel([player1.account.address, player2.account.address, 0, 1], {
            account: operator.account,
            value: parseUnits('0.02', 18),
        });
        // Duel 2: tier 2 (25 USDC each)
        await vault.write.createDuel([extra1.account.address, extra2.account.address, 0, 2], {
            account: operator.account,
            value: parseUnits('0.02', 18),
        });
        const escrowBefore = await vault.read.totalEscrow();
        assert.equal(escrowBefore, TIER_1.amount * 2n + TIER_2.amount * 2n);
        // Resolve duel 1 only
        await resolveDuelWithSeed({ vault, vrfCoordinator, duelId: 1n, seed: 0n });
        const escrowAfter = await vault.read.totalEscrow();
        assert.equal(escrowAfter, TIER_2.amount * 2n, 'Only tier 2 escrow should remain after resolving tier 1 duel');
        // Invariant must still hold
        await assertAccountingInvariant({
            vault,
            usdc,
            players: [
                player1.account.address,
                player2.account.address,
                extra1.account.address,
                extra2.account.address,
            ],
            feeReceivers: [feeRON.account.address, feeTreasury.account.address, feeOps.account.address],
        });
    });
    it('full lifecycle: create 3 duels, resolve all — accounting invariant holds', async () => {
        const base = await withDepositsFixture();
        const { vault, usdc, viem, vrfCoordinator, operator, player1, player2, feeRON, feeTreasury, feeOps, } = base;
        const [, , , , , , , , extra1, extra2, extra3, extra4] = await viem.getWalletClients();
        const bigAmount = parseUnits('500', 6);
        for (const p of [extra1, extra2, extra3, extra4]) {
            await usdc.write.mint([p.account.address, bigAmount]);
            await usdc.write.approve([vault.address, bigAmount], { account: p.account });
            await vault.write.deposit([bigAmount], { account: p.account });
        }
        // Create 3 duels at different tiers
        await vault.write.createDuel([player1.account.address, player2.account.address, 0, 1], {
            account: operator.account,
            value: parseUnits('0.02', 18),
        });
        await vault.write.createDuel([extra1.account.address, extra2.account.address, 0, 2], {
            account: operator.account,
            value: parseUnits('0.02', 18),
        });
        await vault.write.createDuel([extra3.account.address, extra4.account.address, 0, 3], {
            account: operator.account,
            value: parseUnits('0.02', 18),
        });
        // Resolve all 3
        for (const duelId of [1n, 2n, 3n]) {
            await resolveDuelWithSeed({ vault, vrfCoordinator, duelId, seed: 0n });
        }
        // All escrow should be cleared
        assert.equal(await vault.read.totalEscrow(), 0n, 'All escrow cleared');
        // Invariant must hold after all resolutions
        await assertAccountingInvariant({
            vault,
            usdc,
            players: [
                player1.account.address,
                player2.account.address,
                extra1.account.address,
                extra2.account.address,
                extra3.account.address,
                extra4.account.address,
            ],
            feeReceivers: [feeRON.account.address, feeTreasury.account.address, feeOps.account.address],
        });
    });
});
//# sourceMappingURL=multi-tier-escrow.test.js.map