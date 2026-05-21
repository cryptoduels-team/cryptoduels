/**
 * Pure decision logic for recovering a player left `inDuel` on-chain.
 *
 * Saigon's VRF callback occasionally drops or arrives late (engram
 * `discovery/sky-mavis-vrf-saigon-outage`). When that happens to a duel created
 * during an E2E run, the duel stays ACTIVE and both participants stay
 * `inDuel = true`, which poisons every later run that reuses the same fixture
 * addresses (`createDuel` reverts `PlayerInDuel`). This function decides, from
 * read-only chain state, how to free a stuck player.
 *
 * The matching on-chain operations (CryptoDuelsVault):
 *   - emergency-cancel → `emergencyCancel(duelId)`  (OPERATOR_ROLE; requires
 *       status ACTIVE and `block >= createdBlock + emergencyTimeoutBlocks`).
 *       Refunds escrow to both players and clears the flag.
 *   - force-clear    → `forceClearInDuel(player, duelId)`  (DEFAULT_ADMIN_ROLE;
 *       requires status != ACTIVE). Clears a stale flag after the duel already
 *       resolved/cancelled.
 */

// `as const` object + union type instead of a TS `enum` (enums emit runtime
// objects with reverse-mapping footguns; the project bans them).
export const DuelStatus = {
  NONE: 0,
  ACTIVE: 1,
  RESOLVED: 2,
  CANCELLED: 3,
} as const;
export type DuelStatus = (typeof DuelStatus)[keyof typeof DuelStatus];

/** Human label for a numeric duel status (no enum reverse-mapping available). */
export const DUEL_STATUS_LABEL: Record<DuelStatus, string> = {
  [DuelStatus.NONE]: 'NONE',
  [DuelStatus.ACTIVE]: 'ACTIVE',
  [DuelStatus.RESOLVED]: 'RESOLVED',
  [DuelStatus.CANCELLED]: 'CANCELLED',
};

export type RecoveryAction = 'noop' | 'emergency-cancel' | 'force-clear' | 'wait' | 'manual';

export interface DuelRecoveryState {
  /** Whether the player is still flagged `inDuel` on-chain. */
  readonly playerInDuel: boolean;
  /** Status of the duel the player is tracked against (`lastActiveDuelId`). */
  readonly duelStatus: DuelStatus;
  readonly currentBlock: bigint;
  readonly createdBlock: bigint;
  readonly emergencyTimeoutBlocks: bigint;
}

export interface RecoveryDecision {
  readonly action: RecoveryAction;
  readonly reason: string;
  /** Blocks remaining until emergencyCancel becomes allowed — only for 'wait'. */
  readonly waitBlocks?: bigint;
}

/**
 * @security Decides a fund-adjacent recovery but moves no funds itself — it only
 *   returns which on-chain call the executor should make:
 *   - 'emergency-cancel' → requires OPERATOR_ROLE AND duel status ACTIVE AND
 *     `currentBlock >= createdBlock + emergencyTimeoutBlocks`. The matching
 *     `emergencyCancel` refunds each escrow back to its own player (symmetric,
 *     no external transfer, vault USDC balance unchanged).
 *   - 'force-clear' → requires DEFAULT_ADMIN_ROLE AND duel status != ACTIVE.
 *   Returns 'wait'/'noop'/'manual' (no tx) when no safe action is available, so
 *   the executor never sends a tx the contract would reject or that could harm
 *   funds. The block-arithmetic guard mirrors the contract's own checks
 *   (CryptoDuelsVault emergencyCancel:198-199, forceClearInDuel:359-365).
 */
export function decideRecoveryAction(state: DuelRecoveryState): RecoveryDecision {
  if (!state.playerInDuel) {
    return { action: 'noop', reason: 'Player is not flagged inDuel — nothing to recover.' };
  }

  switch (state.duelStatus) {
    case DuelStatus.ACTIVE: {
      const unlockBlock = state.createdBlock + state.emergencyTimeoutBlocks;
      if (state.currentBlock >= unlockBlock) {
        return {
          action: 'emergency-cancel',
          reason:
            'Duel is ACTIVE past the emergency timeout (VRF callback dropped/late). ' +
            'Operator emergencyCancel refunds both escrows and frees the players.',
        };
      }
      return {
        action: 'wait',
        reason: 'Duel is ACTIVE but the emergency timeout window has not opened yet.',
        waitBlocks: unlockBlock - state.currentBlock,
      };
    }
    case DuelStatus.RESOLVED:
    case DuelStatus.CANCELLED:
      return {
        action: 'force-clear',
        reason:
          'Duel already finished but the inDuel flag is stale. Admin forceClearInDuel ' +
          'clears it (status is no longer ACTIVE, so the guard allows it).',
      };
    case DuelStatus.NONE:
      return {
        action: 'manual',
        reason:
          'inDuel flag is set but the tracked duel status is NONE — contract anomaly. ' +
          'Investigate before acting; do not blind-cancel.',
      };
    default:
      return {
        action: 'manual',
        reason: `Unrecognized duel status ${String(state.duelStatus)} — investigate.`,
      };
  }
}
