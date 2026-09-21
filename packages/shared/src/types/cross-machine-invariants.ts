import type { DuelStatus } from './duel.js';
import type { OperatorTxState } from './operator-transaction-machine.js';
import type { PlayerSessionState } from './player-session-machine.js';
import type { VrfRequestState } from './vrf-request-machine.js';

/**
 * Type for an invariant check callback. Uses `unknown` (not `any`) for args
 * because each concrete invariant's fn narrows via its own signature.
 * This is the only type that satisfies both zero `any` and TypeScript safety
 * for heterogeneous arg-tuples.
 */
export type InvariantCheck = (...args: readonly unknown[]) => boolean | string;

export interface CrossMachineInvariant {
  readonly name: string;
  readonly description: string;
  readonly check: InvariantCheck;
}

/**
 * Frozen invariant definitions. Each entry uses `as const` on strings so
 * TypeScript infers narrow literal types; the array-wide cast widens to
 * `CrossMachineInvariant[]` for external consumers.
 */
const _INVARIANTS = Object.freeze([
  {
    name: 'IN_DUEL_IMPLIES_ON_CHAIN_IN_DUEL' as const,
    description: 'Player session IN_DUEL requires inDuel[player] == true on-chain' as const,
    check(playerSession: PlayerSessionState, onChainInDuel: boolean): boolean | string {
      return playerSession === 'IN_DUEL' && !onChainInDuel
        ? 'IN_DUEL but inDuel is false on-chain'
        : true;
    },
  },
  {
    name: 'VRF_PENDING_IMPLIES_VRF_REQUEST_ACTIVE' as const,
    description:
      'Duel ACTIVE requires exactly 1 active VRF request (REQUESTED or PENDING_CALLBACK)' as const,
    check(duelStatus: DuelStatus, vrfState: VrfRequestState): boolean | string {
      return duelStatus === 1 /* ACTIVE */ &&
        vrfState !== 'REQUESTED' &&
        vrfState !== 'PENDING_CALLBACK'
        ? 'ACTIVE duel but VRF request is not active'
        : true;
    },
  },
  {
    name: 'ACTIVE_IMPLIES_OPERATOR_TX_CONFIRMED' as const,
    description: 'Duel ACTIVE requires operator createDuel tx CONFIRMED' as const,
    check(duelStatus: DuelStatus, operatorTxState: OperatorTxState): boolean | string {
      return duelStatus === 1 /* ACTIVE */ && operatorTxState !== 'CONFIRMED'
        ? 'ACTIVE duel but operator tx is not confirmed'
        : true;
    },
  },
  {
    name: 'DEPOSITING_IMPLIES_APPROVE_CONFIRMED' as const,
    description: 'Wallet DEPOSITING requires APPROVE_CONFIRMED before deposit' as const,
    check(walletState: string, approveConfirmed: boolean): boolean | string {
      return walletState === 'DEPOSITING' && !approveConfirmed
        ? 'DEPOSITING without APPROVE_CONFIRMED'
        : true;
    },
  },
  {
    name: 'RESOLVED_IMPLIES_DUEL_RESOLVED_EVENT' as const,
    description: 'Duel RESOLVED requires DuelResolved event emitted on-chain' as const,
    check(duelStatus: DuelStatus, eventEmitted: boolean): boolean | string {
      return duelStatus === 2 /* RESOLVED */ && !eventEmitted
        ? 'RESOLVED duel but DuelResolved event not emitted'
        : true;
    },
  },
  {
    name: 'FINANCIAL_BALANCE_INVARIANT' as const,
    description: 'sum(balances) + sum(escrows) == USDC.balanceOf(contract)' as const,
    check(sumBalances: bigint, sumEscrows: bigint, contractBalance: bigint): boolean | string {
      return sumBalances + sumEscrows !== contractBalance
        ? `Balance mismatch: balances(${sumBalances}) + escrows(${sumEscrows}) != contract(${contractBalance})`
        : true;
    },
  },
]);

// Widened public export — safe because every entry conforms to the interface.
export const CROSS_MACHINE_INVARIANTS: readonly CrossMachineInvariant[] =
  _INVARIANTS as readonly CrossMachineInvariant[];

/** Run a single invariant check with the given args. */
export function validateInvariant(
  invariant: CrossMachineInvariant,
  ...args: unknown[]
): boolean | string {
  return invariant.check(...args);
}

export function validateAll(
  checks: Array<{
    invariant: CrossMachineInvariant;
    args: unknown[];
  }>,
): string[] {
  return checks
    .map(({ invariant, args }) => {
      const result = invariant.check(...args);
      return typeof result === 'string' ? result : null;
    })
    .filter((v): v is string => v !== null);
}
