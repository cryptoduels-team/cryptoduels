import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { parseUnits } from 'viem';
import { DUEL_FIELD, DuelStatus } from '../helpers/constants.js';
import { resolveDuelWithSeed } from '../helpers/duels.js';
import { withActiveDuelFixture } from '../helpers/fixtures.js';
/**
 * Invariant: VRF callback resolves each duel exactly once.
 *
 * The VRF coordinator could (in theory) deliver the same callback twice due to
 * network issues or replays. The contract MUST handle this gracefully:
 * - First callback: resolve duel, distribute prize + fees
 * - Subsequent callbacks: silent no-op (return early if status != ACTIVE)
 *
 * A double-resolution would double-credit the winner and break accounting.
 */
describe('INV-VRFIdempotency (example-based)', () => {
    it('first VRF callback resolves duel and changes status to RESOLVED', async () => {
        const { vault, vrfCoordinator, player1 } = await withActiveDuelFixture();
        // Duel should be ACTIVE before callback
        const duel = await vault.read.duels([1n]);
        assert.equal(duel[DUEL_FIELD.status], DuelStatus.ACTIVE);
        // First callback
        await resolveDuelWithSeed({ vault, vrfCoordinator, duelId: 1n, seed: 0n });
        // Duel should be RESOLVED
        const duelAfter = await vault.read.duels([1n]);
        assert.equal(duelAfter[DUEL_FIELD.status], DuelStatus.RESOLVED);
        // Winner (player1 for seed=0) should have prize
        const p1Bal = await vault.read.balances([player1.account.address]);
        assert.equal(p1Bal, parseUnits('95', 6) + parseUnits('9.6', 6));
    });
    it('second VRF callback for same duelId has no effect (balances unchanged)', async () => {
        const { vault, vrfCoordinator, player1, player2, feeRON, feeTreasury, feeOps } = await withActiveDuelFixture();
        // First callback — resolves the duel
        await resolveDuelWithSeed({ vault, vrfCoordinator, duelId: 1n, seed: 0n });
        // Snapshot balances after first resolution
        const p1BalAfterFirst = await vault.read.balances([player1.account.address]);
        const p2BalAfterFirst = await vault.read.balances([player2.account.address]);
        const escrowAfterFirst = await vault.read.totalEscrow();
        const ronFeesAfterFirst = await vault.read.accumulatedFees([feeRON.account.address]);
        const treasuryFeesAfterFirst = await vault.read.accumulatedFees([feeTreasury.account.address]);
        const opsFeesAfterFirst = await vault.read.accumulatedFees([feeOps.account.address]);
        // Second callback — should be a no-op (status != ACTIVE → early return)
        await resolveDuelWithSeed({ vault, vrfCoordinator, duelId: 1n, seed: 0n });
        // ALL balances must be identical
        assert.equal(await vault.read.balances([player1.account.address]), p1BalAfterFirst, 'Player1 balance should not change on duplicate callback');
        assert.equal(await vault.read.balances([player2.account.address]), p2BalAfterFirst, 'Player2 balance should not change on duplicate callback');
        assert.equal(await vault.read.totalEscrow(), escrowAfterFirst, 'Escrow should not change on duplicate callback');
        assert.equal(await vault.read.accumulatedFees([feeRON.account.address]), ronFeesAfterFirst, 'RON fees should not change on duplicate callback');
        assert.equal(await vault.read.accumulatedFees([feeTreasury.account.address]), treasuryFeesAfterFirst, 'Treasury fees should not change on duplicate callback');
        assert.equal(await vault.read.accumulatedFees([feeOps.account.address]), opsFeesAfterFirst, 'Ops fees should not change on duplicate callback');
    });
    it('status remains RESOLVED after duplicate callback', async () => {
        const { vault, vrfCoordinator } = await withActiveDuelFixture();
        // First callback
        await resolveDuelWithSeed({ vault, vrfCoordinator, duelId: 1n, seed: 0n });
        assert.equal((await vault.read.duels([1n]))[DUEL_FIELD.status], DuelStatus.RESOLVED);
        // Second callback
        await resolveDuelWithSeed({ vault, vrfCoordinator, duelId: 1n, seed: 0n });
        assert.equal((await vault.read.duels([1n]))[DUEL_FIELD.status], DuelStatus.RESOLVED);
        // Third callback (extra paranoia)
        await resolveDuelWithSeed({ vault, vrfCoordinator, duelId: 1n, seed: 42n });
        assert.equal((await vault.read.duels([1n]))[DUEL_FIELD.status], DuelStatus.RESOLVED);
    });
});
//# sourceMappingURL=vrf-idempotency.test.js.map