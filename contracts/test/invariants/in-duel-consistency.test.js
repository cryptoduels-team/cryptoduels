import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { DUEL_FIELD, DuelStatus } from '../helpers/constants.js';
import { resolveDuelWithSeed } from '../helpers/duels.js';
import { withActiveDuelFixture } from '../helpers/fixtures.js';
/**
 * Invariant: inDuel[player] == true iff the player has an ACTIVE duel.
 *
 * If inDuel gets stuck as true, the player cannot enter new duels (griefed).
 * If inDuel is false while a duel is active, the player could enter two duels
 * simultaneously, breaking escrow accounting.
 */
describe('INV-InDuel (example-based)', () => {
    it('after createDuel: both players inDuel == true', async () => {
        const { vault, player1, player2 } = await withActiveDuelFixture();
        assert.equal(await vault.read.inDuel([player1.account.address]), true);
        assert.equal(await vault.read.inDuel([player2.account.address]), true);
        // Verify the duel is indeed ACTIVE
        const duel = await vault.read.duels([1n]);
        assert.equal(duel[DUEL_FIELD.status], DuelStatus.ACTIVE);
    });
    it('after resolveDuel (VRF callback): both players inDuel == false', async () => {
        const { vault, vrfCoordinator, player1, player2 } = await withActiveDuelFixture();
        // Confirm inDuel is true before resolution
        assert.equal(await vault.read.inDuel([player1.account.address]), true);
        assert.equal(await vault.read.inDuel([player2.account.address]), true);
        // Resolve via VRF callback
        await resolveDuelWithSeed({ vault, vrfCoordinator, duelId: 1n, seed: 0n });
        // Both players should be free
        assert.equal(await vault.read.inDuel([player1.account.address]), false);
        assert.equal(await vault.read.inDuel([player2.account.address]), false);
        // Duel status should be RESOLVED
        const duelAfter = await vault.read.duels([1n]);
        assert.equal(duelAfter[DUEL_FIELD.status], DuelStatus.RESOLVED);
    });
    it('after cancelDuel: both players inDuel == false', async () => {
        const { vault, player1, player2, testClient } = await withActiveDuelFixture();
        // Confirm inDuel is true before cancel
        assert.equal(await vault.read.inDuel([player1.account.address]), true);
        assert.equal(await vault.read.inDuel([player2.account.address]), true);
        // Mine past CANCEL_DELAY and cancel
        await testClient.mine({ blocks: 301 });
        await vault.write.cancelDuel([1n], { account: player1.account });
        // Both players should be free
        assert.equal(await vault.read.inDuel([player1.account.address]), false);
        assert.equal(await vault.read.inDuel([player2.account.address]), false);
        // Duel status should be CANCELLED
        const duelAfter = await vault.read.duels([1n]);
        assert.equal(duelAfter[DUEL_FIELD.status], DuelStatus.CANCELLED);
    });
});
//# sourceMappingURL=in-duel-consistency.test.js.map