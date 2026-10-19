/**
 * Standalone validation and helpers for DuelReaper configuration.
 *
 * Extracted from DuelReaper to keep the class under 400 lines.
 * Pure functions — no class state dependencies.
 */

import { SKILL_GAME_TYPES } from '@cryptoduels/shared/types/duel';
import type { PublicClient } from 'viem';
import { logger } from '../logger.js';
import { vaultAbi } from '../operator/abi.js';

/** Zeroed bytes32 value — indicates VRF was never requested. */
export const EMPTY_BYTES32 = `0x${'0'.repeat(64)}`;

/**
 * Blocks after which a chance duel with a VRF request still ACTIVE is a signal
 * that the oracle is slow or silent (100 blocks ≈ 3.3 min at 2 s/block). It sits
 * well inside the 10-minute refund SLA, so it warns before money is at stake.
 */
export const VRF_WARN_BLOCKS = 100n;

/** Width of the warning band, so one duel logs once instead of every 30 s tick. */
export const ALERT_BAND_BLOCKS = 30n;

/**
 * Read `duelExpirationBlocks` from the vault, falling back to configuration.
 *
 * WHY the fallback is logged: a silent fallback would move the refund deadline
 * without anyone noticing, so a failed read must be visible in the logs.
 */
export async function readExpirationWindow(
  publicClient: Pick<PublicClient, 'readContract'>,
  vaultAddress: `0x${string}` | undefined,
  fallbackBlocks: number | undefined,
): Promise<bigint> {
  if (!vaultAddress) return 0n;
  try {
    const onChain = await publicClient.readContract({
      address: vaultAddress,
      abi: vaultAbi,
      functionName: 'duelExpirationBlocks',
      args: [],
    });
    return typeof onChain === 'bigint' ? onChain : BigInt(fallbackBlocks ?? 0);
  } catch (err) {
    logger.warn('reaper:expiration_window_read_failed', {
      action: 'duel:reaper_window_fallback',
      fallbackBlocks: String(fallbackBlocks ?? 0),
      error: err instanceof Error ? err.message : String(err),
    });
    return BigInt(fallbackBlocks ?? 0);
  }
}

/**
 * Warn once per duel when a VRF request is still unfulfilled after the warning
 * threshold — the earliest honest signal that the oracle is degraded.
 */
export function maybeLogVrfOverdue(duelId: string, blocksElapsed: bigint): void {
  if (blocksElapsed < VRF_WARN_BLOCKS || blocksElapsed >= VRF_WARN_BLOCKS + ALERT_BAND_BLOCKS)
    return;
  logger.warn('vrf:fulfillment_overdue', {
    action: 'vrf:fulfillment_overdue',
    duelId,
    blocksElapsed: blocksElapsed.toString(),
    msg: 'VRF request still unfulfilled; the 10-minute refund will fire if it never arrives',
  });
}

/**
 * The automatic refund is the product promise. When it cannot be delivered the
 * money stays locked, so this is an error (alertable), not a warning.
 */
export function maybeLogRefundOverdue(
  duelId: string,
  blocksElapsed: bigint,
  deadlineBlocks: bigint,
): void {
  if (blocksElapsed < deadlineBlocks + VRF_WARN_BLOCKS) return;
  logger.error('reaper:refund_overdue', {
    action: 'duel:refund_overdue',
    duelId,
    blocksElapsed: blocksElapsed.toString(),
    deadlineBlocks: deadlineBlocks.toString(),
    msg: 'duel is past its refund deadline and still ACTIVE: the automatic refund is failing',
  });
}

/** Set of skill game type IDs for fast lookup. */
const SKILL_TYPES_SET: ReadonlySet<number> = new Set(SKILL_GAME_TYPES);

/** @internal — skill game type check extracted from DuelReaper. */
export function isSkillGameType(gameType: number): boolean {
  return SKILL_TYPES_SET.has(gameType);
}

/**
 * Validate reaper config at startup — fail fast on bad values.
 */
export function validateReaperConfig(config: {
  reaperIntervalMs: number;
  reaperInstantTimeoutMs: number;
  reaperSkillTimeoutMs: number;
  reaperEmergencyTimeoutBlocks: number;
  fallbackResolveAfterBlocks: number;
  duelExpirationBlocks?: number;
}): void {
  const {
    reaperIntervalMs,
    reaperInstantTimeoutMs,
    reaperSkillTimeoutMs,
    reaperEmergencyTimeoutBlocks,
    fallbackResolveAfterBlocks,
    duelExpirationBlocks,
  } = config;
  if (reaperIntervalMs <= 0) throw new Error('reaperIntervalMs must be positive');
  if (reaperInstantTimeoutMs <= 0) throw new Error('reaperInstantTimeoutMs must be positive');
  if (reaperSkillTimeoutMs <= 0) throw new Error('reaperSkillTimeoutMs must be positive');
  if (reaperEmergencyTimeoutBlocks <= 0)
    throw new Error('reaperEmergencyTimeoutBlocks must be positive');
  if (fallbackResolveAfterBlocks <= 0)
    throw new Error('fallbackResolveAfterBlocks must be positive');
  if (duelExpirationBlocks !== undefined && duelExpirationBlocks < 0) {
    throw new Error('duelExpirationBlocks must be >= 0 (0 = disabled)');
  }
  // Refuse it rather than warn: an interval that outlasts the timeout it is
  // supposed to catch leaves a duel stuck for a full extra tick, every time.
  // Every other misconfiguration in this function throws; this one is not
  // less dangerous than a negative number.
  if (reaperIntervalMs >= reaperInstantTimeoutMs) {
    throw new Error(
      `reaperIntervalMs (${reaperIntervalMs}) must be < reaperInstantTimeoutMs (${reaperInstantTimeoutMs}): the reaper would detect timeouts late on every tick`,
    );
  }
}
