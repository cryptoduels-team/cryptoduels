/**
 * Ownership transfer test — verifies the vault admin role grant/revoke flow
 * that the Gnosis Safe ownership transfer script will execute.
 *
 * These tests run against the Hardhat network (local fork) and use the same
 * deploy fixture as the rest of the test suite.
 *
 * RED phase: these tests describe the DESIRED behavior of the ownership
 * transfer flow. They should PASS after the transfer script is implemented.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { network } from 'hardhat';
import { pad, parseUnits, zeroAddress } from 'viem';
import { deployFixture } from './helpers/fixtures.js';
// AccessControl DEFAULT_ADMIN_ROLE is bytes32(0)
const DEFAULT_ADMIN_ROLE = pad(zeroAddress);
describe('Ownership transfer to multisig', () => {
    it('deployer holds DEFAULT_ADMIN_ROLE after deploy', async () => {
        await network.create();
        const { vault, owner } = await deployFixture();
        const isAdmin = await vault.read.hasRole([DEFAULT_ADMIN_ROLE, owner.account.address]);
        assert.equal(isAdmin, true, 'deployer should hold DEFAULT_ADMIN_ROLE');
    });
    it('grantRole to Safe address succeeds when called by admin', async () => {
        await network.create();
        const { vault, owner, outsider } = await deployFixture();
        // outsider.address simulates a Safe address (deterministic in test)
        const safeAddress = outsider.account.address;
        // Grant DEFAULT_ADMIN_ROLE to the "Safe"
        await vault.write.grantRole([DEFAULT_ADMIN_ROLE, safeAddress], {
            account: owner.account,
        });
        const safeIsAdmin = await vault.read.hasRole([DEFAULT_ADMIN_ROLE, safeAddress]);
        assert.equal(safeIsAdmin, true, 'Safe address should have DEFAULT_ADMIN_ROLE after grant');
    });
    it('revokeRole from deployer succeeds, deployer loses admin', async () => {
        await network.create();
        const { vault, owner, outsider } = await deployFixture();
        const safeAddress = outsider.account.address;
        // Step 1: Grant to Safe
        await vault.write.grantRole([DEFAULT_ADMIN_ROLE, safeAddress], {
            account: owner.account,
        });
        // Step 2: Revoke from deployer
        await vault.write.revokeRole([DEFAULT_ADMIN_ROLE, owner.account.address], {
            account: owner.account,
        });
        // Verify: deployer no longer has admin
        const deployerStillAdmin = await vault.read.hasRole([
            DEFAULT_ADMIN_ROLE,
            owner.account.address,
        ]);
        assert.equal(deployerStillAdmin, false, 'deployer should NOT have DEFAULT_ADMIN_ROLE after revoke');
        // Verify: Safe still has admin
        const safeStillAdmin = await vault.read.hasRole([DEFAULT_ADMIN_ROLE, safeAddress]);
        assert.equal(safeStillAdmin, true, 'Safe should still have DEFAULT_ADMIN_ROLE');
    });
    it('deployer cannot call admin functions after revokeRole', async () => {
        await network.create();
        const { vault, owner, outsider } = await deployFixture();
        const safeAddress = outsider.account.address;
        // Grant to Safe, revoke from deployer
        await vault.write.grantRole([DEFAULT_ADMIN_ROLE, safeAddress], {
            account: owner.account,
        });
        await vault.write.revokeRole([DEFAULT_ADMIN_ROLE, owner.account.address], {
            account: owner.account,
        });
        // Attempt setTier (admin-only) from deployer — should revert
        await assert.rejects(() => vault.write.setTier([1, parseUnits('5', 6), 400, true], {
            account: owner.account,
        }), /revert/i, 'deployer should NOT be able to call setTier after losing admin role');
    });
    it('new admin (Safe) can call admin functions after transfer', async () => {
        await network.create();
        const { vault, owner, outsider } = await deployFixture();
        const safeAddress = outsider.account.address;
        // Grant to Safe, revoke from deployer
        await vault.write.grantRole([DEFAULT_ADMIN_ROLE, safeAddress], {
            account: owner.account,
        });
        await vault.write.revokeRole([DEFAULT_ADMIN_ROLE, owner.account.address], {
            account: owner.account,
        });
        // Safe (outsider) calls setTier — should succeed
        await vault.write.setTier([1, parseUnits('10', 6), 300, true], {
            account: outsider.account,
        });
        // Verify the tier was updated
        const [amount, feeBps, active] = await vault.read.tiers([1]);
        assert.equal(amount, parseUnits('10', 6), 'tier amount should be updated by new admin');
        assert.equal(feeBps, 300, 'tier feeBps should be updated by new admin');
        assert.equal(active, true, 'tier should be active');
    });
    it('hasRole returns false for zero address', async () => {
        await network.create();
        const { vault } = await deployFixture();
        const zeroAdmin = await vault.read.hasRole([DEFAULT_ADMIN_ROLE, zeroAddress]);
        assert.equal(zeroAdmin, false, 'zero address should not have any role');
    });
});
//# sourceMappingURL=ownership-transfer.test.js.map