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
 */
export async function verifyAndWatchVaultTimeoutAlignment(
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
