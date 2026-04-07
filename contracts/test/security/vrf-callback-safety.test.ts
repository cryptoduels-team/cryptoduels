import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { parseUnits, keccak256, toHex } from "viem";
import { withActiveDuelFixture } from "../helpers/fixtures.js";
import { DuelStatus } from "../helpers/constants.js";

/**
 * Security: VRF callback safety — handles edge cases gracefully.
 *
 * Attack vectors:
 * - Late callback: VRF delivers randomness after duel is already cancelled
 * - Double callback: VRF delivers same randomness twice
 * - Invalid requestId: callback with a reqHash that doesn't map to any duel
 *
 * The contract MUST handle all these without reverting (except for
 * non-coordinator callers) and without moving funds incorrectly.
 */

describe("Security: VRF Callback Safety", () => {
  it("late callback (duel already cancelled): no fund movement, no revert", async () => {
    const { vault, vrfCoordinator, player1, player2, testClient, feeRON, feeTreasury, feeOps } =
      await withActiveDuelFixture();

    const duel = await vault.read.duels([1n]);
    const reqHash = duel[7];

    // Cancel the duel first
    await testClient.mine({ blocks: 101 });
    await vault.write.cancelDuel([1n], { account: player1.account });

    // Snapshot state after cancellation
    const p1BalAfterCancel = await vault.read.balances([player1.account.address]);
    const p2BalAfterCancel = await vault.read.balances([player2.account.address]);
    const escrowAfterCancel = await vault.read.totalEscrow();
    const ronFeesAfterCancel = await vault.read.accumulatedFees([feeRON.account.address]);

    // Late VRF callback — should be a silent no-op
    await vrfCoordinator.write.fulfillRandomSeed([vault.address, reqHash, 42n]);

    // No state should have changed
    assert.equal(
      await vault.read.balances([player1.account.address]),
      p1BalAfterCancel,
      "Player1 balance should not change after late callback"
    );
    assert.equal(
      await vault.read.balances([player2.account.address]),
      p2BalAfterCancel,
      "Player2 balance should not change after late callback"
    );
    assert.equal(
      await vault.read.totalEscrow(),
      escrowAfterCancel,
      "Escrow should not change after late callback"
    );
    assert.equal(
      await vault.read.accumulatedFees([feeRON.account.address]),
      ronFeesAfterCancel,
      "Fees should not change after late callback"
    );

    // Status should still be CANCELLED
    assert.equal((await vault.read.duels([1n]))[5], DuelStatus.CANCELLED);
  });

  it("double callback: second call is no-op", async () => {
    const { vault, vrfCoordinator, player1, player2 } =
      await withActiveDuelFixture();

    const duel = await vault.read.duels([1n]);
    const reqHash = duel[7];

    // First callback resolves the duel
    await vrfCoordinator.write.fulfillRandomSeed([vault.address, reqHash, 0n]);

    const p1BalAfterResolve = await vault.read.balances([player1.account.address]);
    const escrowAfterResolve = await vault.read.totalEscrow();

    // Second callback with different seed — should be no-op
    await vrfCoordinator.write.fulfillRandomSeed([vault.address, reqHash, 999n]);

    assert.equal(
      await vault.read.balances([player1.account.address]),
      p1BalAfterResolve,
      "Balances should not change on double callback"
    );
    assert.equal(
      await vault.read.totalEscrow(),
      escrowAfterResolve,
      "Escrow should not change on double callback"
    );
    assert.equal((await vault.read.duels([1n]))[5], DuelStatus.RESOLVED);
  });

  it("callback with invalid requestId: no-op (maps to duel 0 which has status NONE)", async () => {
    const { vault, vrfCoordinator } = await withActiveDuelFixture();

    // Fabricate a requestHash that doesn't map to any duel
    const fakeReqHash = keccak256(toHex("fake-request-that-doesnt-exist"));

    // This should NOT revert — vrfRequestToDuelId[fakeHash] returns 0,
    // duels[0].status == NONE (not ACTIVE), so _fulfillRandomSeed returns early.
    await vrfCoordinator.write.fulfillRandomSeed([vault.address, fakeReqHash, 42n]);

    // The real duel should still be ACTIVE and unaffected
    const duel = await vault.read.duels([1n]);
    assert.equal(duel[5], DuelStatus.ACTIVE, "Real duel should remain ACTIVE");

    // Escrow should be unchanged
    const escrow = await vault.read.totalEscrow();
    assert.ok(escrow > 0n, "Escrow should still hold the duel funds");
  });
});
