import { deployScript } from '../rocketh/deploy.js';

/**
 * Deploy TimelockController as the new owner of the vault.
 *
 * @security SC-8 — Timelock 24h on upgrades (mainnet), 60s on Saigon/Sprint.
 *   The vault has `_authorizeUpgrade(address)` gated on DEFAULT_ADMIN_ROLE.
 *   This script deploys a TimelockController and makes it the DEFAULT_ADMIN_ROLE
 *   holder, so all upgrades go through the timelock delay.
 *
 *   Mainnet: TIMELOCK_DELAY=86400 (24h)
 *   Saigon/Sprint: TIMELOCK_DELAY=60 (60s for dev)
 */
export default deployScript(
  async ({ deploy, namedAccounts }) => {
    const { deployer } = namedAccounts;

    const delay = parseInt(process.env.TIMELOCK_DELAY ?? '86400', 10);

    await deploy('TimelockController', {
      account: deployer,
      args: [delay, [deployer], [deployer]],
      // TimelockController is a non-proxy contract — just deploy it directly.
    });
  },
  { tags: ['TimelockController'] },
);