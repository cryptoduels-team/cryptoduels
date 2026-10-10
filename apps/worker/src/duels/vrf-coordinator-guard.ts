import { type PublicClient, parseAbi } from 'viem';
import { logger } from '../logger.js';

/** ABI fragment for the vault's coordinator getter (from vendor/VRFConsumer.sol). */
const VRF_COORDINATOR_ABI = parseAbi(['function vrfCoordinator() view returns (address)']);

export interface VrfCoordinatorGuardDeps {
  publicClient: Pick<PublicClient, 'readContract'>;
  vaultAddress: `0x${string}`;
  /** Unset on mainnet (official Ronin VRF) — the guard only runs in testnet QA mode. */
  testnetVrfAddress?: `0x${string}`;
}

/**
 * Fail-fast guard: the worker's fulfill-target coordinator MUST be the same
 * coordinator the vault requests randomness from. A mismatch is silent at
 * request time and surfaces only as every instant duel hanging until the
 * reaper refunds it (live Saigon incident 2026-10-10: the vault's immutable
 * coordinator was `0x9Ed1…` while the QA coordinator holding the pending
 * requests was `0xa3d4…` — every fulfillPending reverted `CallbackFailed`).
 */
export async function verifyVrfCoordinatorAlignment(deps: VrfCoordinatorGuardDeps): Promise<void> {
  if (!deps.testnetVrfAddress) return;

  const onChain = await deps.publicClient.readContract({
    address: deps.vaultAddress,
    abi: VRF_COORDINATOR_ABI,
    functionName: 'vrfCoordinator',
  });

  if (onChain.toLowerCase() !== deps.testnetVrfAddress.toLowerCase()) {
    logger.error('vrf:coordinator_mismatch', {
      action: 'vrf_coordinator_guard',
      vaultCoordinator: onChain,
      workerCoordinator: deps.testnetVrfAddress,
      vaultAddress: deps.vaultAddress,
    });
    throw new Error(
      `VRF coordinator mismatch: vault resolves via ${onChain} but worker fulfills ${deps.testnetVrfAddress}`,
    );
  }

  logger.info('vrf:coordinator_aligned', {
    action: 'vrf_coordinator_guard',
    coordinator: onChain,
  });
}
