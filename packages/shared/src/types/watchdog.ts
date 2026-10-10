/**
 * Types for the autonomous watchdog system.
 *
 * BalanceTier defines operator RON health levels.
 * PauseReason defines why matchmaking has been paused.
 */

/** Tiers for operator wallet RON balance health */
export const BalanceTier = {
  HEALTHY: 'HEALTHY',
  WARNING: 'WARNING',
  CRITICAL: 'CRITICAL',
  EMERGENCY: 'EMERGENCY',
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
