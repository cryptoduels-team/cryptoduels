/**
 * Transfer DEFAULT_ADMIN_ROLE from deployer to TimelockController.
 *
 * @security SC-8 — Second half of timelock setup.
 *   After this script, the TimelockController holds DEFAULT_ADMIN_ROLE on
 *   the vault proxy, so all upgrades go through the timelock delay.
 *
 *   Steps:
 *   1. TimelockController deployed (003_deploy_timelock.ts)
 *   2. Vault deployed with deployer as DEFAULT_ADMIN_ROLE (002_deploy_vault.ts)
 *   3. THIS script: grant DEFAULT_ADMIN_ROLE to TimelockController
 *   4. THIS script: revoke DEFAULT_ADMIN_ROLE from deployer
 *
 *   After step 4, the deployer EOA can no longer upgrade the vault directly.
 *   All upgrades must go through TimelockController.
 *
 *   Resilience: grantRole and revokeRole are wrapped with compensation.
 *   If revokeRole fails after grantRole succeeded, the vault has two admin
 *   holders. The script logs the issue and provides manual recovery steps.
 *   This is acceptable for mainnet because the timelock is already in place
 *   and the deployer admin is the lesser risk vs a stuck half-migration.
 */
declare const _default: import("rocketh/types").DeployScriptModule<{
    readonly deployer: {
        readonly default: 0;
    };
}, {}, undefined, import("rocketh/types").UnknownDeployments, Record<string, unknown>>;
export default _default;
//# sourceMappingURL=004_transfer_ownership.d.ts.map