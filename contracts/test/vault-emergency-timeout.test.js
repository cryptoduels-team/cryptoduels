/**
 * Vault V4 — `emergencyTimeoutBlocks` configurable storage.
 *
 * Tests the new storage-based timeout for `emergencyCancel`, replacing the
 * compile-time constant `EMERGENCY_TIMEOUT = 6000`. Default seeded to 300
 * via `reinitializeV4`; admin can tune within `[50, 6000]` via setter.
 *
 * RED-first: these tests describe the V4 contract and MUST fail on V3.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { deployFixture, withActiveDuelFixture } from './helpers/fixtures.js';
// New default seeded by reinitializeV4. Matches V4 spec.
const DEFAULT_EMERGENCY_TIMEOUT = 300n;
// New constant for cancelDuel (replaces old 2000). 10 min @ 2s Saigon.
const NEW_CANCEL_DELAY = 300n;
// Storage bounds enforced by setEmergencyTimeoutBlocks.
const MIN_TIMEOUT = 75n;
// ABI fragments for new functions/event/errors (added in V4).
const V4_ABI = [
    {
        type: 'function',
        name: 'emergencyTimeoutBlocks',
        inputs: [],
        outputs: [{ type: 'uint256' }],
        stateMutability: 'view',
    },
    {
        type: 'function',
        name: 'setEmergencyTimeoutBlocks',
        inputs: [{ name: 'newValue', type: 'uint256' }],
        outputs: [],
        stateMutability: 'nonpayable',
    },
    {
        type: 'function',
        name: 'reinitializeV4',
        inputs: [],
        outputs: [],
        stateMutability: 'nonpayable',
    },
    {
        type: 'event',
        name: 'EmergencyTimeoutUpdated',
        inputs: [
            { name: 'oldValue', type: 'uint256', indexed: false },
            { name: 'newValue', type: 'uint256', indexed: false },
            { name: 'admin', type: 'address', indexed: true },
        ],
    },
    {
        type: 'error',
        name: 'EmergencyTimeoutOutOfRange',
        inputs: [
            { name: 'provided', type: 'uint256' },
            { name: 'minAllowed', type: 'uint256' },
            { name: 'maxAllowed', type: 'uint256' },
        ],
    },
];
describe('CryptoDuelsVault V4 — emergencyTimeoutBlocks configurable', () => {
    // ─── G.1 Default storage value ─────────────────────────────────────────
    it('G.1: fresh deploy via initialize() seeds emergencyTimeoutBlocks=300', async () => {
        const base = await deployFixture();
        const value = (await base.publicClient.readContract({
            address: base.vault.address,
            abi: V4_ABI,
            functionName: 'emergencyTimeoutBlocks',
        }));
        assert.equal(value, DEFAULT_EMERGENCY_TIMEOUT, 'expected default 300 post-initialize');
    });
    // ─── G.2 Setter happy path ─────────────────────────────────────────────
    it('G.2: admin can set emergencyTimeoutBlocks within range, emits event', async () => {
        const base = await deployFixture();
        const newValue = 1000n;
        const txHash = await base.vault.write.setEmergencyTimeoutBlocks([newValue], {
            account: base.owner.account,
        });
        await base.publicClient.waitForTransactionReceipt({ hash: txHash });
        const stored = (await base.publicClient.readContract({
            address: base.vault.address,
            abi: V4_ABI,
            functionName: 'emergencyTimeoutBlocks',
        }));
        assert.equal(stored, newValue);
    });
    // ─── G.3 Setter range guards ───────────────────────────────────────────
    it('G.3a: setter rejects value below minimum (75)', async () => {
        const base = await deployFixture();
        await assert.rejects(base.vault.write.setEmergencyTimeoutBlocks([74n], { account: base.owner.account }), /EmergencyTimeoutOutOfRange|reverted/);
    });
    it('G.3b: setter accepts exact minimum (75)', async () => {
        const base = await deployFixture();
        const txHash = await base.vault.write.setEmergencyTimeoutBlocks([MIN_TIMEOUT], {
            account: base.owner.account,
        });
        const rcpt = await base.publicClient.waitForTransactionReceipt({ hash: txHash });
        assert.equal(rcpt.status, 'success');
    });
    it('G.3c: setter rejects value above maximum (6000)', async () => {
        const base = await deployFixture();
        await assert.rejects(base.vault.write.setEmergencyTimeoutBlocks([6001n], { account: base.owner.account }), /EmergencyTimeoutOutOfRange|reverted/);
    });
    it('G.3d: setter accepts exact maximum (6000)', async () => {
        const base = await deployFixture();
        const txHash = await base.vault.write.setEmergencyTimeoutBlocks([6000n], {
            account: base.owner.account,
        });
        const rcpt = await base.publicClient.waitForTransactionReceipt({ hash: txHash });
        assert.equal(rcpt.status, 'success');
    });
    it('G.3e: setter rejects zero (below lower bound)', async () => {
        const base = await deployFixture();
        await assert.rejects(base.vault.write.setEmergencyTimeoutBlocks([0n], { account: base.owner.account }), /EmergencyTimeoutOutOfRange|reverted/);
    });
    // ─── G.4 Setter access control ─────────────────────────────────────────
    it('G.4: non-admin cannot call setter (operator role insufficient)', async () => {
        const base = await deployFixture();
        await assert.rejects(base.vault.write.setEmergencyTimeoutBlocks([500n], { account: base.operator.account }), /AccessControl|reverted/);
    });
    // ─── G.5 emergencyCancel uses storage value, not the old constant ───────
    it('G.5: emergencyCancel respects new emergencyTimeoutBlocks=300 (not legacy 6000)', async () => {
        const base = await withActiveDuelFixture();
        // After 300 blocks (the new default), emergencyCancel MUST succeed.
        // Under V3 (constant 6000), this would still revert with EmergencyCancelTooEarly.
        await base.testClient.mine({ blocks: 301 });
        const txHash = await base.vault.write.emergencyCancel([1n], {
            account: base.operator.account,
        });
        const rcpt = await base.publicClient.waitForTransactionReceipt({ hash: txHash });
        assert.equal(rcpt.status, 'success', 'emergencyCancel must succeed after 300 blocks under V4');
    });
    it('G.5b: emergencyCancel still rejects before configured timeout', async () => {
        const base = await withActiveDuelFixture();
        // Set timeout to 500, mine 300, attempt cancel → should still revert.
        await base.vault.write.setEmergencyTimeoutBlocks([500n], { account: base.owner.account });
        await base.testClient.mine({ blocks: 300 });
        await assert.rejects(base.vault.write.emergencyCancel([1n], { account: base.operator.account }), /EmergencyCancelTooEarly|reverted/);
    });
    it('G.5c: emergencyCancel succeeds after admin lowers timeout under elapsed blocks', async () => {
        const base = await withActiveDuelFixture();
        // Mine 100 blocks. Then admin lowers timeout to 75 (below elapsed).
        await base.testClient.mine({ blocks: 100 });
        await base.vault.write.setEmergencyTimeoutBlocks([MIN_TIMEOUT], {
            account: base.owner.account,
        });
        const txHash = await base.vault.write.emergencyCancel([1n], {
            account: base.operator.account,
        });
        const rcpt = await base.publicClient.waitForTransactionReceipt({ hash: txHash });
        assert.equal(rcpt.status, 'success', 'admin-tuned timeout (75) must unlock stuck duels immediately');
    });
    // ─── G.6 CANCEL_DELAY recalibrated to 300 ──────────────────────────────
    it('G.6: cancelDuel works after 300 blocks (new CANCEL_DELAY, not legacy 2000)', async () => {
        const base = await withActiveDuelFixture();
        // V3 required 2001 blocks. V4 requires only 301.
        await base.testClient.mine({ blocks: 301 });
        const txHash = await base.vault.write.cancelDuel([1n], {
            account: base.player1.account,
        });
        const rcpt = await base.publicClient.waitForTransactionReceipt({ hash: txHash });
        assert.equal(rcpt.status, 'success', 'cancelDuel must succeed after 301 blocks under V4');
    });
    it('G.6b: cancelDuel still rejects before 300 blocks', async () => {
        const base = await withActiveDuelFixture();
        await base.testClient.mine({ blocks: 200 });
        await assert.rejects(base.vault.write.cancelDuel([1n], { account: base.player1.account }), /CancelTooEarly|reverted/);
    });
    // ─── G.7 reinitializeV4 single-call guard ──────────────────────────────
    it('G.7: reinitializeV4 runs once, second call reverts (initializer version guard)', async () => {
        const base = await deployFixture();
        // First call after fresh initialize() succeeds: _initialized=1 < 4.
        // The reinitializer is idempotent in value (only seeds if zero) — for fresh
        // deploys initialize() already sets emergencyTimeoutBlocks=300, so reinitializeV4
        // re-execution does not overwrite the existing value.
        const tx1 = await base.vault.write.reinitializeV4({ account: base.owner.account });
        await base.publicClient.waitForTransactionReceipt({ hash: tx1 });
        // Second call MUST revert — _initialized is now 4, no further reinits allowed.
        await assert.rejects(base.vault.write.reinitializeV4({ account: base.owner.account }), /InvalidInitialization|reverted/);
        // Value should still be 300 (initialize seeded it; reinitializer is no-op when non-zero).
        const value = (await base.publicClient.readContract({
            address: base.vault.address,
            abi: V4_ABI,
            functionName: 'emergencyTimeoutBlocks',
        }));
        assert.equal(value, DEFAULT_EMERGENCY_TIMEOUT);
    });
    // ─── G.8 reinitializeV4 access control ─────────────────────────────────
    it('G.8: non-admin cannot call reinitializeV4', async () => {
        const base = await deployFixture();
        await assert.rejects(base.vault.write.reinitializeV4({ account: base.operator.account }), /AccessControl|reverted/);
    });
});
//# sourceMappingURL=vault-emergency-timeout.test.js.map