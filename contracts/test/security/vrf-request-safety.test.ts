import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { parseGwei, parseUnits, zeroHash } from 'viem';
import { DUEL_FIELD, DuelStatus } from '../helpers/constants.js';
import { withActiveDuelFixture, withDepositsFixture } from '../helpers/fixtures.js';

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

describe('Security: VRF Request Safety', () => {
  it('createDuel stores vrfRequestHash for chance games', async () => {
    const { vault } = await withActiveDuelFixture();

    const duel = await vault.read.duels([1n]);
    const vrfRequestHash = duel[DUEL_FIELD.vrfRequestHash];

    assert.notEqual(vrfRequestHash, zeroHash, 'vrfRequestHash should be set for chance game duels');

    const mappedDuelId = await vault.read.vrfRequestToDuelId([vrfRequestHash]);
    assert.equal(mappedDuelId, 1n, 'vrfRequestToDuelId should map to duel 1');
  });

  it('mock coordinator accepts any VRF fee — production coordinator would revert on zero msg.value', async () => {
    // NOTE: MockVRFCoordinator does not enforce VRF fee payment.
    // In production, the Ronin VRF coordinator requires msg.value to cover the fee.
    // This test verifies the duel is created correctly despite zero payment on the mock.
    const { vault, operator, player1, player2 } = await withDepositsFixture();

    await vault.write.createDuel([player1.account.address, player2.account.address, 0, 1], {
      account: operator.account,
      value: 0n,
    });

    const duelId = await vault.read.duelCounter();
    const duel = await vault.read.duels([duelId]);
    assert.equal(duel[DUEL_FIELD.status], DuelStatus.ACTIVE, 'Duel should be ACTIVE');
    assert.notEqual(
      duel[DUEL_FIELD.vrfRequestHash],
      zeroHash,
      'vrfRequestHash should still be set',
    );
  });

  it('skill game duel has zero vrfRequestHash (no VRF request)', async () => {
    const { vault, owner, operator, player1, player2 } = await withDepositsFixture();

    // Mark gameType 10 as skill game
    await vault.write.setSkillGameType([10, true], { account: owner.account });

    // Create skill game duel — no VRF needed
    await vault.write.createDuel([player1.account.address, player2.account.address, 10, 1], {
      account: operator.account,
      value: 0n,
    });

    const duelId = await vault.read.duelCounter();
    const duel = await vault.read.duels([duelId]);
    assert.equal(
      duel[DUEL_FIELD.vrfRequestHash],
      zeroHash,
      'Skill game should have zero vrfRequestHash',
    );
  });

  // VM-5: passes the exact post-L2 VRF gas formula to the coordinator (kills #45).
  // The contract sends `block.basefee * 2 + 20 gwei` as `gasPriceToFulfill`.
  // Mutant #45 swaps `*` for `%`; with `basefee` pinned to 1 gwei (even) the
  // mutant produces `20 gwei` vs the original `22 gwei` — distinguishable.
  // MockVRFCoordinator records `lastGasPriceToFulfill` to enable the assertion
  // (the real coordinator does not expose it).
  //
  // NOTE: the `basefee * 2 + 20 gwei` formula itself is post-L2 STALE per
  // `.claude/rules/contracts.md` gotcha #8 — base fee is now dynamic in
  // micro-gwei. This test locks the CURRENT behavior to keep coverage at
  // 100% killed; recalibration of the formula (and this assertion) is
  // tracked separately for pre-mainnet Saigon measurement.
  //
  // Pre-mainnet override of constitution §12 — see VAULT-CONSTITUTION.
  it('passes gasPriceToFulfill = basefee * 2 + 20 gwei to coordinator (kills mutant #45)', async () => {
    const { vault, vrfCoordinator, testClient, operator, player1, player2 } =
      await withDepositsFixture();

    // Pin next block's basefee to 1 gwei so the formula is deterministic and
    // the multiplicative vs modulo branch produces clearly distinct results.
    const PINNED_BASEFEE = parseGwei('1');
    await testClient.setNextBlockBaseFeePerGas({ baseFeePerGas: PINNED_BASEFEE });

    await vault.write.createDuel([player1.account.address, player2.account.address, 0, 1], {
      account: operator.account,
      value: parseUnits('0.02', 18), // 0.02 RON in wei (plenty for VRF fee)
    });

    const lastGasPrice = await vrfCoordinator.read.lastGasPriceToFulfill();
    const expected = PINNED_BASEFEE * 2n + parseGwei('20');
    assert.equal(
      lastGasPrice,
      expected,
      `Expected gasPriceToFulfill=${expected} (=basefee*2 + 20gwei), got ${lastGasPrice}. The mutation basefee%2 would produce ${PINNED_BASEFEE % 2n + parseGwei('20')}.`,
    );
  });

  it('rawFulfillRandomSeed reverts with OnlyCoordinatorCanFulfill from outsider', async () => {
    const { vault, outsider } = await withActiveDuelFixture();

    const duel = await vault.read.duels([1n]);
    const vrfRequestHash = duel[DUEL_FIELD.vrfRequestHash];

    await assert.rejects(
      vault.write.rawFulfillRandomSeed([vrfRequestHash, 42n], {
        account: outsider.account,
      }),
      (err: unknown) => {
        assert.ok(
          (err as Error).message.includes('OnlyCoordinatorCanFulfill'),
          `Expected OnlyCoordinatorCanFulfill, got: ${(err as Error).message}`,
        );
        return true;
      },
      'Only the VRF coordinator can call rawFulfillRandomSeed',
    );
  });
});
