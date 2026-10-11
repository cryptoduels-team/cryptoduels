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

  it('after fallback resolution: both players inDuel == false', async () => {
    const { vault, operator, player1, player2, testClient, publicClient } =
      await withActiveDuelFixture();

    // Confirm inDuel is true before resolution
    assert.equal(await vault.read.inDuel([player1.account.address]), true);
    assert.equal(await vault.read.inDuel([player2.account.address]), true);

    // Two-step fallback: announce then execute
    await testClient.mine({ blocks: 301 });
    const announceHash = await vault.write.announceFallback([1n], { account: operator.account });
    const announceReceipt = await publicClient.waitForTransactionReceipt({ hash: announceHash });
    const revealAt = BigInt(announceReceipt.blockNumber) + 50n;
    await testClient.mine({ blocks: Number(revealAt - BigInt(announceReceipt.blockNumber)) + 2 });
    await vault.write.executeFallback([1n], { account: operator.account });

    // Both players should be free
    assert.equal(await vault.read.inDuel([player1.account.address]), false);
    assert.equal(await vault.read.inDuel([player2.account.address]), false);

    // Duel status should be RESOLVED
    const duelAfter = await vault.read.duels([1n]);
    assert.equal(duelAfter[DUEL_FIELD.status], DuelStatus.RESOLVED);
  });
});
