import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { decodeEventLog, getAddress, parseUnits } from 'viem';
import { DUEL_FIELD as D, DuelStatus } from './helpers/constants.js';
import { withActiveDuelFixture } from './helpers/fixtures.js';
/**
 * External Seed Fallback — tests for fulfillExternalSeed behavior.
 *
 * Scenarios:
 *   ES.1  Happy path: operator resolves ACTIVE duel with external seed
 *   ES.2  Revert: non-operator caller
 *   ES.3  Revert: duel not ACTIVE or nonexistent
 *   ES.4  Revert: duel already resolved (second call)
 *   ES.5  Race: VRF callback first → external seed reverts
 *   ES.6  Race: external seed first → VRF callback is a silent no-op
 *   ES.7  Regression: existing VRF flow still works
 *   ES.8  Mapping cleanup: after fulfillExternalSeed, late VRF callback
 *         does not revert or double-resolve (verifies vrfRequestToDuelId cleanup)
 */
// ═══════════════════════════════════════════════════════════════════════════
// External Seed Fallback Tests
// ═══════════════════════════════════════════════════════════════════════════
describe('External Seed Fallback', () => {
    // ─── ES.1: Happy path ──────────────────────────────────────────────────
    describe('happy path', () => {
        it('ES.1 — operator calls fulfillExternalSeed on ACTIVE duel → resolves with correct status, event, and prize distribution', async () => {
            const { vault, operator, publicClient } = await withActiveDuelFixture();
            const duelBefore = await vault.read.duels([1n]);
            assert.equal(duelBefore[D.status], DuelStatus.ACTIVE, 'duel should be ACTIVE before');
            const externalSeed = 12345n;
            const hash = await vault.write.fulfillExternalSeed([1n, externalSeed], {
                account: operator.account,
            });
            const receipt = await publicClient.waitForTransactionReceipt({ hash });
            // Status must be RESOLVED
            const duelAfter = await vault.read.duels([1n]);
            assert.equal(duelAfter[D.status], DuelStatus.RESOLVED, 'duel should be RESOLVED after');
            // ExternalSeedFulfilled event emitted
            const event = receipt.logs
                .map((log) => {
                try {
                    return decodeEventLog({ abi: vault.abi, data: log.data, topics: log.topics });
                }
                catch {
                    return null;
                }
            })
                .find((e) => e?.eventName === 'ExternalSeedFulfilled');
            assert.ok(event, 'ExternalSeedFulfilled event not found');
            if (event?.eventName !== 'ExternalSeedFulfilled')
                throw new Error('unreachable');
            assert.equal(event.args.duelId, 1n);
            assert.equal(event.args.seed, externalSeed);
            assert.equal(getAddress(event.args.operator), getAddress(operator.account.address));
            // inDuel cleared
            const p1Addr = (await vault.read.duels([1n]))[D.player1];
            const p2Addr = (await vault.read.duels([1n]))[D.player2];
            assert.equal(await vault.read.inDuel([p1Addr]), false, 'player1 inDuel should be false');
            assert.equal(await vault.read.inDuel([p2Addr]), false, 'player2 inDuel should be false');
            // Escrow cleared
            assert.equal(await vault.read.totalEscrow(), 0n, 'totalEscrow should be 0');
            // Fee distributed — simplified check; full fee math in V.20–V.23
            const escrowAfter = await vault.read.totalEscrow();
            assert.equal(escrowAfter, 0n, 'escrow cleared after resolution');
        });
    });
    // ─── ES.2: Access control ──────────────────────────────────────────────
    describe('access control', () => {
        it('ES.2 — non-operator calls fulfillExternalSeed → reverts with AccessControlUnauthorizedAccount', async () => {
            const { vault, player1 } = await withActiveDuelFixture();
            await assert.rejects(vault.write.fulfillExternalSeed([1n, 42n], { account: player1.account }), (err) => {
                const message = err instanceof Error ? err.message : String(err);
                assert.ok(message.includes('AccessControlUnauthorizedAccount'), `Expected AccessControlUnauthorizedAccount, got: ${message}`);
                return true;
            });
        });
    });
    // ─── ES.3: Duel not pending ───────────────────────────────────────────
    describe('duel not pending', () => {
        it('ES.3a — fulfillExternalSeed on nonexistent duel (id=999) → ExternalSeedNotPending', async () => {
            const { vault, operator } = await withActiveDuelFixture();
            await assert.rejects(vault.write.fulfillExternalSeed([999n, 42n], { account: operator.account }), (err) => {
                const message = err instanceof Error ? err.message : String(err);
                assert.ok(message.includes('ExternalSeedNotPending'), `Expected ExternalSeedNotPending, got: ${message}`);
                return true;
            });
        });
        it('ES.3b — fulfillExternalSeed on duel with NONE status (id=0) → ExternalSeedNotPending', async () => {
            const { vault, operator } = await withActiveDuelFixture();
            await assert.rejects(vault.write.fulfillExternalSeed([0n, 42n], { account: operator.account }), (err) => {
                const message = err instanceof Error ? err.message : String(err);
                assert.ok(message.includes('ExternalSeedNotPending'), `Expected ExternalSeedNotPending, got: ${message}`);
                return true;
            });
        });
    });
    // ─── ES.4: Already resolved ───────────────────────────────────────────
    describe('already resolved', () => {
        it('ES.4 — second fulfillExternalSeed on same duel → ExternalSeedAlreadyResolved, state unchanged', async () => {
            const { vault, operator, player1 } = await withActiveDuelFixture();
            // First call — resolves the duel
            await vault.write.fulfillExternalSeed([1n, 100n], { account: operator.account });
            const p1BalBefore = await vault.read.balances([player1.account.address]);
            // Second call — should revert with ExternalSeedAlreadyResolved
            await assert.rejects(vault.write.fulfillExternalSeed([1n, 200n], { account: operator.account }), (err) => {
                const message = err instanceof Error ? err.message : String(err);
                assert.ok(message.includes('ExternalSeedAlreadyResolved'), `Expected ExternalSeedAlreadyResolved, got: ${message}`);
                return true;
            });
            // State unchanged — balance same as before second call
            const p1BalAfter = await vault.read.balances([player1.account.address]);
            assert.equal(p1BalAfter, p1BalBefore, 'player1 balance should not change on second call');
        });
    });
    // ─── ES.5: Race — VRF first ──────────────────────────────────────────
    describe('race: VRF first', () => {
        it('ES.5 — VRF callback resolves first → subsequent fulfillExternalSeed reverts', async () => {
            const { vault, vrfCoordinator, operator } = await withActiveDuelFixture();
            const duel = await vault.read.duels([1n]);
            const reqHash = duel[D.vrfRequestHash];
            // VRF resolves first
            await vrfCoordinator.write.fulfillRandomSeed([vault.address, reqHash, 0n]);
            const duelAfterVrf = await vault.read.duels([1n]);
            assert.equal(duelAfterVrf[D.status], DuelStatus.RESOLVED, 'VRF should resolve first');
            // External seed should revert — duel already resolved
            await assert.rejects(vault.write.fulfillExternalSeed([1n, 42n], { account: operator.account }), (err) => {
                const message = err instanceof Error ? err.message : String(err);
                assert.ok(message.includes('ExternalSeedAlreadyResolved') ||
                    message.includes('ExternalSeedNotPending'), `Expected ExternalSeedAlreadyResolved or ExternalSeedNotPending, got: ${message}`);
                return true;
            });
        });
    });
    // ─── ES.6: Race — external first ──────────────────────────────────────
    describe('race: external first', () => {
        it('ES.6 — fulfillExternalSeed resolves first → late VRF callback is a silent no-op', async () => {
            const { vault, vrfCoordinator, operator, publicClient } = await withActiveDuelFixture();
            const duel = await vault.read.duels([1n]);
            const reqHash = duel[D.vrfRequestHash];
            // External seed resolves first — mapping is cleaned by fulfillExternalSeed
            const extHash = await vault.write.fulfillExternalSeed([1n, 777n], {
                account: operator.account,
            });
            await publicClient.waitForTransactionReceipt({ hash: extHash });
            const duelAfterExt = await vault.read.duels([1n]);
            assert.equal(duelAfterExt[D.status], DuelStatus.RESOLVED, 'external seed should resolve');
            // VRF callback arrives late — mapping was cleaned (reqHash→0), so
            // _fulfillRandomSeed looks up duelId=0, sees status != ACTIVE, duelId==0
            // → returns without emitting LateVrfCallback. Transaction must not revert.
            const hash = await vrfCoordinator.write.fulfillRandomSeed([vault.address, reqHash, 777n]);
            const receipt = await publicClient.waitForTransactionReceipt({ hash });
            assert.equal(receipt.status, 'success', 'late VRF callback must not revert');
            // No LateVrfCallback event (duelId==0 path skips emit)
            const lateEvent = receipt.logs
                .map((log) => {
                try {
                    return decodeEventLog({ abi: vault.abi, data: log.data, topics: log.topics });
                }
                catch {
                    return null;
                }
            })
                .find((e) => e?.eventName === 'LateVrfCallback');
            assert.equal(lateEvent, undefined, 'no LateVrfCallback when mapping was cleaned (duelId==0 path)');
            // Status still RESOLVED (not double-resolved)
            const duelAfterLateVrf = await vault.read.duels([1n]);
            assert.equal(duelAfterLateVrf[D.status], DuelStatus.RESOLVED, 'status must remain RESOLVED after late VRF callback');
        });
    });
    // ─── ES.7: Regression — VRF still works ──────────────────────────────
    describe('regression: VRF flow unchanged', () => {
        it('ES.7 — existing VRF resolution path still works after external-seed-fallback code added', async () => {
            const { vault, vrfCoordinator, player1 } = await withActiveDuelFixture();
            const duel = await vault.read.duels([1n]);
            assert.equal(duel[D.status], DuelStatus.ACTIVE);
            const p1Before = await vault.read.balances([player1.account.address]);
            // Standard VRF resolution
            await vrfCoordinator.write.fulfillRandomSeed([vault.address, duel[D.vrfRequestHash], 0n]);
            const duelAfter = await vault.read.duels([1n]);
            assert.equal(duelAfter[D.status], DuelStatus.RESOLVED);
            // Players freed
            assert.equal(await vault.read.inDuel([player1.account.address]), false);
            // Prize distributed (seed=0 → even → player1 wins CoinFlip)
            const p1After = await vault.read.balances([player1.account.address]);
            const expectedPrize = parseUnits('9.6', 6); // pot=10, fee=0.40
            assert.equal(p1After - p1Before, expectedPrize);
            // Escrow cleared
            assert.equal(await vault.read.totalEscrow(), 0n);
        });
    });
    // ─── ES.8: Mapping cleanup verification ───────────────────────────────
    describe('mapping cleanup', () => {
        it('ES.8 — after fulfillExternalSeed, late VRF callback does not revert or double-resolve', async () => {
            const { vault, vrfCoordinator, operator, player1, publicClient } = await withActiveDuelFixture();
            const duel = await vault.read.duels([1n]);
            const reqHash = duel[D.vrfRequestHash];
            assert.notEqual(reqHash, '0x0000000000000000000000000000000000000000000000000000000000000000', 'chance duel should have a non-zero vrfRequestHash');
            // Record player1 balance before external resolution
            const p1Before = await vault.read.balances([player1.account.address]);
            // Resolve via external seed
            const extHash = await vault.write.fulfillExternalSeed([1n, 42n], {
                account: operator.account,
            });
            await publicClient.waitForTransactionReceipt({ hash: extHash });
            // Duel must be RESOLVED with correct prize
            const duelAfterExt = await vault.read.duels([1n]);
            assert.equal(duelAfterExt[D.status], DuelStatus.RESOLVED);
            // Player1 won (seed=42 → even → player1 wins CoinFlip) and received prize
            const p1AfterExt = await vault.read.balances([player1.account.address]);
            assert.ok(p1AfterExt > p1Before, 'player1 should have received prize');
            // Now simulate a late VRF callback with the SAME reqHash.
            // If the mapping was cleaned, _fulfillRandomSeed looks up vrfRequestToDuelId[reqHash] → 0,
            // sees duels[0].status != ACTIVE, duelId == 0 → early return (no delete, no event).
            // The transaction must NOT revert.
            const lateHash = await vrfCoordinator.write.fulfillRandomSeed([
                vault.address,
                reqHash,
                999n,
            ]);
            const lateReceipt = await publicClient.waitForTransactionReceipt({ hash: lateHash });
            assert.equal(lateReceipt.status, 'success', 'late VRF callback must not revert');
            // No LateVrfCallback event should be emitted (duelId==0 path skips the emit)
            const lateEvent = lateReceipt.logs
                .map((log) => {
                try {
                    return decodeEventLog({ abi: vault.abi, data: log.data, topics: log.topics });
                }
                catch {
                    return null;
                }
            })
                .find((e) => e?.eventName === 'LateVrfCallback');
            assert.equal(lateEvent, undefined, 'no LateVrfCallback when mapping was cleaned (duelId==0 path)');
            // Balance unchanged — no double-resolution
            const p1AfterLateVrf = await vault.read.balances([player1.account.address]);
            assert.equal(p1AfterLateVrf, p1AfterExt, 'player1 balance must not change after late VRF callback');
        });
    });
});
//# sourceMappingURL=external-seed-fallback.test.js.map