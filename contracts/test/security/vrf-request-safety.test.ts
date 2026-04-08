import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { parseUnits } from "viem";
import { withDepositsFixture, withActiveDuelFixture } from "../helpers/fixtures.js";
import { DuelStatus } from "../helpers/constants.js";

/**
 * Security: VRF _requestRandomness revert path and request state.
 *
 * Tests:
 * - createDuel with zero msg.value for VRF → should still succeed because
 *   MockVRFCoordinator accepts any payment (real coordinator would revert).
 *   We test the vrfRequestHash is properly stored instead.
 * - vrfRequestId is set after createDuel (guard against missing request).
 * - Late VRF callback on cancelled duel is already covered in
 *   vrf-callback-safety.test.ts — we skip that here and focus on request-side.
 */

describe("Security: VRF Request Safety", () => {
  it("createDuel stores vrfRequestHash for chance games", async () => {
    const { vault } = await withActiveDuelFixture();

    const duel = await vault.read.duels([1n]);
    const vrfRequestHash = duel[7]; // index 7 = vrfRequestHash

    // vrfRequestHash must be non-zero for chance games
    assert.notEqual(
      vrfRequestHash,
      "0x0000000000000000000000000000000000000000000000000000000000000000",
      "vrfRequestHash should be set for chance game duels"
    );

    // vrfRequestToDuelId mapping should point back to duel 1
    const mappedDuelId = await vault.read.vrfRequestToDuelId([vrfRequestHash]);
    assert.equal(mappedDuelId, 1n, "vrfRequestToDuelId should map to duel 1");
  });

  it("createDuel with zero msg.value still works on mock (coordinator accepts any fee)", async () => {
    const { vault, operator, player1, player2 } = await withDepositsFixture();

    // createDuel with 0 msg.value — mock coordinator doesn't enforce fee
    await vault.write.createDuel(
      [player1.account.address, player2.account.address, 0, 1],
      { account: operator.account, value: 0n }
    );

    const duelId = await vault.read.duelCounter();
    const duel = await vault.read.duels([duelId]);
    assert.equal(duel[5], DuelStatus.ACTIVE, "Duel should be ACTIVE");
    assert.notEqual(
      duel[7],
      "0x0000000000000000000000000000000000000000000000000000000000000000",
      "vrfRequestHash should still be set"
    );
  });

  it("skill game duel has zero vrfRequestHash (no VRF request)", async () => {
    const { vault, owner, operator, player1, player2 } =
      await withDepositsFixture();

    // Mark gameType 10 as skill game
    await vault.write.setSkillGameType([10, true], { account: owner.account });

    // Create skill game duel — no VRF needed
    await vault.write.createDuel(
      [player1.account.address, player2.account.address, 10, 1],
      { account: operator.account, value: 0n }
    );

    const duelId = await vault.read.duelCounter();
    const duel = await vault.read.duels([duelId]);
    assert.equal(
      duel[7],
      "0x0000000000000000000000000000000000000000000000000000000000000000",
      "Skill game should have zero vrfRequestHash"
    );
  });
});
