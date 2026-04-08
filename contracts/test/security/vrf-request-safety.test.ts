import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { parseUnits } from "viem";
import { withDepositsFixture, withActiveDuelFixture } from "../helpers/fixtures.js";
import { DuelStatus } from "../helpers/constants.js";

/** Duel struct field indices from CryptoDuelsVault */
const DUEL_FIELD = { vrfRequestHash: 7 } as const;

const BYTES32_ZERO =
  "0x0000000000000000000000000000000000000000000000000000000000000000" as const;

/**
 * Security: VRF _requestRandomness revert path and request state.
 *
 * Tests:
 * - createDuel stores vrfRequestHash for chance games.
 * - Mock coordinator accepts any VRF fee (real coordinator enforces payment).
 * - Skill games have zero vrfRequestHash.
 * - rawFulfillRandomSeed reverts with OnlyCoordinatorCanFulfill from outsider.
 * - Late VRF callback on cancelled duel is already covered in
 *   vrf-callback-safety.test.ts — we skip that here and focus on request-side.
 */

describe("Security: VRF Request Safety", () => {
  it("createDuel stores vrfRequestHash for chance games", async () => {
    const { vault } = await withActiveDuelFixture();

    const duel = await vault.read.duels([1n]);
    const vrfRequestHash = duel[DUEL_FIELD.vrfRequestHash];

    // vrfRequestHash must be non-zero for chance games
    assert.notEqual(
      vrfRequestHash,
      BYTES32_ZERO,
      "vrfRequestHash should be set for chance game duels"
    );

    // vrfRequestToDuelId mapping should point back to duel 1
    const mappedDuelId = await vault.read.vrfRequestToDuelId([vrfRequestHash]);
    assert.equal(mappedDuelId, 1n, "vrfRequestToDuelId should map to duel 1");
  });

  it("mock coordinator accepts any VRF fee — production coordinator would revert on zero msg.value", async () => {
    // NOTE: MockVRFCoordinator does not enforce VRF fee payment.
    // In production, the Ronin VRF coordinator requires msg.value to cover the fee.
    // This test verifies the duel is created correctly despite zero payment on the mock.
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
      duel[DUEL_FIELD.vrfRequestHash],
      BYTES32_ZERO,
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
      duel[DUEL_FIELD.vrfRequestHash],
      BYTES32_ZERO,
      "Skill game should have zero vrfRequestHash"
    );
  });

  it("rawFulfillRandomSeed reverts with OnlyCoordinatorCanFulfill from outsider", async () => {
    const { vault, outsider } = await withActiveDuelFixture();

    const duel = await vault.read.duels([1n]);
    const vrfRequestHash = duel[DUEL_FIELD.vrfRequestHash];

    // An outsider (not the VRF coordinator) calls rawFulfillRandomSeed directly
    await assert.rejects(
      vault.write.rawFulfillRandomSeed([vrfRequestHash, 42n], {
        account: outsider.account,
      }),
      (err: any) => {
        assert.ok(
          err.message.includes("OnlyCoordinatorCanFulfill"),
          `Expected OnlyCoordinatorCanFulfill, got: ${err.message}`
        );
        return true;
      },
      "Only the VRF coordinator can call rawFulfillRandomSeed"
    );
  });
});
