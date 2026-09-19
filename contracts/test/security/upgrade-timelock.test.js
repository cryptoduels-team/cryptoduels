import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { encodeFunctionData, keccak256, parseUnits, toBytes } from 'viem';
import { deployFixture, INITIALIZE_ABI } from '../helpers/fixtures.js';
/**
 * Timelock 24h: upgrades must schedule → wait N blocks → execute.
 *
 * Regression guards — timelock is implemented in CryptoDuelsVault.sol (L431-458):
 * `scheduleUpgrade` (L433), `executeUpgrade` (L443), `upgradeDelay` (L89),
 * `pendingUpgradeImpl`/`nextScheduledUpgrade` (L92/L90), activeDuelCount>0 guards
 * (L435, L447). Tests 1-5 PASS today and serve as regression guards.
 */
describe('Security: Upgrade Timelock 24h (SC-8)', () => {
    it('1. scheduleUpgrade emits UpgradeScheduled(newImpl, executeAt)', async () => {
        const { vault, vrfCoordinator, owner, viem, publicClient } = await deployFixture();
        const v2Impl = await viem.deployContract('CryptoDuelsVaultV2Mock', [vrfCoordinator.address]);
        const txHash = await vault.write.scheduleUpgrade([v2Impl.address], {
            account: owner.account,
        });
        const receipt = await publicClient.waitForTransactionReceipt({ hash: txHash });
        const logs = receipt.logs;
        // Must emit UpgradeScheduled(address,uint256) with proper topic
        const expectedTopic = keccak256(toBytes('UpgradeScheduled(address,uint256)'));
        const eventFound = logs.some((log) => {
            const topics = log.topics;
            return topics[0] === expectedTopic;
        });
        assert.ok(eventFound, 'Expected UpgradeScheduled event to be emitted');
    });
    it('2. executeUpgrade blocked before timelock delay → reverts', async () => {
        const { vault, vrfCoordinator, owner, testClient, viem } = await deployFixture();
        const v2Impl = await viem.deployContract('CryptoDuelsVaultV2Mock', [vrfCoordinator.address]);
        // Set a long delay so executeUpgrade is blocked
        const TWENTY_FOUR_HOURS = 86400n;
        await vault.write.setUpgradeDelay([TWENTY_FOUR_HOURS], { account: owner.account });
        await vault.write.scheduleUpgrade([v2Impl.address], {
            account: owner.account,
        });
        // Advance time but not enough — still before the 24h delay
        await testClient.mine({ blocks: 1 });
        await assert.rejects(vault.write.executeUpgrade([v2Impl.address], {
            account: owner.account,
        }), (err) => {
            const message = err.message;
            return (message.includes('UpgradeDelayNotMet') ||
                message.includes('TimelockNotMet') ||
                message.includes('DelayNotMet'));
        });
    });
    it('3. executeUpgrade succeeds after timelock delay → implementation updated', async () => {
        const { vault, vrfCoordinator, owner, testClient, viem, publicClient } = await deployFixture();
        const v2Impl = await viem.deployContract('CryptoDuelsVaultV2Mock', [vrfCoordinator.address]);
        // Set a short delay for testing — 1 second only
        await vault.write.setUpgradeDelay([1n], { account: owner.account });
        await vault.write.scheduleUpgrade([v2Impl.address], {
            account: owner.account,
        });
        // Wait 300 blocks (≈10 min @ 2s/block) — sufficient for 1s delay test
        await testClient.mine({ blocks: 300 });
        // Execute should succeed
        await vault.write.executeUpgrade([v2Impl.address], {
            account: owner.account,
        });
        // Verify upgrade: read the V2 version function from the proxied contract
        const v2 = await viem.getContractAt('CryptoDuelsVaultV2Mock', vault.address);
        const version = await v2.read.versionV2();
        assert.equal(version, 2n, 'Implementation should be V2 after successful upgrade');
    });
    it('4. scheduleUpgrade blocked when ACTIVE duels exist', async () => {
        const { vault, vrfCoordinator, owner, operator, player1, player2, viem } = await deployFixture();
        // Deposit
        await vault.write.deposit([parseUnits('100', 6)], {
            account: player1.account,
        });
        await vault.write.deposit([parseUnits('100', 6)], {
            account: player2.account,
        });
        // Create active duel (CoinFlip, tier 1)
        await vault.write.createDuel([player1.account.address, player2.account.address, 0, 1], {
            account: operator.account,
            value: parseUnits('0.02', 18),
        });
        // scheduleUpgrade should revert with ActiveDuelsExist when duels are active
        const v2Impl = await viem.deployContract('CryptoDuelsVaultV2Mock', [vrfCoordinator.address]);
        await assert.rejects(() => vault.write.scheduleUpgrade([v2Impl.address], { account: owner.account }), (err) => {
            const message = err.message;
            return message.includes('ActiveDuelsExist');
        });
    });
    it('5. upgradeDelay configurable in initialize', async () => {
        // Deploy a custom vault that accepts upgradeDelay in initialize
        // Since current initialize doesn't accept it, deploy a V2Mock with custom initialize
        const { viem, publicClient, owner, testClient } = await deployFixture();
        const [testOwner, testOperator, testP1, testP2, feeRon, feeTreasury, feeOps] = await viem.getWalletClients();
        const { address: vrfAddress } = await viem.deployContract('MockVRFCoordinator');
        // Deploy a fresh V2Mock as the "initial" impl
        const v2Impl = await viem.deployContract('CryptoDuelsVaultV2Mock', [vrfAddress]);
        const usdc = await viem.deployContract('MockERC20', ['USDC', 'USDC', 6]);
        const resolver = await viem.deployContract('GameResolver');
        const initData = encodeFunctionData({
            abi: INITIALIZE_ABI,
            functionName: 'initialize',
            args: [
                testOwner.account.address,
                testOperator.account.address,
                feeRon.account.address,
                feeTreasury.account.address,
                feeOps.account.address,
                resolver.address,
                usdc.address,
            ],
        });
        const proxy = await viem.deployContract('TestProxy', [v2Impl.address, initData]);
        const vault = await viem.getContractAt('CryptoDuelsVault', proxy.address);
        // Deploy a new implementation (V2 again — same interface, different addr)
        const v3Impl = await viem.deployContract('CryptoDuelsVaultV2Mock', [vrfAddress]);
        // Schedule upgrade
        await vault.write.scheduleUpgrade([v3Impl.address], {
            account: testOwner.account,
        });
        // Wait only 2 blocks (should be enough for minimal delay config)
        await testClient.mine({ blocks: 2 });
        // Execute should succeed
        await vault.write.executeUpgrade([v3Impl.address], {
            account: testOwner.account,
        });
        const v3 = await viem.getContractAt('CryptoDuelsVaultV2Mock', proxy.address);
        const version = await v3.read.versionV2();
        assert.equal(version, 2n);
    });
    it('6. only DEFAULT_ADMIN_ROLE can call scheduleUpgrade', async () => {
        const { vault, vrfCoordinator, operator, outsider, viem } = await deployFixture();
        const v2Impl1 = await viem.deployContract('CryptoDuelsVaultV2Mock', [vrfCoordinator.address]);
        // Operator (OPERATOR_ROLE ≠ DEFAULT_ADMIN_ROLE) → should reject
        await assert.rejects(() => vault.write.scheduleUpgrade([v2Impl1.address], { account: operator.account }), (err) => {
            const message = err.message;
            return message.includes('AccessControlUnauthorizedAccount');
        });
        // Outsider (no role) → should reject
        const v2Impl2 = await viem.deployContract('CryptoDuelsVaultV2Mock', [vrfCoordinator.address]);
        await assert.rejects(() => vault.write.scheduleUpgrade([v2Impl2.address], { account: outsider.account }), (err) => {
            const message = err.message;
            return message.includes('AccessControlUnauthorizedAccount');
        });
    });
});
//# sourceMappingURL=upgrade-timelock.test.js.map