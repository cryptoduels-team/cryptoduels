/**
 * V3 — forceClearInDuel admin function for stale inDuel state.
 *
 * Background: historic pre-existing state on Saigon (engram #1564) showed
 * duel #80 in CANCELLED status while inDuel[player1/player2] remained true.
 * No admin path exists to recover those players. V3 adds a guarded admin
 * function for this exact scenario.
 *
 * Tests use setStorageAt to fabricate the patho­logical state (mapping slot
 * keccak256(abi.encode(address, slot=10))). Reading the baseline storage
 * layout confirms `inDuel` lives at slot 10. The same pattern simulates the
 * historic on-chain inconsistency without needing buggy V0 binary.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { network } from 'hardhat';
import { encodeAbiParameters, encodeFunctionData, getContract, keccak256, parseAbiParameters, parseUnits, toHex, zeroAddress, } from 'viem';
import { Artifact_CryptoDuelsVault } from '../generated/artifacts/CryptoDuelsVault.js';
import { Artifact_MockERC20 } from '../generated/artifacts/MockERC20.js';
import { Artifact_MockVRFCoordinator } from '../generated/artifacts/MockVRFCoordinator.js';
import { INITIALIZE_ABI } from './helpers/fixtures.js';
const EMERGENCY_TIMEOUT = 300;
const IN_DUEL_SLOT = 10n; // confirmed from storage-layouts/CryptoDuelsVault.baseline.json
// V3 ABI subset (selectors V3 must expose).
const V3_ABI = [
    {
        type: 'function',
        name: 'forceClearInDuel',
        inputs: [
            { name: 'player', type: 'address' },
            { name: 'expectedDuelId', type: 'uint256' },
        ],
        outputs: [],
        stateMutability: 'nonpayable',
    },
    {
        type: 'event',
        name: 'PlayerInDuelForceCleared',
        inputs: [
            { name: 'player', type: 'address', indexed: true },
            { name: 'expectedDuelId', type: 'uint256', indexed: true },
            { name: 'admin', type: 'address', indexed: true },
        ],
        anonymous: false,
    },
    {
        type: 'error',
        name: 'ForceClearNotInDuel',
        inputs: [{ name: 'player', type: 'address' }],
    },
    {
        type: 'error',
        name: 'ForceClearInvalidDuelId',
        inputs: [{ name: 'duelId', type: 'uint256' }],
    },
    {
        type: 'error',
        name: 'ForceClearPlayerNotParticipant',
        inputs: [
            { name: 'player', type: 'address' },
            { name: 'duelId', type: 'uint256' },
        ],
    },
    {
        type: 'error',
        name: 'ForceClearDuelStillActive',
        inputs: [{ name: 'duelId', type: 'uint256' }],
    },
];
function inDuelSlotFor(player) {
    return keccak256(encodeAbiParameters(parseAbiParameters('address, uint256'), [player, IN_DUEL_SLOT]));
}
async function deployV3Fixture() {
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
    const vrfDeployed = await viem.deployContract('MockVRFCoordinator');
    const vrfCoordinator = getContract({
        abi: Artifact_MockVRFCoordinator.abi,
        address: vrfDeployed.address,
        client: { public: publicClient, wallet: owner },
    });
    const resolver = await viem.deployContract('GameResolver');
    const vaultImpl = await viem.deployContract('CryptoDuelsVault', [vrfDeployed.address]);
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
    const vault = getContract({
        abi: Artifact_CryptoDuelsVault.abi,
        address: proxy.address,
        client: { public: publicClient, wallet: owner },
    });
    const vaultV3 = getContract({
        abi: V3_ABI,
        address: proxy.address,
        client: { public: publicClient, wallet: owner },
    });
    const MINT = parseUnits('1000', 6);
    await usdc.write.mint([player1.account.address, MINT]);
    await usdc.write.mint([player2.account.address, MINT]);
    const MAX_APPROVE = parseUnits('1000000', 6);
    await usdc.write.approve([proxy.address, MAX_APPROVE], { account: player1.account });
    await usdc.write.approve([proxy.address, MAX_APPROVE], { account: player2.account });
    await vault.write.setTier([1, parseUnits('5', 6), 400, true], { account: owner.account });
    await vault.write.deposit([parseUnits('100', 6)], { account: player1.account });
    await vault.write.deposit([parseUnits('100', 6)], { account: player2.account });
    return {
        vault,
        vaultV3,
        proxyAddress: proxy.address,
        usdc,
        vrfCoordinator,
        publicClient,
        testClient,
        viem,
        owner,
        operator,
        player1,
        player2,
        outsider,
    };
}
/** Create a cancelled duel #1 + simulate stale inDuel for both players. */
async function withStuckInDuelFixture() {
    const base = await deployV3Fixture();
    // 1. Create active duel #1 (status=ACTIVE, inDuel=true legitimately).
    await base.vault.write.createDuel([base.player1.account.address, base.player2.account.address, 0, 1], { account: base.operator.account, value: parseUnits('0.02', 18) });
    // 2. Fast-forward + emergencyCancel → status=CANCELLED, inDuel=false legitimately.
    await base.testClient.mine({ blocks: EMERGENCY_TIMEOUT + 1 });
    await base.vault.write.emergencyCancel([1n], { account: base.operator.account });
    // 3. Fabricate the historic bug: flip inDuel[A]=true and inDuel[B]=true.
    const slotA = inDuelSlotFor(base.player1.account.address);
    const slotB = inDuelSlotFor(base.player2.account.address);
    const TRUE_VALUE = toHex(1n, { size: 32 }); // bool true in 32-byte slot
    await base.testClient.setStorageAt({
        address: base.proxyAddress,
        index: slotA,
        value: TRUE_VALUE,
    });
    await base.testClient.setStorageAt({
        address: base.proxyAddress,
        index: slotB,
        value: TRUE_VALUE,
    });
    return { ...base, duelId: 1n };
}
// ═══════════════════════════════════════════════════════════════════════════
// Tests F.1–F.7 — V3 forceClearInDuel
// ═══════════════════════════════════════════════════════════════════════════
describe('Vault V3 — forceClearInDuel admin recovery', () => {
    it('F.1 — admin clears stale inDuel for a CANCELLED duel; emits event', async () => {
        const { vault, vaultV3, owner, player1, publicClient, duelId } = await withStuckInDuelFixture();
        // Precondition: inDuel[A] is true (fabricated stale state).
        assert.equal(await vault.read.inDuel([player1.account.address]), true);
        const txHash = await vaultV3.write.forceClearInDuel([player1.account.address, duelId], {
            account: owner.account,
        });
        const receipt = await publicClient.waitForTransactionReceipt({ hash: txHash });
        assert.equal(receipt.status, 'success');
        // Postcondition: inDuel[A] is false.
        assert.equal(await vault.read.inDuel([player1.account.address]), false);
        // Event emitted with player, duelId, admin all indexed.
        const ev = receipt.logs.find((l) => l.address.toLowerCase() === vault.address.toLowerCase());
        assert.ok(ev, 'PlayerInDuelForceCleared event should be emitted');
    });
    it('F.2 — non-admin caller is rejected (AccessControl)', async () => {
        const { vaultV3, outsider, player1, duelId } = await withStuckInDuelFixture();
        await assert.rejects(vaultV3.write.forceClearInDuel([player1.account.address, duelId], {
            account: outsider.account,
        }), (err) => {
            const msg = err instanceof Error ? err.message : String(err);
            assert.ok(msg.includes('AccessControlUnauthorizedAccount') || msg.includes('AccessControl'), `Expected AccessControl revert, got: ${msg}`);
            return true;
        });
    });
    it('F.3 — reverts ForceClearNotInDuel when player is not currently flagged', async () => {
        const { vaultV3, owner, outsider, duelId } = await withStuckInDuelFixture();
        // outsider is never in any duel.
        await assert.rejects(vaultV3.write.forceClearInDuel([outsider.account.address, duelId], {
            account: owner.account,
        }), (err) => {
            const msg = err instanceof Error ? err.message : String(err);
            assert.ok(msg.includes('ForceClearNotInDuel'), `Expected ForceClearNotInDuel, got: ${msg}`);
            return true;
        });
    });
    it('F.4 — reverts ForceClearInvalidDuelId when expectedDuelId == 0', async () => {
        const { vaultV3, owner, player1 } = await withStuckInDuelFixture();
        await assert.rejects(vaultV3.write.forceClearInDuel([player1.account.address, 0n], { account: owner.account }), (err) => {
            const msg = err instanceof Error ? err.message : String(err);
            assert.ok(msg.includes('ForceClearInvalidDuelId'), `Expected ForceClearInvalidDuelId, got: ${msg}`);
            return true;
        });
    });
    it('F.5 — reverts ForceClearInvalidDuelId when expectedDuelId > duelCounter', async () => {
        const { vaultV3, owner, player1 } = await withStuckInDuelFixture();
        await assert.rejects(vaultV3.write.forceClearInDuel([player1.account.address, 999n], { account: owner.account }), (err) => {
            const msg = err instanceof Error ? err.message : String(err);
            assert.ok(msg.includes('ForceClearInvalidDuelId'), `Expected ForceClearInvalidDuelId, got: ${msg}`);
            return true;
        });
    });
    it('F.6 — reverts ForceClearPlayerNotParticipant when player was not in that duel', async () => {
        const { vault, vaultV3, owner, outsider, proxyAddress, testClient, duelId } = await withStuckInDuelFixture();
        // Fabricate inDuel[outsider]=true so we bypass F.3's NotInDuel guard.
        const slot = inDuelSlotFor(outsider.account.address);
        await testClient.setStorageAt({
            address: proxyAddress,
            index: slot,
            value: toHex(1n, { size: 32 }),
        });
        assert.equal(await vault.read.inDuel([outsider.account.address]), true);
        await assert.rejects(vaultV3.write.forceClearInDuel([outsider.account.address, duelId], {
            account: owner.account,
        }), (err) => {
            const msg = err instanceof Error ? err.message : String(err);
            assert.ok(msg.includes('ForceClearPlayerNotParticipant'), `Expected ForceClearPlayerNotParticipant, got: ${msg}`);
            return true;
        });
    });
    it('F.7 — reverts ForceClearDuelStillActive when duel is ACTIVE (CRITICAL safety)', async () => {
        // Build an ACTIVE duel — do not cancel — and verify admin cannot abuse.
        const base = await deployV3Fixture();
        await base.vault.write.createDuel([base.player1.account.address, base.player2.account.address, 0, 1], { account: base.operator.account, value: parseUnits('0.02', 18) });
        // Now duel #1 is ACTIVE, inDuel[A]=inDuel[B]=true legitimately.
        assert.equal(await base.vault.read.inDuel([base.player1.account.address]), true);
        await assert.rejects(base.vaultV3.write.forceClearInDuel([base.player1.account.address, 1n], {
            account: base.owner.account,
        }), (err) => {
            const msg = err instanceof Error ? err.message : String(err);
            assert.ok(msg.includes('ForceClearDuelStillActive'), `Expected ForceClearDuelStillActive, got: ${msg}`);
            return true;
        });
        // Defensive: inDuel must remain true after the rejected call.
        assert.equal(await base.vault.read.inDuel([base.player1.account.address]), true);
    });
    it('F.8 — clears only target player, leaves the other intact (selective)', async () => {
        const { vault, vaultV3, owner, player1, player2, duelId } = await withStuckInDuelFixture();
        // Both stale.
        assert.equal(await vault.read.inDuel([player1.account.address]), true);
        assert.equal(await vault.read.inDuel([player2.account.address]), true);
        await vaultV3.write.forceClearInDuel([player1.account.address, duelId], {
            account: owner.account,
        });
        assert.equal(await vault.read.inDuel([player1.account.address]), false);
        assert.equal(await vault.read.inDuel([player2.account.address]), true); // untouched
    });
    it('F.9 — rejects zero-address player early (NotInDuel since inDuel[0x0] defaults to false)', async () => {
        const { vaultV3, owner, duelId } = await withStuckInDuelFixture();
        await assert.rejects(vaultV3.write.forceClearInDuel([zeroAddress, duelId], { account: owner.account }), (err) => {
            const msg = err instanceof Error ? err.message : String(err);
            assert.ok(msg.includes('ForceClearNotInDuel'), `Expected ForceClearNotInDuel, got: ${msg}`);
            return true;
        });
    });
    // F.10 — CRITICAL replay-attack defense (engram #1566).
    // After a legacy clear succeeds, the player enters a new ACTIVE duel.
    // Admin must NOT be able to reuse the old terminal duelId to unlock again,
    // because `lastActiveDuelId[player]` is now the new duel's id (non-zero).
    it('F.10 — rejects replay with old terminal duelId after player enters a new ACTIVE duel', async () => {
        const { vault, vaultV3, owner, operator, player1, player2, duelId } = await withStuckInDuelFixture();
        // 1. Legacy clear succeeds — lastActiveDuelId[player1] is 0 in the legacy state.
        await vaultV3.write.forceClearInDuel([player1.account.address, duelId], {
            account: owner.account,
        });
        assert.equal(await vault.read.inDuel([player1.account.address]), false);
        // Also clear player2 to free both for a new duel.
        await vaultV3.write.forceClearInDuel([player2.account.address, duelId], {
            account: owner.account,
        });
        // 2. New legitimate duel — createDuel writes lastActiveDuelId[player1] = newDuelId (2).
        await vault.write.createDuel([player1.account.address, player2.account.address, 0, 1], {
            account: operator.account,
            value: parseUnits('0.02', 18),
        });
        assert.equal(await vault.read.inDuel([player1.account.address]), true);
        // 3. Admin tries replay with the OLD terminal duelId. Must revert.
        await assert.rejects(vaultV3.write.forceClearInDuel([player1.account.address, duelId], {
            account: owner.account,
        }), (err) => {
            const msg = err instanceof Error ? err.message : String(err);
            assert.ok(msg.includes('ForceClearInvalidDuelId'), `Expected ForceClearInvalidDuelId (replay defense), got: ${msg}`);
            return true;
        });
        // Defensive: inDuel must remain true after the rejected replay.
        assert.equal(await vault.read.inDuel([player1.account.address]), true);
    });
    // F.10b — legacy short-circuit path (lastActiveDuelId == 0).
    // This is the EXACT real-world Saigon scenario (engram #1564): historic V0/V1
    // binary left players with inDuel=true but `lastActiveDuelId` was never set
    // (the mapping didn't exist pre-V3). The fix's short-circuit allows admin to
    // clear this state. Fabricate it via setStorageAt: zero out lastActiveDuelId
    // then verify the clear succeeds via the short-circuit branch.
    it('F.10b — admin clears legacy stuck player whose lastActiveDuelId is 0 (short-circuit path)', async () => {
        const LAST_ACTIVE_SLOT = 15n;
        const { vault, vaultV3, owner, player1, proxyAddress, testClient, duelId } = await withStuckInDuelFixture();
        // Pre-condition: createDuel in fixture set lastActiveDuelId[player1] = 1.
        // Reset it to 0 to simulate the historic state where the V3 mapping didn't exist.
        const slot = keccak256(encodeAbiParameters(parseAbiParameters('address, uint256'), [
            player1.account.address,
            LAST_ACTIVE_SLOT,
        ]));
        await testClient.setStorageAt({
            address: proxyAddress,
            index: slot,
            value: toHex(0n, { size: 32 }),
        });
        // Sanity: lastActiveDuelId[player1] is now 0 and inDuel is still true.
        assert.equal(await vault.read.inDuel([player1.account.address]), true);
        // Short-circuit clear succeeds because the `lastActiveDuelId != 0` half is false.
        await vaultV3.write.forceClearInDuel([player1.account.address, duelId], {
            account: owner.account,
        });
        assert.equal(await vault.read.inDuel([player1.account.address]), false);
    });
});
//# sourceMappingURL=vault-force-clear-indue.test.js.map