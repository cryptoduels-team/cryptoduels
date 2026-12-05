/**
 * Types for the autonomous watchdog system.
 *
 * BalanceTier defines operator RON health levels.
 * PauseReason defines why matchmaking has been paused.
 */

/** Tiers for operator wallet RON balance health.
 *
 * UNKNOWN: no successful RPC check has ever committed a tier (monitor catch
 * path before the first real poll). Distinguishes "cannot see" from "all
 * good" — the HEALTHY default was reporting a blind monitor as healthy.
 */
export const BalanceTier = {
  HEALTHY: 'HEALTHY',
  WARNING: 'WARNING',
  CRITICAL: 'CRITICAL',
  EMERGENCY: 'EMERGENCY',
  UNKNOWN: 'UNKNOWN',
} as const;
export type BalanceTier = (typeof BalanceTier)[keyof typeof BalanceTier];

/** Snapshot of operator balance state at a point in time */
export interface BalanceStatus {
  readonly tier: BalanceTier;
  readonly operatorRon: bigint;
  readonly vaultRon: bigint;
  readonly vrfReserveNeeded: bigint;
  readonly matchmakingPaused: boolean;
  readonly checkedAt: number;
}

/** Reasons why matchmaking can be paused */
export type PauseReason =
  | 'OPERATOR_BALANCE_EMERGENCY'
  | 'RPC_UNAVAILABLE'
  | 'RPC_CHAIN_MISMATCH'
  | 'VRF_COORDINATOR_MISMATCH'
  | 'REDIS_UNAVAILABLE';
