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
        assert.notEqual(duel[DUEL_FIELD.vrfRequestHash], zeroHash, 'vrfRequestHash should still be set');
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
        assert.equal(duel[DUEL_FIELD.vrfRequestHash], zeroHash, 'Skill game should have zero vrfRequestHash');
    });
    // VM-5: passes the post-L2 recalibrated VRF gas formula to the coordinator.
    // The contract sends `block.basefee + vrfGasPriceOffset` as `gasPriceToFulfill`.
    // With basefee pinned to 1 gwei and the default offset of 30 gwei, expected
    // is 31 gwei. Common mutations are distinguishable at this pin:
    //   `+ → *`: 1 * 30 = 30 gwei (vs 31)
    //   `+ → -`: 1 - 30 = revert (uint underflow)
    //   offset zeroed: 1 + 0 = 1 gwei (vs 31)
    // MockVRFCoordinator records `lastGasPriceToFulfill` for assertion (the real
    // coordinator does not expose it). See engram #1543 + sdd/vault-vrf-gas-formula-l2.
    it('passes gasPriceToFulfill = basefee + vrfGasPriceOffset to coordinator (post-L2 formula)', async () => {
        const { vault, vrfCoordinator, testClient, operator, player1, player2 } = await withDepositsFixture();
        const PINNED_BASEFEE = parseGwei('1');
        await testClient.setNextBlockBaseFeePerGas({ baseFeePerGas: PINNED_BASEFEE });
        // Read the actual storage offset (set by initialize to 30 gwei default).
        // Reading dynamically rather than hardcoding makes the test resilient to
        // an admin tuning the default in a future migration.
        const offset = (await vault.read.vrfGasPriceOffset());
        await vault.write.createDuel([player1.account.address, player2.account.address, 0, 1], {
            account: operator.account,
            value: parseUnits('0.02', 18),
        });
        const lastGasPrice = await vrfCoordinator.read.lastGasPriceToFulfill();
        const expected = PINNED_BASEFEE + offset;
        assert.equal(lastGasPrice, expected, `Expected gasPriceToFulfill=${expected} (=basefee + offset), got ${lastGasPrice}. ` +
            `Mutation '+ → *' would yield ${PINNED_BASEFEE * offset}; offset zeroed would yield ${PINNED_BASEFEE}.`);
    });
    it('rawFulfillRandomSeed reverts with OnlyCoordinatorCanFulfill from outsider', async () => {
        const { vault, outsider } = await withActiveDuelFixture();
        const duel = await vault.read.duels([1n]);
        const vrfRequestHash = duel[DUEL_FIELD.vrfRequestHash];
        await assert.rejects(vault.write.rawFulfillRandomSeed([vrfRequestHash, 42n], {
            account: outsider.account,
        }), (err) => {
            assert.ok(err.message.includes('OnlyCoordinatorCanFulfill'), `Expected OnlyCoordinatorCanFulfill, got: ${err.message}`);
            return true;
        }, 'Only the VRF coordinator can call rawFulfillRandomSeed');
    });
});
//# sourceMappingURL=vrf-request-safety.test.js.map