/**
 * Post-upgrade init script for CryptoDuelsVault V5.
 *
 * Purpose: Call `reinitializeV5(initialFallback)` on the existing proxy after upgrading
 * the implementation to V5 bytecode. Seeds `vrfFeeFallback` on legacy proxies where
 * `initialize()` ran before slot 17 was added (vrfFeeFallback would be 0).
 *
 * On fresh deployments (002 runs first), `initialize()` already sets `vrfFeeFallback = 0.05 RON`,
 * so `reinitializeV5` silently advances the initializer counter without emitting an event.
 *
 * Precondition: proxy implementation must already be upgraded to V5 bytecode via
 * `upgradeToAndCall` before running this script (implementation must expose `reinitializeV5`).
 *
 * Usage:
 *   pnpm rocketh-deploy -e saigon --tags V5Init
 *   pnpm rocketh-deploy -e ronin  --tags V5Init
 *
 * The `VRF_FEE_FALLBACK_RON` env var overrides the default (0.05 RON = 5e16 wei).
 * Example: VRF_FEE_FALLBACK_RON=0.075 pnpm rocketh-deploy -e saigon --tags V5Init
 */
import { parseEther } from 'viem';
import { artifacts, deployScript } from '../rocketh/deploy.js';
import { assertDeployableEnvironment } from '../rocketh/deploy-guard.js';
import { deployLog } from '../rocketh/deploy-log.js';

/** Default VRF fee fallback: 0.05 RON — covers Ronin Saigon real fee (~0.036 RON) + ~40% buffer. */
const DEFAULT_FALLBACK = parseEther('0.05');

/** [0.001, 1] RON — mirrors contract constants MIN_VRF_FEE_FALLBACK / MAX_VRF_FEE_FALLBACK. */
const MIN_FALLBACK_RON = 0.001;
const MAX_FALLBACK_RON = 1;

export default deployScript(
  async ({ execute, get, namedAccounts, network }) => {
    assertDeployableEnvironment({ network });

    const { deployer } = namedAccounts;

    // Read the existing vault deployment (must exist from 002_deploy_vault.ts).
    const vault = get('CryptoDuelsVault');

    // Allow operator to tune the initial fallback via env var without editing this script.
    let initialFallback = DEFAULT_FALLBACK;
    const envFallback = process.env.VRF_FEE_FALLBACK_RON;
    if (envFallback) {
      const parsed = parseFloat(envFallback);
      if (Number.isNaN(parsed) || parsed < MIN_FALLBACK_RON || parsed > MAX_FALLBACK_RON) {
        throw new Error(
          `Invalid VRF_FEE_FALLBACK_RON="${envFallback}". Must be a number in [${MIN_FALLBACK_RON}, ${MAX_FALLBACK_RON}] RON.`,
        );
      }
      initialFallback = parseEther(parsed.toString());
    }

    deployLog('V5 post-upgrade init', {
      proxy: vault.address,
      initialFallbackWei: initialFallback.toString(),
      initialFallbackRon: Number(initialFallback) / 1e18,
      deployer,
    });

    // Call reinitializeV5 on the proxy. The rocketh execute helper resolves the
    // account from namedAccounts[deployer] and wraps in EIP-1559 tx.
    // @ts-expect-error TS2589 — rocketh infers `execute` generics from the full vault ABI
    // and the compiler gives up on the depth. Same call site rocketh documents.
    await execute(
      { address: vault.address, abi: artifacts.CryptoDuelsVault.abi },
      {
        account: deployer,
        functionName: 'reinitializeV5',
        args: [initialFallback],
      },
    );

    deployLog('reinitializeV5 complete', {
      vrfFeeFallbackRon: Number(initialFallback) / 1e18,
      note: 'a non-zero pre-existing vrfFeeFallback makes reinitializeV5 a no-op on value',
    });
  },
  { tags: ['V5Init'], dependencies: ['CryptoDuelsVault'] },
);
