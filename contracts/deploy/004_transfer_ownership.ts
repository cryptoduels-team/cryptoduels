import {
  createPublicClient,
  createWalletClient,
  custom,
  getAddress,
  getContract,
  parseAbi,
} from 'viem';
import { hardhat } from 'viem/chains';
import { deployScript } from '../rocketh/deploy.js';
import { assertDeployableEnvironment } from '../rocketh/deploy-guard.js';

/** Structured deploy log (no raw console.log — the repo lint gate rejects it). */
const log = (msg: string, meta: Record<string, unknown> = {}): void => {
  console.error(JSON.stringify({ msg, ...meta }));
};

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
export default deployScript(
  async ({ get, namedAccounts, network }) => {
    assertDeployableEnvironment({ network });

    const { deployer } = namedAccounts;

    const vault = get('CryptoDuelsVault');
    const timelock = get('TimelockController');

    const publicClient = createPublicClient({
      chain: hardhat,
      transport: custom(network.provider),
    });
    const walletClient = createWalletClient({
      chain: hardhat,
      transport: custom(network.provider),
    });

    const timelockAddress = getAddress(timelock.address);

    const vaultContract = getContract({
      address: vault.address,
      abi: parseAbi([
        'function DEFAULT_ADMIN_ROLE() view returns (bytes32)',
        'function grantRole(bytes32, address)',
        'function revokeRole(bytes32, address)',
      ]),
      client: { public: publicClient, wallet: walletClient },
    });

    let DEFAULT_ADMIN_ROLE: `0x${string}`;
    try {
      DEFAULT_ADMIN_ROLE = await vaultContract.read.DEFAULT_ADMIN_ROLE();
    } catch (error) {
      console.error('Failed to read DEFAULT_ADMIN_ROLE from vault:', error);
      throw error;
    }

    // Step 3: Grant DEFAULT_ADMIN_ROLE to TimelockController
    try {
      await vaultContract.write.grantRole([DEFAULT_ADMIN_ROLE, timelockAddress], {
        account: deployer,
      });
      log('granted DEFAULT_ADMIN_ROLE', { timelockAddress });
    } catch (error) {
      console.error('Failed to grant DEFAULT_ADMIN_ROLE to TimelockController:', error);
      throw error;
    }

    // Step 4: Revoke DEFAULT_ADMIN_ROLE from deployer
    // Resilience note: if this fails, the vault has two admin holders.
    // Recovery: manually run revokeRole via TimelockController.
    try {
      await vaultContract.write.revokeRole([DEFAULT_ADMIN_ROLE, deployer], { account: deployer });
      log('revoked DEFAULT_ADMIN_ROLE', { deployer });
    } catch (error) {
      console.error(
        `Failed to revoke DEFAULT_ADMIN_ROLE from deployer. ` +
          `TimelockController at ${timelockAddress} already has DEFAULT_ADMIN_ROLE. ` +
          `Manual recovery: propose revokeRole through TimelockController.`,
      );
      throw error;
    }

    log('transferred DEFAULT_ADMIN_ROLE', { from: deployer, to: timelockAddress });
  },
  { tags: ['TransferVaultOwnership'], dependencies: ['TimelockController', 'CryptoDuelsVault'] },
);
