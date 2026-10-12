/**
 * Post-upgrade init script for CryptoDuelsVault V9 (ADR-0021).
 *
 * Purpose: call `reinitializeV9()` on the existing proxy after upgrading the
 * implementation to V9 bytecode. Seeds `duelExpirationBlocks = 7200`
 * (~4h @ 2s blocks) on legacy proxies whose initializer version stopped
 * before 7 (the V7/V8 upgrade series consumed those versions, so
 * `reinitializer(7)`/`(8)` would revert with InvalidVersion — version 9 is
 * the first free slot).
 *
 * Safety model: while `duelExpirationBlocks` is 0, `expireDuel` reverts
 * `DuelExpirationNotSeeded` (expiration disabled) — a failed or skipped init
 * can never enable instant expiry. The admin can also tune the value later
 * via `setDuelExpirationBlocks` (floor 900 blocks, ceiling 30 days).
 *
 * Idempotency: `reinitializer(9)` reverts with InvalidVersion if already run
 * (version >= 9), making this script naturally one-shot per proxy.
 *
 * Precondition: the proxy implementation must already be V9 bytecode (run
 * 005_upgrade_vault_v9.ts first — this script reads `duelExpirationBlocks`
 * through the proxy and fails if the selector does not exist yet).
 *
 * Usage:
 *   pnpm rocketh-deploy -e saigon --tags V9Init
 *   pnpm rocketh-deploy -e ronin  --tags V9Init
 */
import { createPublicClient, custom, getAddress } from 'viem';
import { hardhat } from 'viem/chains';
import { artifacts, deployScript } from '../rocketh/deploy.js';
import { assertDeployableEnvironment } from '../rocketh/deploy-guard.js';
import { deployLog } from '../rocketh/deploy-log.js';

/** Default expiration window seeded by reinitializeV9 (mirrors the contract constant). */
const DEFAULT_EXPIRATION_BLOCKS = 7200n;

export default deployScript(
  async ({ execute, get, namedAccounts, network }) => {
    assertDeployableEnvironment({ network });

    const { deployer } = namedAccounts;

    // ── Preflight: existing proxy + V9 implementation already live ─────
    let vault: { address: `0x${string}` };
    try {
      vault = get('CryptoDuelsVault');
    } catch {
      throw new Error(
        'No existing CryptoDuelsVault deployment record for this network. ' +
          'Run 002_deploy_vault.ts and 005_upgrade_vault_v9.ts first.',
      );
    }

    const publicClient = createPublicClient({
      chain: hardhat,
      transport: custom(network.provider),
    });
    const vaultAddress = getAddress(vault.address);

    // Reading duelExpirationBlocks through the proxy only succeeds when the
    // V9 implementation is live. A revert here means 005 did not run.
    const current = (await publicClient.readContract({
      address: vaultAddress,
      abi: artifacts.CryptoDuelsVault.abi,
      functionName: 'duelExpirationBlocks',
      args: [],
    })) as bigint;

    deployLog('V9 pre-init state', {
      proxy: vaultAddress,
      duelExpirationBlocks: current.toString(),
      note:
        current === 0n
          ? 'not seeded — reinitializeV9 will set 7200'
          : 'already non-zero — reinitializeV9 will advance the version but keep the value',
    });

    // ── reinitializeV9 (admin-only, one-shot) ──────────────────────────
    await execute(
      { address: vaultAddress, abi: artifacts.CryptoDuelsVault.abi },
      {
        account: deployer,
        functionName: 'reinitializeV9',
        args: [],
      },
    );

    // ── Post: verify the seeded value ─────────────────────────────────
    const seeded = (await publicClient.readContract({
      address: vaultAddress,
      abi: artifacts.CryptoDuelsVault.abi,
      functionName: 'duelExpirationBlocks',
      args: [],
    })) as bigint;

    if (seeded !== DEFAULT_EXPIRATION_BLOCKS && current !== seeded) {
      throw new Error(
        `Unexpected duelExpirationBlocks after init: ${seeded.toString()} ` +
          `(expected ${DEFAULT_EXPIRATION_BLOCKS.toString()} or the pre-existing value).`,
      );
    }

    deployLog('reinitializeV9 complete', {
      proxy: vaultAddress,
      duelExpirationBlocks: seeded.toString(),
      note: 'expiration enabled; admin can tune via setDuelExpirationBlocks (0 = disabled)',
    });
  },
  { tags: ['V9Init'], dependencies: ['CryptoDuelsVault'] },
);
