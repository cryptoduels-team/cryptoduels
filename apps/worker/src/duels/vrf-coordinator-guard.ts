import { type PublicClient, parseAbi } from 'viem';
import { logger } from '../logger.js';

/** ABI fragment for the vault's coordinator getter (from vendor/VRFConsumer.sol). */
const VRF_COORDINATOR_ABI = parseAbi(['function vrfCoordinator() view returns (address)']);

export interface VrfCoordinatorGuardDeps {
  publicClient: Pick<PublicClient, 'readContract'>;
  vaultAddress: `0x${string}`;
  /** Unset/empty on mainnet (official Ronin VRF) — the guard only runs in testnet QA mode. */
  testnetVrfAddress?: `0x${string}` | '';
}

export interface VrfAlignmentWatchDeps extends VrfCoordinatorGuardDeps {
  /** Re-check cadence. Default 60s — upgrades are manual, drift is rare. */
  intervalMs?: number;
  /** Called on EVERY detected mismatch tick (operator pauses signing upstream). */
  onDrift?: (onChainCoordinator: string) => void;
}

/** Fail-fast signal: the fulfill-target coordinator differs from the vault's. */
export class VrfCoordinatorMismatchError extends Error {
  constructor(
    readonly onChainCoordinator: string,
    readonly configuredCoordinator: string,
  ) {
    super(
      `VRF coordinator mismatch: vault resolves via ${onChainCoordinator} but worker fulfills ${configuredCoordinator}`,
    );
    this.name = 'VrfCoordinatorMismatchError';
  }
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
  if (!deps.testnetVrfAddress) {
    logger.info('vrf:coordinator_guard_skipped', {
      action: 'vrf_coordinator_guard',
      reason: 'testnetVrfAddress not configured (mainnet / official VRF) — guard not applicable',
    });
    return;
  }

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
    throw new VrfCoordinatorMismatchError(onChain, deps.testnetVrfAddress);
  }

  logger.info('vrf:coordinator_aligned', {
    action: 'vrf_coordinator_guard',
    coordinator: onChain,
  });
}

/**
 * Initial alignment check plus periodic re-check (hot drift detection). The
 * vault's coordinator is immutable per implementation but UUPS upgrades swap
 * implementations — without the watch, a cutover would hang every instant duel
 * silently until the next worker restart (finding R3-guard-boot-only).
 *
 * @returns Stop function (idempotent, safe on mainnet where nothing is started).
 */
export async function verifyAndWatchVrfCoordinatorAlignment(
  deps: VrfAlignmentWatchDeps,
): Promise<() => void> {
  // Initial check: fail-fast (throws) — bootstrap exits on mismatch.
  await verifyVrfCoordinatorAlignment(deps);

  // Mainnet / official VRF: nothing to watch.
  if (!deps.testnetVrfAddress) return () => {};

  const intervalMs = deps.intervalMs ?? 60_000;
  const timer = setInterval(() => {
    void verifyVrfCoordinatorAlignment(deps).catch((err: unknown) => {
      if (err instanceof VrfCoordinatorMismatchError) {
        // Persistent visibility: every tick re-logs and re-notifies until fixed.
        deps.onDrift?.(err.onChainCoordinator);
      } else {
        // RPC blips must not pause the operator — next tick retries.
        logger.error('vrf:alignment_watch_rpc_failed', {
          action: 'vrf_coordinator_guard',
          error: err instanceof Error ? err.message : String(err),
        });
      }
    });
  }, intervalMs);

  return () => clearInterval(timer);
}
