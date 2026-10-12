/**
 * UUPS implementation upgrade for CryptoDuelsVault → V9 (ADR-0021).
 *
 * Deploys the new CryptoDuelsVault implementation and upgrades the existing
 * Saigon proxy via `upgradeToAndCall` with EMPTY call data. Post-upgrade
 * initialization (`reinitializeV9`, seeding `duelExpirationBlocks = 7200`)
 * is a separate deploy script (006_vault_v9_init.ts) so the implementation
 * change can be verified on-chain before any state-mutating init runs.
 *
 * Storage layout (verified slot-compatible with deployed proxies):
 *   - `duelExpirationBlocks` appended AFTER `fallbackRevealAt` and BEFORE
 *     `__gap`, with `__gap` shrunk 29 → 28 — the same pattern the V8 upgrade
 *     used for `fallbackRevealAt`. The inserted slot was a never-written gap
 *     entry (always zero) on deployed proxies, so no migration is needed.
 *
 * Preflight (fail-fast, before any transaction):
 *   1. Existing proxy deployment record must be present (from 002_deploy_vault.ts).
 *   2. The deployer MUST hold DEFAULT_ADMIN_ROLE on the proxy — `_authorizeUpgrade`
 *      reverts otherwise. If ownership was transferred to the timelock/multisig,
 *      execute this upgrade through that path instead (docs/product/SAFE-RUNBOOK.md).
 *   3. Deployer must hold testnet RON for gas.
 *
 * Usage:
 *   pnpm rocketh-deploy -e saigon --tags CryptoDuelsVaultV9
 *
 * After this script: run 006_vault_v9_init.ts, then Sourcify verification
 * (pnpm rocketh-verify -e saigon sourcify --endpoint https://sourcify.roninchain.com/server).
 */
import { createPublicClient, custom, formatEther, getAddress, zeroHash } from 'viem';
import { hardhat } from 'viem/chains';
import { artifacts, deployScript } from '../rocketh/deploy.js';
import { assertDeployableEnvironment } from '../rocketh/deploy-guard.js';
import { deployLog } from '../rocketh/deploy-log.js';

/** Minimum deployer balance to attempt the upgrade (impl deploy ≈ 1.5M gas + upgrade ≈ 60k gas). */
const MIN_DEPLOYER_BALANCE_WEI = 10n ** 16n; // 0.01 RON

/** Known Ronin VRF coordinator per chain (mirrors 002_deploy_vault.ts — implementation constructor arg). */
const VRF_COORDINATOR: Record<number, string> = {
  2020: '0x16a62a921e7fec5bf867ff5c805b662db757b778',
  202601: '0xa60c1e07fa030e4b49eb54950adb298ab94dd312',
};

export default deployScript(
  async ({ deployViaProxy, get, namedAccounts, network }) => {
    assertDeployableEnvironment({ network });

    const { deployer } = namedAccounts;
    const chainId = network.chain.id;
    const vrfAddress = VRF_COORDINATOR[chainId];
    if (!vrfAddress) throw new Error(`No VRF coordinator configured for chainId ${chainId}`);

    // ── Preflight 1: existing proxy deployment record ──────────────────
    let vault: { address: `0x${string}` };
    try {
      vault = get('CryptoDuelsVault');
    } catch {
      throw new Error(
        'No existing CryptoDuelsVault deployment record for this network. ' +
          'This script UPGRADES the existing proxy — run 002_deploy_vault.ts first for a fresh deploy.',
      );
    }

    const publicClient = createPublicClient({
      chain: hardhat,
      transport: custom(network.provider),
    });

    // ── Preflight 2: deployer holds DEFAULT_ADMIN_ROLE ─────────────────
    const isAdmin = (await publicClient.readContract({
      address: getAddress(vault.address),
      abi: artifacts.CryptoDuelsVault.abi,
      functionName: 'hasRole',
      args: [zeroHash, getAddress(deployer)], // DEFAULT_ADMIN_ROLE = bytes32(0)
    })) as boolean;

    if (!isAdmin) {
      throw new Error(
        `Deployer ${deployer} does NOT hold DEFAULT_ADMIN_ROLE on the vault proxy. ` +
          'The upgrade will revert in _authorizeUpgrade. If ownership was transferred to ' +
          'the timelock or a multisig, propose and execute this upgrade through that path ' +
          '(docs/product/SAFE-RUNBOOK.md) — do not attempt to bypass the role check.',
      );
    }

    // ── Preflight 3: gas funding ───────────────────────────────────────
    const balance = await publicClient.getBalance({ address: getAddress(deployer) });
    if (balance < MIN_DEPLOYER_BALANCE_WEI) {
      throw new Error(
        `Deployer balance ${formatEther(balance)} RON is below the safety floor ` +
          `${formatEther(MIN_DEPLOYER_BALANCE_WEI)} RON. Fund the deployer before upgrading.`,
      );
    }

    deployLog('V9 upgrade preflight OK', {
      proxy: vault.address,
      deployer,
      balanceRon: Number(formatEther(balance)),
      note: 'upgrading implementation with EMPTY call data; reinitializeV9 runs in 006_vault_v9_init.ts',
    });

    // ── Upgrade: new implementation + upgradeToAndCall('') ─────────────
    // deployViaProxy detects the existing UUPS proxy deployment and upgrades
    // it instead of redeploying. No execute → empty call data (no init).
    await deployViaProxy(
      'CryptoDuelsVault',
      {
        account: deployer,
        artifact: artifacts.CryptoDuelsVault,
        args: [getAddress(vrfAddress)],
      },
      {
        proxyContract: 'UUPS',
        owner: deployer,
        // No execute — reinitializeV9 runs as a separate verified step (006).
      },
    );

    // ── Post: verify the upgrade actually landed ───────────────────────
    // The proxy must now expose the V9 surface: duelExpirationBlocks exists
    // (reads 0 — not seeded yet) instead of reverting as an unknown selector.
    const expirationBlocks = await publicClient.readContract({
      address: getAddress(vault.address),
      abi: artifacts.CryptoDuelsVault.abi,
      functionName: 'duelExpirationBlocks',
      args: [],
    });
    deployLog('V9 implementation deployed and proxy upgraded', {
      proxy: vault.address,
      duelExpirationBlocks: (expirationBlocks as bigint).toString(),
      next: '006_vault_v9_init.ts (reinitializeV9), then Sourcify verification',
    });
  },
  { tags: ['CryptoDuelsVaultV9'], dependencies: ['CryptoDuelsVault'] },
);
