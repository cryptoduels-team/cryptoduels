/**
 * Vault timeout alignment — reaperEmergencyTimeoutBlocks (worker config)
 * must match emergencyTimeoutBlocks (on-chain storage).
 *
 * DELIBERATE DESIGN DECISION — drift does NOT throw or pause the worker:
 *   A mismatch only delays the last-resort refund for skill duels. It cannot
 *   strand funds (expireDuel is permissionless) and cannot lose money. Trading
 *   a degraded-but-working worker for a down worker is the wrong trade. The
 *   mismatch is logged at ERROR on every tick so it stays visible until fixed.
 *
 * Reads duelExpirationBlocks as well (for audit completeness) — drift in that
 * field has no worker-side impact (the reaper reads it at runtime).
 */

import type { PublicClient } from 'viem';
import { logger } from '../logger.js';
import { vaultAbi } from '../operator/abi.js';

// ── Dependencies ──────────────────────────────────────────────────────

export interface VaultTimeoutAlignmentDeps {
  publicClient: Pick<PublicClient, 'readContract'>;
  vaultAddress: `0x${string}`;
  operatorAddress: string;
  expectedEmergencyTimeoutBlocks: number;
  /** Called on every drift tick. Guarded: a throwing callback must never
   *  become an unhandled rejection — the watch swallows and re-logs. */
  onDrift?: (details: {
    expected: number;
    onChain: bigint;
    duelExpirationBlocks: bigint;
    vaultAddress: string;
    operator: string;
  }) => void;
}

export interface VaultTimeoutWatchDeps extends VaultTimeoutAlignmentDeps {
  /** Re-check cadence. Default 60s — admin config is infrequent. */
  intervalMs?: number;
}

// ── Alignment check ───────────────────────────────────────────────────

/**
 * Read on-chain timeout values and compare against the worker's expected
 * emergency timeout. Logs at ERROR on drift; warns on read failure.
 * Never throws — a transient RPC failure must not block boot.
 */
export async function verifyVaultTimeoutAlignment(deps: VaultTimeoutAlignmentDeps): Promise<void> {
  let onChainTimeout: bigint;
  let onChainExpiration: bigint;

  try {
    const results = await deps.publicClient.readContract({
      address: deps.vaultAddress,
      abi: vaultAbi,
      functionName: 'emergencyTimeoutBlocks',
    });
    onChainTimeout = results as bigint;

    const expResult = await deps.publicClient.readContract({
      address: deps.vaultAddress,
      abi: vaultAbi,
      functionName: 'duelExpirationBlocks',
    });
    onChainExpiration = expResult as bigint;
  } catch (err) {
    logger.warn('vault:timeout_alignment_read_failed', {
      error: err instanceof Error ? err.message : String(err),
      action: 'vault_timeout_alignment',
    });
    return;
  }

  if (Number(onChainTimeout) !== deps.expectedEmergencyTimeoutBlocks) {
    logger.error('vault:timeout_alignment_drift', {
      expected: deps.expectedEmergencyTimeoutBlocks,
      onChain: onChainTimeout.toString(),
      duelExpirationBlocks: onChainExpiration.toString(),
      vaultAddress: deps.vaultAddress,
      operator: deps.operatorAddress,
      action: 'vault_timeout_alignment',
    });

    try {
      deps.onDrift?.({
        expected: deps.expectedEmergencyTimeoutBlocks,
        onChain: onChainTimeout,
        duelExpirationBlocks: onChainExpiration,
        vaultAddress: deps.vaultAddress,
        operator: deps.operatorAddress,
      });
    } catch (driftErr) {
      logger.error('vault:timeout_alignment_drift_callback_failed', {
        error: driftErr instanceof Error ? driftErr.message : String(driftErr),
        action: 'vault_timeout_alignment',
      });
    }

    return;
  }

  logger.debug('vault:timeout_aligned', {
    expected: deps.expectedEmergencyTimeoutBlocks,
    onChain: onChainTimeout.toString(),
    action: 'vault_timeout_alignment',
  });
}

/**
 * Initial check plus periodic re-check. Returns an idempotent stop function.
 *
 * @returns Stop function (safe to call multiple times).
 */ export async function verifyAndWatchVaultTimeoutAlignment(
  deps: VaultTimeoutWatchDeps,
): Promise<() => void> {
  // Initial check at boot (non-fatal — does not throw).
  await verifyVaultTimeoutAlignment(deps);

  const intervalMs = deps.intervalMs ?? 60_000;
  const timer = setInterval(() => {
    void verifyVaultTimeoutAlignment(deps).catch((err: unknown) => {
      logger.error('vault:timeout_watch_check_failed', {
        error: err instanceof Error ? err.message : String(err),
        action: 'vault_timeout_alignment',
      });
    });
  }, intervalMs);

  return () => clearInterval(timer);
}

// ── Settle ladder reachability (ADR-0033) ─────────────────────────────

export interface SettleLadderDeps {
  publicClient: Pick<PublicClient, 'readContract'>;
  vaultAddress: `0x${string}`;
}

/**
 * The three values that decide whether the ladder can finish in time.
 *
 * Declared here rather than added to the shared `vaultAbi`, which is at its size
 * budget: these two constants are public on the vault and read by this module only.
 */
const SETTLE_LADDER_ABI = [
  {
    inputs: [],
    name: 'FALLBACK_MIN_AGE',
    outputs: [{ name: '', type: 'uint256' }],
    stateMutability: 'view',
    type: 'function',
  },
  {
    inputs: [],
    name: 'FALLBACK_REVEAL_DISTANCE',
    outputs: [{ name: '', type: 'uint256' }],
    stateMutability: 'view',
    type: 'function',
  },
] as const;

/**
 * Refuse to boot when the permissionless fallback cannot settle a chance duel
 * before expiration opens (ADR-0033 S2).
 *
 * Unlike the drift watch above, this one THROWS. A drift in
 * `emergencyTimeoutBlocks` only delays a last-resort refund; an inverted ladder
 * silently converts every instant game into a refund while the worker looks
 * healthy — the failure mode of the Saigon incident on 2026-11-12. The one thing
 * that must not happen is booting into it.
 *
 * Read failures are not inverted ladders: a transient RPC error logs a warning and
 * lets the worker boot, which is what the rest of this module already promises.
 */
export async function assertSettleLadderReachable(deps: SettleLadderDeps): Promise<void> {
  let minAge: bigint;
  let revealDistance: bigint;
  let expiration: bigint;

  try {
    minAge = (await deps.publicClient.readContract({
      address: deps.vaultAddress,
      abi: SETTLE_LADDER_ABI,
      functionName: 'FALLBACK_MIN_AGE',
    })) as bigint;
    revealDistance = (await deps.publicClient.readContract({
      address: deps.vaultAddress,
      abi: SETTLE_LADDER_ABI,
      functionName: 'FALLBACK_REVEAL_DISTANCE',
    })) as bigint;
    expiration = (await deps.publicClient.readContract({
      address: deps.vaultAddress,
      abi: vaultAbi,
      functionName: 'duelExpirationBlocks',
    })) as bigint;
  } catch (err) {
    logger.warn('vault:settle_ladder_read_failed', {
      error: err instanceof Error ? err.message : String(err),
      action: 'vault_settle_ladder',
    });
    return;
  }

  // 0 = expiration disabled: there is no refund race to lose.
  if (expiration === 0n) {
    logger.info('vault:settle_ladder_expiration_disabled', {
      action: 'vault_settle_ladder',
      vaultAddress: deps.vaultAddress,
    });
    return;
  }

  const earliestSettleBlock = minAge + revealDistance;
  if (earliestSettleBlock >= expiration) {
    throw new Error(
      `settle ladder unreachable: FALLBACK_MIN_AGE (${minAge}) + FALLBACK_REVEAL_DISTANCE ` +
        `(${revealDistance}) = ${earliestSettleBlock} blocks, but duelExpirationBlocks is ` +
        `${expiration}. The permissionless fallback can never settle a chance duel before ` +
        `the refund opens, so every instant game would silently refund (ADR-0033).`,
    );
  }

  logger.info('vault:settle_ladder_reachable', {
    action: 'vault_settle_ladder',
    earliestSettleBlock: earliestSettleBlock.toString(),
    expiration: expiration.toString(),
    marginBlocks: (expiration - earliestSettleBlock).toString(),
  });
}
