import { deployScript } from '../rocketh/deploy.js';
import { getAddress, parseAbi } from 'viem';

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
 */
export default deployScript(
  async ({ deployViaProxy, get, network, namedAccounts }) => {
    const { deployer } = namedAccounts;

    const vault = get('CryptoDuelsVault');
    const timelock = get('TimelockController');

    const { viem } = await network.connect();

    const timelockAddress = getAddress(timelock.address);

    const vaultContract = viem.getContractAt(
      parseAbi([
        'function DEFAULT_ADMIN_ROLE() view returns (bytes32)',
        'function grantRole(bytes32, address)',
        'function revokeRole(bytes32, address)',
      ]),
      vault.address,
    );

    const DEFAULT_ADMIN_ROLE = await vaultContract.read.DEFAULT_ADMIN_ROLE();

    // Grant DEFAULT_ADMIN_ROLE to TimelockController
    await vaultContract.write.grantRole([DEFAULT_ADMIN_ROLE, timelockAddress]);

    // Revoke DEFAULT_ADMIN_ROLE from deployer
    await vaultContract.write.revokeRole([DEFAULT_ADMIN_ROLE, deployer]);

    console.log(
      `Transferred DEFAULT_ADMIN_ROLE from ${deployer} to ${timelockAddress}`,
    );
  },
  { tags: ['TransferVaultOwnership'], dependencies: ['TimelockController', 'CryptoDuelsVault'] },
);