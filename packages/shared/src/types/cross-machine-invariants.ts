import type { DuelStatus } from './duel.js'
import type { PlayerSessionState } from './player-session-machine.js'
import type { VrfRequestState } from './vrf-request-machine.js'
import type { OperatorTxState } from './operator-transaction-machine.js'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
// Needed: contravariance — unknown[] params don't match specific callback signatures.
// This is internal validation code, never user-facing.
export type InvariantCheck = (...args: any[]) => boolean | string

export interface CrossMachineInvariant {
  readonly name: string
  readonly description: string
  readonly check: InvariantCheck
}

export const CROSS_MACHINE_INVARIANTS: readonly CrossMachineInvariant[] = Object.freeze([
  {
    name: 'IN_DUEL_IMPLIES_ON_CHAIN_IN_DUEL',
    description:
      'Player session IN_DUEL requires inDuel[player] == true on-chain',
    check: (
      playerSession: PlayerSessionState,
      onChainInDuel: boolean,
    ): boolean | string =>
      playerSession === 'IN_DUEL' && !onChainInDuel
        ? 'IN_DUEL but inDuel is false on-chain'
        : true,
  },
  {
    name: 'VRF_PENDING_IMPLIES_VRF_REQUEST_ACTIVE',
    description:
      'Duel ACTIVE requires exactly 1 active VRF request (REQUESTED or PENDING_CALLBACK)',
    check: (
      duelStatus: DuelStatus,
      vrfState: VrfRequestState,
    ): boolean | string =>
      duelStatus === 1 /* ACTIVE */
        && vrfState !== 'REQUESTED'
        && vrfState !== 'PENDING_CALLBACK'
        ? 'ACTIVE duel but VRF request is not active'
        : true,
  },
  {
    name: 'ACTIVE_IMPLIES_OPERATOR_TX_CONFIRMED',
    description:
      'Duel ACTIVE requires operator createDuel tx CONFIRMED',
    check: (
      duelStatus: DuelStatus,
      operatorTxState: OperatorTxState,
    ): boolean | string =>
      duelStatus === 1 /* ACTIVE */
        && operatorTxState !== 'CONFIRMED'
        ? 'ACTIVE duel but operator tx is not confirmed'
        : true,
  },
  {
    name: 'DEPOSITING_IMPLIES_APPROVE_CONFIRMED',
    description:
      'Wallet DEPOSITING requires APPROVE_CONFIRMED before deposit',
    check: (
      walletState: string,
      approveConfirmed: boolean,
    ): boolean | string =>
      walletState === 'DEPOSITING' && !approveConfirmed
        ? 'DEPOSITING without APPROVE_CONFIRMED'
        : true,
  },
  {
    name: 'RESOLVED_IMPLIES_DUEL_RESOLVED_EVENT',
    description:
      'Duel RESOLVED requires DuelResolved event emitted on-chain',
    check: (
      duelStatus: DuelStatus,
      eventEmitted: boolean,
    ): boolean | string =>
      duelStatus === 2 /* RESOLVED */ && !eventEmitted
        ? 'RESOLVED duel but DuelResolved event not emitted'
        : true,
  },
  {
    name: 'FINANCIAL_BALANCE_INVARIANT',
    description:
      'sum(balances) + sum(escrows) == USDC.balanceOf(contract)',
    check: (
      sumBalances: bigint,
      sumEscrows: bigint,
      contractBalance: bigint,
    ): boolean | string =>
      sumBalances + sumEscrows !== contractBalance
        ? `Balance mismatch: balances(${sumBalances}) + escrows(${sumEscrows}) != contract(${contractBalance})`
        : true,
  },
])

/** Run a single invariant check with the given args. */
export function validateInvariant(
  invariant: CrossMachineInvariant,
  ...args: unknown[]
): boolean | string {
  return invariant.check(...args)
}

export function validateAll(
  checks: Array<{
    invariant: CrossMachineInvariant
    args: unknown[]
  }>,
): string[] {
  return checks
    .map(({ invariant, args }) => {
      const result = invariant.check(...args)
      return typeof result === 'string' ? result : null
    })
    .filter((v): v is string => v !== null)
}
