/**
 * Vault VRF Fee Fallback Tests — V5 storage + reinitializer + admin setter.
 * RED phase: all tests fail until CryptoDuelsVault.sol is updated with slot 17
 * `vrfFeeFallback` + `reinitializeV5` + `setVrfFeeFallback`.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { network } from 'hardhat';
import { decodeEventLog, encodeFunctionData, getContract, parseEther } from 'viem';
import { Artifact_CryptoDuelsVault } from '../generated/artifacts/CryptoDuelsVault.js';
import { Artifact_MockERC20 } from '../generated/artifacts/MockERC20.js';
import { Artifact_MockVRFCoordinator } from '../generated/artifacts/MockVRFCoordinator.js';
import { INITIALIZE_ABI } from './helpers/fixtures.js';
// V5 ABI subset — declared inline to remain RED-safe (no reliance on updated artifact).
const V5_ABI = [
    {
        type: 'function',
        name: 'reinitializeV5',
        inputs: [{ name: 'initialFallback', type: 'uint256' }],
        outputs: [],
        stateMutability: 'nonpayable',
    },
    {
        type: 'function',
        name: 'vrfFeeFallback',
        inputs: [],
        outputs: [{ type: 'uint256' }],
        stateMutability: 'view',
    },
    {
        type: 'function',
        name: 'setVrfFeeFallback',
        inputs: [{ name: 'newFallback', type: 'uint256' }],
        outputs: [],
        stateMutability: 'nonpayable',
    },
    {
        type: 'event',
        name: 'VrfFeeFallbackUpdated',
        inputs: [
            { name: 'oldFallback', type: 'uint256', indexed: false },
            { name: 'newFallback', type: 'uint256', indexed: false },
            { name: 'admin', type: 'address', indexed: true },
        ],
        anonymous: false,
    },
    {
        type: 'error',
        name: 'FallbackOutOfRange',
        inputs: [
            { name: 'provided', type: 'uint256' },
            { name: 'minAllowed', type: 'uint256' },
            { name: 'maxAllowed', type: 'uint256' },
        ],
    },
];
const DEFAULT_FALLBACK = parseEther('0.05'); // 0.05 RON — covers Saigon real fee (~0.036) + ~40% buffer
const MIN_FALLBACK = parseEther('0.001'); // 0.001 RON floor
const MAX_FALLBACK = parseEther('1'); // 1 RON ceiling
// Fixture: fresh deploy (no reinitializeV5 called — caller decides).
async function deployBaseFixture() {
    const { viem } = await network.create();
    const publicClient = await viem.getPublicClient();
    const testClient = await viem.getTestClient();
    const [owner, operator, player1, player2, feeRON, feeTreasury, feeOps, outsider] = await viem.getWalletClients();
    const usdcDeployed = await viem.deployContract('MockERC20', ['USDC', 'USDC', 6]);
    const usdc = getContract({
        abi: Artifact_MockERC20.abi,
        address: usdcDeployed.address,
        client: { public: publicClient, wallet: owner },
    });
    const vrfCoordinatorDeployed = await viem.deployContract('MockVRFCoordinator');
    const vrfCoordinator = getContract({
        abi: Artifact_MockVRFCoordinator.abi,
        address: vrfCoordinatorDeployed.address,
        client: { public: publicClient, wallet: owner },
    });
    const resolver = await viem.deployContract('GameResolver');
    const vaultImpl = await viem.deployContract('CryptoDuelsVault', [vrfCoordinatorDeployed.address]);
    const initData = encodeFunctionData({
        abi: INITIALIZE_ABI,
        functionName: 'initialize',
        args: [
            owner.account.address,
            operator.account.address,
            feeRON.account.address,
            feeTreasury.account.address,
            feeOps.account.address,
            resolver.address,
            usdc.address,
        ],
    });
    const proxy = await viem.deployContract('TestProxy', [vaultImpl.address, initData]);
    const vaultV1 = getContract({
        abi: Artifact_CryptoDuelsVault.abi,
        address: proxy.address,
        client: { public: publicClient, wallet: owner },
    });
    const vaultV5 = getContract({
        abi: V5_ABI,
        address: proxy.address,
        client: { public: publicClient, wallet: owner },
    });
    return {
        vault: vaultV1,
        vaultV5,
        proxyAddress: proxy.address,
        vaultImpl,
        usdc,
        resolver,
        vrfCoordinator,
        publicClient,
        testClient,
        viem,
        owner,
        operator,
        player1,
        player2,
        feeRON,
        feeTreasury,
        feeOps,
        outsider,
    };
}
/** Fixture: fresh deploy with reinitializeV5 already called (default fallback). */
async function deployV5Fixture() {
    const base = await deployBaseFixture();
    await base.vaultV5.write.reinitializeV5([DEFAULT_FALLBACK], {
        account: base.owner.account,
    });
    return base;
}
// ═══════════════════════════════════════════════════════════════════════════
// Tests
// ═══════════════════════════════════════════════════════════════════════════
describe('Vault VRF Fee Fallback (V5)', () => {
    // ─── CFF.1–CFF.2: Storage + initialization ──────────────────────────────
    describe('storage + initialization', () => {
        it('CFF.1 — vrfFeeFallback is a public state variable after V5', async () => {
            const { vaultV5 } = await deployV5Fixture();
            const fallback = await vaultV5.read.vrfFeeFallback();
            assert.equal(typeof fallback, 'bigint');
        });
        it('CFF.2 — after reinitializeV5(0.05 RON), vrfFeeFallback == 0.05 RON', async () => {
            const { vaultV5 } = await deployV5Fixture();
            const fallback = await vaultV5.read.vrfFeeFallback();
            assert.equal(fallback, DEFAULT_FALLBACK);
        });
    });
    // ─── CFF.3: Reinitializer guards ────────────────────────────────────────
    describe('reinitializeV5 guards', () => {
        it('CFF.3a — fresh deploy: initialize() seeds vrfFeeFallback; reinitializeV5 silently no-ops (no event)', async () => {
            // On a fresh deploy via initialize(), vrfFeeFallback is already set.
            // reinitializeV5 must advance the initializer counter but NOT emit VrfFeeFallbackUpdated
            // (the "if zero" guard skips the set).
            const { vaultV5, proxyAddress, publicClient, owner } = await deployBaseFixture();
            const txHash = await vaultV5.write.reinitializeV5([DEFAULT_FALLBACK], {
                account: owner.account,
            });
            const receipt = await publicClient.waitForTransactionReceipt({ hash: txHash });
            // Assert absence of VrfFeeFallbackUpdated event in this receipt.
            const fallbackUpdatedEvents = receipt.logs.filter((log) => {
                try {
                    const decoded = decodeEventLog({
                        abi: V5_ABI,
                        data: log.data,
                        topics: log.topics,
                    });
                    return decoded.eventName === 'VrfFeeFallbackUpdated';
                }
                catch {
                    return false;
                }
            });
            assert.equal(fallbackUpdatedEvents.length, 0, 'VrfFeeFallbackUpdated must NOT be emitted when initialize() already seeded the value');
        });
        it('CFF.3b — legacy proxy (slot 17 = 0): reinitializeV5 seeds and emits VrfFeeFallbackUpdated', async () => {
            // Simulate a V4 proxy where slot 17 is still zero (vrfFeeFallback not yet set).
            // We zero-out slot 17 via testClient.setStorageAt to mimic a pre-V5 proxy.
            const { vaultV5, proxyAddress, publicClient, testClient, owner } = await deployBaseFixture();
            // Force slot 17 to 0 (vrfFeeFallback slot, added in V5).
            // _initialized lives at an ERC-7201 namespaced slot (not in linear storage) so this is safe.
            await testClient.setStorageAt({
                address: proxyAddress,
                index: 17,
                value: '0x0000000000000000000000000000000000000000000000000000000000000000',
            });
            const txHash = await vaultV5.write.reinitializeV5([DEFAULT_FALLBACK], {
                account: owner.account,
            });
            const receipt = await publicClient.waitForTransactionReceipt({ hash: txHash });
            // Must emit VrfFeeFallbackUpdated(0, DEFAULT_FALLBACK).
            const fallbackEvents = receipt.logs
                .map((log) => {
                try {
                    return decodeEventLog({ abi: V5_ABI, data: log.data, topics: log.topics });
                }
                catch {
                    return null;
                }
            })
                .filter((e) => e?.eventName === 'VrfFeeFallbackUpdated');
            assert.equal(fallbackEvents.length, 1, 'VrfFeeFallbackUpdated must be emitted once');
            const ev = fallbackEvents[0];
            assert.equal(ev.args.oldFallback, 0n);
            assert.equal(ev.args.newFallback, DEFAULT_FALLBACK);
            assert.equal(ev.args.admin.toLowerCase(), owner.account.address.toLowerCase());
        });
        it('CFF.3c — calling reinitializeV5 twice reverts (initializer version=5 guard)', async () => {
            const { vaultV5, owner } = await deployV5Fixture();
            await assert.rejects(vaultV5.write.reinitializeV5([DEFAULT_FALLBACK], { account: owner.account }), (err) => {
                const msg = err instanceof Error ? err.message : String(err);
                assert.ok(msg.includes('InvalidInitialization') || msg.includes('AlreadyInitialized'), `Expected initializer guard revert, got: ${msg}`);
                return true;
            });
        });
    });
    // ─── CFF.4: Bounds check on reinitializeV5 arg ──────────────────────────
    describe('reinitializeV5 bounds', () => {
        it('CFF.4 — reinitializeV5 with 0 reverts FallbackOutOfRange (bounds check before zero-guard)', async () => {
            // Bounds check MUST fire before the "if zero, skip" guard.
            // We zero-out slot 17 to simulate a legacy proxy so the zero-guard would normally proceed.
            const { vaultV5, proxyAddress, testClient, owner } = await deployBaseFixture();
            await testClient.setStorageAt({
                address: proxyAddress,
                index: 17,
                value: '0x0000000000000000000000000000000000000000000000000000000000000000',
            });
            await assert.rejects(vaultV5.write.reinitializeV5([0n], { account: owner.account }), (err) => {
                const msg = err instanceof Error ? err.message : String(err);
                assert.ok(msg.includes('FallbackOutOfRange'), `Expected FallbackOutOfRange revert, got: ${msg}`);
                return true;
            });
        });
    });
    // ─── CFF.5–CFF.7: setVrfFeeFallback admin setter ────────────────────────
    describe('setVrfFeeFallback admin setter', () => {
        it('CFF.5 — setVrfFeeFallback updates storage and emits VrfFeeFallbackUpdated', async () => {
            const { vaultV5, publicClient, owner } = await deployV5Fixture();
            const newFallback = parseEther('1');
            const txHash = await vaultV5.write.setVrfFeeFallback([newFallback], {
                account: owner.account,
            });
            const receipt = await publicClient.waitForTransactionReceipt({ hash: txHash });
            const updated = await vaultV5.read.vrfFeeFallback();
            assert.equal(updated, newFallback);
            const events = receipt.logs
                .map((log) => {
                try {
                    return decodeEventLog({ abi: V5_ABI, data: log.data, topics: log.topics });
                }
                catch {
                    return null;
                }
            })
                .filter((e) => e?.eventName === 'VrfFeeFallbackUpdated');
            assert.equal(events.length, 1);
            const ev = events[0];
            assert.equal(ev.args.oldFallback, DEFAULT_FALLBACK);
            assert.equal(ev.args.newFallback, newFallback);
            assert.equal(ev.args.admin.toLowerCase(), owner.account.address.toLowerCase());
        });
        it('CFF.6 — setVrfFeeFallback(0) reverts FallbackOutOfRange', async () => {
            const { vaultV5, owner } = await deployV5Fixture();
            await assert.rejects(vaultV5.write.setVrfFeeFallback([0n], { account: owner.account }), (err) => {
                const msg = err instanceof Error ? err.message : String(err);
                assert.ok(msg.includes('FallbackOutOfRange'), `Expected FallbackOutOfRange, got: ${msg}`);
                return true;
            });
        });
        it('CFF.7 — setVrfFeeFallback(above 1 RON) reverts FallbackOutOfRange', async () => {
            const { vaultV5, owner } = await deployV5Fixture();
            await assert.rejects(vaultV5.write.setVrfFeeFallback([parseEther('2')], { account: owner.account }), (err) => {
                const msg = err instanceof Error ? err.message : String(err);
                assert.ok(msg.includes('FallbackOutOfRange'), `Expected FallbackOutOfRange, got: ${msg}`);
                return true;
            });
        });
    });
    // ─── CFF.8: Non-admin access control ────────────────────────────────────
    describe('access control', () => {
        it('CFF.8 — setVrfFeeFallback from non-admin reverts AccessControl', async () => {
            const { vaultV5, outsider } = await deployV5Fixture();
            await assert.rejects(vaultV5.write.setVrfFeeFallback([DEFAULT_FALLBACK], { account: outsider.account }), (err) => {
                const msg = err instanceof Error ? err.message : String(err);
                assert.ok(msg.includes('AccessControl') || msg.includes('missing role'), `Expected AccessControl revert, got: ${msg}`);
                return true;
            });
        });
    });
    // ─── CFF.9: Storage layout guard ────────────────────────────────────────
    describe('storage layout', () => {
        it('CFF.9 — slot 14 (vrfGasPriceOffset) unchanged after V5; slot 17 holds vrfFeeFallback', async () => {
            const { vaultV5, vault, proxyAddress, publicClient } = await deployV5Fixture();
            // Slot 14 = vrfGasPriceOffset (set to 30 gwei by initialize())
            const slot14Raw = await publicClient.getStorageAt({ address: proxyAddress, slot: '0xe' });
            assert.ok(slot14Raw !== undefined, 'slot 14 must be readable');
            const slot14 = BigInt(slot14Raw);
            assert.equal(slot14, 30000000000n, 'slot 14 (vrfGasPriceOffset) must remain 30 gwei');
            // Slot 17 = vrfFeeFallback (set to DEFAULT_FALLBACK by reinitializeV5 in fixture)
            const fallback = await vaultV5.read.vrfFeeFallback();
            assert.equal(fallback, DEFAULT_FALLBACK, 'slot 17 (vrfFeeFallback) must equal DEFAULT_FALLBACK');
        });
    });
});
//# sourceMappingURL=vault-vrf-fee-fallback.test.js.map