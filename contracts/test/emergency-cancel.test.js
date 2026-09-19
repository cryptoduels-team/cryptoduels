import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { decodeEventLog, parseUnits } from 'viem';
import { DUEL_FIELD, DuelStatus } from './helpers/constants.js';
import { withActiveDuelFixture } from './helpers/fixtures.js';
// ─── Helpers ────────────────────────────────────────────────────────────
const EMERGENCY_TIMEOUT = 300;
/** Deploy + deposit + create active duel, return fixture. */
async function withDuelForEmergencyCancel() {
    const base = await withActiveDuelFixture();
    return { ...base, duelId: 1n };
}
/** Accounting invariant checker. */
// biome-ignore lint/suspicious/noExplicitAny: viem contract instances have dynamic read/write APIs
async function checkInvariant(vault, usdc, players, feeReceivers) {
    let sumBalances = 0n;
    for (const player of players) {
        sumBalances += await vault.read.balances([player]);
    }
    const escrow = await vault.read.totalEscrow();
    let sumFees = 0n;
    for (const receiver of feeReceivers) {
        sumFees += await vault.read.accumulatedFees([receiver]);
    }
    const contractUsdc = await usdc.read.balanceOf([vault.address]);
    assert.equal(sumBalances + escrow + sumFees, contractUsdc, `INVARIANT VIOLATED: ${sumBalances} + ${escrow} + ${sumFees} != ${contractUsdc}`);
}
describe('emergencyCancel', () => {
    // ─── T1: Happy path ──────────────────────────────────────────────────
    it('operator can emergency-cancel after EMERGENCY_TIMEOUT blocks', async () => {
        const { vault, operator, player1, player2, publicClient, testClient } = await withDuelForEmergencyCancel();
        // Advance past emergencyTimeoutBlocks (default 300 = 10 min @ 2s Saigon)
        await testClient.mine({ blocks: EMERGENCY_TIMEOUT + 1 });
        const hash = await vault.write.emergencyCancel([1n], {
            account: operator.account,
        });
        // Verify duel status is CANCELLED
        const duel = await vault.read.duels([1n]);
        assert.equal(duel[DUEL_FIELD.status], DuelStatus.CANCELLED);
        // Verify funds returned to both players (95 + 5 = 100 USDC each)
        const p1Balance = await vault.read.balances([player1.account.address]);
        const p2Balance = await vault.read.balances([player2.account.address]);
        assert.equal(p1Balance, parseUnits('100', 6));
        assert.equal(p2Balance, parseUnits('100', 6));
        // Verify totalEscrow is zero
        assert.equal(await vault.read.totalEscrow(), 0n);
        // Verify EmergencyCancelled event emitted (distinct from player DuelCancelled)
        const receipt = await publicClient.waitForTransactionReceipt({ hash });
        const event = receipt.logs.find((log) => {
            try {
                const decoded = decodeEventLog({
                    abi: vault.abi,
                    data: log.data,
                    topics: log.topics,
                });
                return decoded.eventName === 'EmergencyCancelled';
            }
            catch {
                return false;
            }
        });
        assert.ok(event, 'EmergencyCancelled event not found');
    });
    // ─── VM-4: Event payload exact value (kills mutant #30) ──────────────
    // `EmergencyCancelled(duelId, blocksElapsed)` second arg is the elapsed-block
    // counter (`block.number - duel.createdBlock`). Mutant #30 changes `-` to `**`
    // producing `block.number ** duel.createdBlock` — an astronomical number that
    // differs from the actual elapsed count. Assertion must check the value, not
    // just emission, to detect this. Pre-mainnet override — see VAULT-CONSTITUTION §12.
    it('emits EmergencyCancelled with exact blocksElapsed value (kills mutant #30)', async () => {
        const { vault, operator, publicClient, testClient } = await withDuelForEmergencyCancel();
        // Capture createdBlock from the duel BEFORE mining.
        const duel = await vault.read.duels([1n]);
        const createdBlock = duel[DUEL_FIELD.createdBlock];
        // Mine deterministic delta past the timeout.
        const MINE_BLOCKS = EMERGENCY_TIMEOUT + 1;
        await testClient.mine({ blocks: MINE_BLOCKS });
        const hash = await vault.write.emergencyCancel([1n], { account: operator.account });
        const receipt = await publicClient.waitForTransactionReceipt({ hash });
        const expectedElapsed = receipt.blockNumber - createdBlock;
        const event = receipt.logs
            .map((log) => {
            try {
                return decodeEventLog({ abi: vault.abi, data: log.data, topics: log.topics });
            }
            catch {
                return null;
            }
        })
            .find((decoded) => decoded?.eventName === 'EmergencyCancelled');
        assert.ok(event, 'EmergencyCancelled event not found');
        const args = event.args;
        assert.equal(args.blocksElapsed, expectedElapsed, `Expected blocksElapsed=${expectedElapsed}, got ${args.blocksElapsed}. The mutation block.number**createdBlock would produce an astronomical value.`);
    });
    // ─── T2: Too early ───────────────────────────────────────────────────
    it('reverts with EmergencyCancelTooEarly before timeout', async () => {
        const { vault, operator, testClient } = await withDuelForEmergencyCancel();
        // Mine only 100 blocks — well before the 6000-block timeout
        await testClient.mine({ blocks: 100 });
        await assert.rejects(vault.write.emergencyCancel([1n], {
            account: operator.account,
        }), (err) => {
            assert.ok(err.message.includes('EmergencyCancelTooEarly'));
            return true;
        });
    });
    // ─── T3: Not operator ────────────────────────────────────────────────
    it('reverts for non-operator caller', async () => {
        const { vault, outsider, testClient } = await withDuelForEmergencyCancel();
        await testClient.mine({ blocks: EMERGENCY_TIMEOUT + 1 });
        await assert.rejects(vault.write.emergencyCancel([1n], {
            account: outsider.account,
        }), (err) => {
            assert.ok(err.message.includes('AccessControlUnauthorizedAccount'));
            return true;
        });
    });
    // ─── T4: Not active (resolved) ───────────────────────────────────────
    it('reverts with DuelNotActive on resolved duel', async () => {
        const { vault, operator, vrfCoordinator, testClient } = await withDuelForEmergencyCancel();
        // Resolve the duel via VRF callback
        const duel = await vault.read.duels([1n]);
        const reqHash = duel[DUEL_FIELD.vrfRequestHash];
        await vrfCoordinator.write.fulfillRandomSeed([vault.address, reqHash, 42n]);
        await testClient.mine({ blocks: EMERGENCY_TIMEOUT + 1 });
        await assert.rejects(vault.write.emergencyCancel([1n], {
            account: operator.account,
        }), (err) => {
            assert.ok(err.message.includes('DuelNotActive'));
            return true;
        });
    });
    // ─── T5: Not active (cancelled) ──────────────────────────────────────
    it('reverts with DuelNotActive on already-cancelled duel', async () => {
        const { vault, operator, player1, testClient } = await withDuelForEmergencyCancel();
        // Cancel via player's cancelDuel first (after CANCEL_DELAY)
        await testClient.mine({ blocks: 301 });
        await vault.write.cancelDuel([1n], { account: player1.account });
        // Now try emergency cancel — should fail (already cancelled)
        await testClient.mine({ blocks: EMERGENCY_TIMEOUT });
        await assert.rejects(vault.write.emergencyCancel([1n], {
            account: operator.account,
        }), (err) => {
            assert.ok(err.message.includes('DuelNotActive'));
            return true;
        });
    });
    // ─── T6: Accounting invariant ─────────────────────────────────────────
    it('maintains accounting invariant after emergencyCancel', async () => {
        const { vault, usdc, operator, player1, player2, feeRON, feeTreasury, feeOps, testClient } = await withDuelForEmergencyCancel();
        await testClient.mine({ blocks: EMERGENCY_TIMEOUT + 1 });
        await vault.write.emergencyCancel([1n], {
            account: operator.account,
        });
        await checkInvariant(vault, usdc, [player1.account.address, player2.account.address], [feeRON.account.address, feeTreasury.account.address, feeOps.account.address]);
    });
    // ─── T7: inDuel cleared — players can create new duels ────────────────
    it('clears inDuel so both players can create new duels', async () => {
        const { vault, operator, player1, player2, testClient } = await withDuelForEmergencyCancel();
        await testClient.mine({ blocks: EMERGENCY_TIMEOUT + 1 });
        await vault.write.emergencyCancel([1n], {
            account: operator.account,
        });
        // Verify inDuel is false for both players
        assert.equal(await vault.read.inDuel([player1.account.address]), false);
        assert.equal(await vault.read.inDuel([player2.account.address]), false);
        // Verify players can enter a new duel
        await vault.write.createDuel([
            player1.account.address,
            player2.account.address,
            0, // CoinFlip
            1, // tier 1
        ], {
            account: operator.account,
            value: parseUnits('0.02', 18),
        });
        // New duel created successfully — duelId 2
        const newDuel = await vault.read.duels([2n]);
        assert.equal(newDuel[5], DuelStatus.ACTIVE);
        assert.equal(await vault.read.inDuel([player1.account.address]), true);
        assert.equal(await vault.read.inDuel([player2.account.address]), true);
    });
    // ─── JD-B: VRF mapping hygiene on cancel ─────────────────────────────
    it('late VRF callback after emergencyCancel emits LateVrfCallback and deletes the mapping', async () => {
        const { vault, operator, vrfCoordinator, publicClient, testClient } = await withDuelForEmergencyCancel();
        const duel = await vault.read.duels([1n]);
        const reqHash = duel[DUEL_FIELD.vrfRequestHash];
        await testClient.mine({ blocks: EMERGENCY_TIMEOUT + 1 });
        const cancelHash = await vault.write.emergencyCancel([1n], { account: operator.account });
        await publicClient.waitForTransactionReceipt({ hash: cancelHash });
        // The mapping survives cancellation so _fulfillRandomSeed attributes the late
        // callback to the cancelled duel, emits LateVrfCallback, and cleans the mapping.
        const lateHash = await vrfCoordinator.write.fulfillRandomSeed([vault.address, reqHash, 42n]);
        const lateReceipt = await publicClient.waitForTransactionReceipt({ hash: lateHash });
        const lateEvent = lateReceipt.logs.find((log) => {
            try {
                return (decodeEventLog({ abi: vault.abi, data: log.data, topics: log.topics }).eventName ===
                    'LateVrfCallback');
            }
            catch {
                return false;
            }
        });
        assert.ok(lateEvent, 'LateVrfCallback event must be emitted for late callback after emergencyCancel');
        const decoded = decodeEventLog({
            abi: vault.abi,
            data: lateEvent.data,
            topics: lateEvent.topics,
        });
        const args = decoded.args;
        assert.equal(args.duelId, 1n, 'LateVrfCallback duelId must match cancelled duel');
        assert.equal(args.reqHash, reqHash, 'LateVrfCallback reqHash must match original request');
        assert.equal(args.status, DuelStatus.CANCELLED, 'LateVrfCallback status must be CANCELLED');
        // Mapping is now cleaned by the callback
        const mappingAfter = await vault.read.vrfRequestToDuelId([reqHash]);
        assert.equal(mappingAfter, 0n, 'vrfRequestToDuelId must be deleted after late callback');
    });
});
//# sourceMappingURL=emergency-cancel.test.js.map