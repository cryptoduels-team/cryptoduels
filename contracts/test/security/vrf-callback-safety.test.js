import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { decodeEventLog, keccak256, toHex } from 'viem';
import { DUEL_FIELD, DuelStatus } from '../helpers/constants.js';
import { resolveDuelWithSeed } from '../helpers/duels.js';
import { withActiveDuelFixture } from '../helpers/fixtures.js';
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
describe('Security: VRF Callback Safety', () => {
    // Cancelling a duel zeroes duel.vrfRequestHash, so this exercises the path where the
    // coordinator's reqHash maps to nothing (vrfRequestToDuelId lookup returns 0) and the
    // callback must be a silent no-op. The DIFFERENT path — the mapping survives a
    // cancellation, the late callback is attributed to the cancelled duel and emits
    // LateVrfCallback — is gated by the V8 test below (cancelDuel) and by the emergencyCancel
    // test in contracts/test/emergency-cancel.test.ts. Keep both; neither replaces the other.
    it('callback whose reqHash maps to no duel (unknown request): no fund movement, no revert', async () => {
        const { vault, vrfCoordinator, player1, player2, testClient, feeRON } = await withActiveDuelFixture();
        // Cancel the duel first
        await testClient.mine({ blocks: 301 });
        await vault.write.cancelDuel([1n], { account: player1.account });
        // Snapshot state after cancellation
        const p1BalAfterCancel = await vault.read.balances([player1.account.address]);
        const p2BalAfterCancel = await vault.read.balances([player2.account.address]);
        const escrowAfterCancel = await vault.read.totalEscrow();
        const ronFeesAfterCancel = await vault.read.accumulatedFees([feeRON.account.address]);
        // Late VRF callback — should be a silent no-op
        await resolveDuelWithSeed({ vault, vrfCoordinator, duelId: 1n, seed: 42n });
        // No state should have changed
        assert.equal(await vault.read.balances([player1.account.address]), p1BalAfterCancel, 'Player1 balance should not change after late callback');
        assert.equal(await vault.read.balances([player2.account.address]), p2BalAfterCancel, 'Player2 balance should not change after late callback');
        assert.equal(await vault.read.totalEscrow(), escrowAfterCancel, 'Escrow should not change after late callback');
        assert.equal(await vault.read.accumulatedFees([feeRON.account.address]), ronFeesAfterCancel, 'Fees should not change after late callback');
        // Status should still be CANCELLED
        assert.equal((await vault.read.duels([1n]))[DUEL_FIELD.status], DuelStatus.CANCELLED);
    });
    it('double callback: second call is no-op', async () => {
        const { vault, vrfCoordinator, player1 } = await withActiveDuelFixture();
        // First callback resolves the duel
        await resolveDuelWithSeed({ vault, vrfCoordinator, duelId: 1n, seed: 0n });
        const p1BalAfterResolve = await vault.read.balances([player1.account.address]);
        const escrowAfterResolve = await vault.read.totalEscrow();
        // Second callback with different seed — should be no-op
        await resolveDuelWithSeed({ vault, vrfCoordinator, duelId: 1n, seed: 999n });
        assert.equal(await vault.read.balances([player1.account.address]), p1BalAfterResolve, 'Balances should not change on double callback');
        assert.equal(await vault.read.totalEscrow(), escrowAfterResolve, 'Escrow should not change on double callback');
        assert.equal((await vault.read.duels([1n]))[DUEL_FIELD.status], DuelStatus.RESOLVED);
    });
    it('callback with invalid requestId: no-op (maps to duel 0 which has status NONE)', async () => {
        const { vault, vrfCoordinator } = await withActiveDuelFixture();
        // Fabricate a requestHash that doesn't map to any duel
        const fakeReqHash = keccak256(toHex('fake-request-that-doesnt-exist'));
        // This should NOT revert — vrfRequestToDuelId[fakeHash] returns 0,
        // duels[0].status == NONE (not ACTIVE), so _fulfillRandomSeed returns early.
        await vrfCoordinator.write.fulfillRandomSeed([vault.address, fakeReqHash, 42n]);
        // The real duel should still be ACTIVE and unaffected
        const duel = await vault.read.duels([1n]);
        assert.equal(duel[DUEL_FIELD.status], DuelStatus.ACTIVE, 'Real duel should remain ACTIVE');
        // Escrow should be unchanged
        const escrow = await vault.read.totalEscrow();
        assert.ok(escrow > 0n, 'Escrow should still hold the duel funds');
    });
    // ─── V8: VRF callback hygiene — late-callback cleanup + telemetry ──────
    //
    // Engram #1559: cleanup of vrfRequestToDuelId on late callback and on normal
    // resolve, plus LateVrfCallback event for observability. Real late callbacks
    // (duelId != 0) emit + delete; invalid reqHashes (duelId == 0, see test above)
    // keep the silent no-op.
    it('late callback emits LateVrfCallback and deletes vrfRequestToDuelId', async () => {
        const { vault, vrfCoordinator, player1, publicClient, testClient } = await withActiveDuelFixture();
        // Capture the reqHash BEFORE cancelling (after cancel, status==CANCELLED
        // but the mapping still holds reqHash → duelId until the late callback fires).
        const duelBefore = await vault.read.duels([1n]);
        const reqHash = duelBefore[DUEL_FIELD.vrfRequestHash];
        assert.notEqual(reqHash, `0x${'00'.repeat(32)}`, 'reqHash should be set for a chance duel');
        // Pre-condition: the mapping points to duelId 1.
        assert.equal(await vault.read.vrfRequestToDuelId([reqHash]), 1n);
        // Cancel the duel (cancelDuel needs CANCEL_DELAY = 300 blocks).
        await testClient.mine({ blocks: 301 });
        await vault.write.cancelDuel([1n], { account: player1.account });
        // Late VRF callback fires with the ORIGINAL reqHash captured pre-cancel.
        // We bypass `resolveDuelWithSeed` here because that helper reads `vrfRequestHash`
        // from the struct, which is now cleared by V9 cancelDuel hygiene — in production
        // the coordinator delivers the original reqHash from its own memory, not the vault's.
        const hash = await vrfCoordinator.write.fulfillRandomSeed([vault.address, reqHash, 42n]);
        const receipt = await publicClient.waitForTransactionReceipt({ hash });
        // Assert: vrfRequestToDuelId[reqHash] was deleted (returns default 0).
        assert.equal(await vault.read.vrfRequestToDuelId([reqHash]), 0n, 'Mapping should be deleted to free storage and prevent stale lookups');
        // Assert: LateVrfCallback event present with (duelId=1, reqHash, status=CANCELLED).
        const lateEvent = receipt.logs.find((log) => {
            try {
                const decoded = decodeEventLog({ abi: vault.abi, data: log.data, topics: log.topics });
                return decoded.eventName === 'LateVrfCallback';
            }
            catch {
                return false;
            }
        });
        assert.ok(lateEvent, 'LateVrfCallback event should be emitted');
        const decoded = decodeEventLog({
            abi: vault.abi,
            data: lateEvent.data,
            topics: lateEvent.topics,
        });
        if (decoded.eventName !== 'LateVrfCallback') {
            throw new Error('Unexpected event name after filter');
        }
        assert.equal(decoded.args.duelId, 1n, 'duelId argument mismatch');
        assert.equal(decoded.args.reqHash, reqHash, 'reqHash argument mismatch');
        assert.equal(decoded.args.status, DuelStatus.CANCELLED, 'status argument should be CANCELLED');
    });
    it('normal resolve deletes vrfRequestToDuelId (gas refund + no garbage storage)', async () => {
        const { vault, vrfCoordinator } = await withActiveDuelFixture();
        const duelBefore = await vault.read.duels([1n]);
        const reqHash = duelBefore[DUEL_FIELD.vrfRequestHash];
        assert.equal(await vault.read.vrfRequestToDuelId([reqHash]), 1n);
        await resolveDuelWithSeed({ vault, vrfCoordinator, duelId: 1n, seed: 0n });
        assert.equal(await vault.read.vrfRequestToDuelId([reqHash]), 0n, 'Mapping should be deleted on successful resolve');
        assert.equal((await vault.read.duels([1n]))[DUEL_FIELD.status], DuelStatus.RESOLVED);
    });
    // ─── V9: struct field hygiene — duel.vrfRequestHash cleared on terminal paths ──
    //
    // Engram tech-debt/vault-hygiene-post-v8 (#1626): the V8 mapping cleanup left
    // `duel.vrfRequestHash` in the Duel struct pointing at the original reqHash
    // even after the duel reached a terminal status. Monitoring tools reading raw
    // storage could mis-read the resolved/cancelled state. V9 clears the struct
    // field at every terminal transition for chance duels.
    it('chance duel resolve success: duel.vrfRequestHash is cleared', async () => {
        const { vault, vrfCoordinator } = await withActiveDuelFixture();
        const reqHashBefore = (await vault.read.duels([1n]))[DUEL_FIELD.vrfRequestHash];
        assert.notEqual(reqHashBefore, `0x${'00'.repeat(32)}`, 'precondition: chance duel has non-zero reqHash');
        await resolveDuelWithSeed({ vault, vrfCoordinator, duelId: 1n, seed: 0n });
        const reqHashAfter = (await vault.read.duels([1n]))[DUEL_FIELD.vrfRequestHash];
        assert.equal(reqHashAfter, `0x${'00'.repeat(32)}`, 'vrfRequestHash should be cleared on resolve');
    });
    it('chance duel cancelDuel: duel.vrfRequestHash is cleared', async () => {
        const { vault, player1, testClient } = await withActiveDuelFixture();
        await testClient.mine({ blocks: 301 });
        await vault.write.cancelDuel([1n], { account: player1.account });
        const reqHashAfter = (await vault.read.duels([1n]))[DUEL_FIELD.vrfRequestHash];
        assert.equal(reqHashAfter, `0x${'00'.repeat(32)}`, 'vrfRequestHash should be cleared on cancel');
    });
    it('chance duel emergencyCancel: duel.vrfRequestHash is cleared', async () => {
        const { vault, operator, testClient } = await withActiveDuelFixture();
        // emergencyTimeoutBlocks default is 300 in initialize; mine just past it.
        await testClient.mine({ blocks: 301 });
        await vault.write.emergencyCancel([1n], { account: operator.account });
        const reqHashAfter = (await vault.read.duels([1n]))[DUEL_FIELD.vrfRequestHash];
        assert.equal(reqHashAfter, `0x${'00'.repeat(32)}`, 'vrfRequestHash should be cleared on emergencyCancel');
    });
    it('CEI order: DuelResolved emits BEFORE FeesAccumulated on chance duel', async () => {
        const { vault, vrfCoordinator, publicClient } = await withActiveDuelFixture();
        // tier 1 has feeBps=400 → fee > 0 → _distributeFee fires → FeesAccumulated emitted.
        const hash = await resolveDuelWithSeed({ vault, vrfCoordinator, duelId: 1n, seed: 0n });
        const receipt = await publicClient.waitForTransactionReceipt({ hash });
        const duelResolvedIndex = findLogIndex(receipt.logs, vault.abi, 'DuelResolved');
        const firstFeeIndex = findLogIndex(receipt.logs, vault.abi, 'FeesAccumulated');
        assert.ok(duelResolvedIndex >= 0, 'DuelResolved event should be present');
        assert.ok(firstFeeIndex >= 0, 'At least one FeesAccumulated event should be present');
        assert.ok(duelResolvedIndex < firstFeeIndex, `CEI violation: DuelResolved (idx ${duelResolvedIndex}) should emit BEFORE FeesAccumulated (idx ${firstFeeIndex})`);
    });
});
/** Find the index of the first log decoded as `eventName`, or -1 if absent. */
function findLogIndex(logs, 
// biome-ignore lint/suspicious/noExplicitAny: viem ABI types are runtime-driven
abi, eventName) {
    for (let i = 0; i < logs.length; i++) {
        try {
            const decoded = decodeEventLog({
                abi,
                data: logs[i].data,
                topics: logs[i].topics,
            });
            if (decoded.eventName === eventName)
                return i;
        }
        catch {
            // Not decodable with this ABI — skip.
        }
    }
    return -1;
}
//# sourceMappingURL=vrf-callback-safety.test.js.map