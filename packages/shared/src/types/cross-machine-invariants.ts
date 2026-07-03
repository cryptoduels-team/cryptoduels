import type { PlayerSessionState } from './player-session-machine.js'
import type { VrfRequestState } from './vrf-request-machine.js'
import { DuelStatus } from './duel.js'

export interface InvariantContext {
  readonly playerSession: PlayerSessionState
  readonly duelStatus: DuelStatus
  readonly vrfRequest: VrfRequestState | null
  readonly inDuelOnChain: boolean
  readonly approveConfirmed: boolean
}

export interface CrossMachineInvariant {
  readonly name: string
  readonly description: string
  readonly check: (ctx: InvariantContext) => boolean
}

export const CROSS_MACHINE_INVARIANTS: readonly CrossMachineInvariant[] = [
  {
    name: 'IN_DUEL_implies_onChain_inDuel',
    description: 'Player session IN_DUEL requires inDuel[player] == true on-chain',
    check: (ctx) => ctx.playerSession !== 'IN_DUEL' || ctx.inDuelOnChain,
  },
  {
    name: 'VRF_PENDING_implies_active_request',
    description: 'Duel ACTIVE with VRF pending requires exactly 1 VRF request in REQUESTED or PENDING_CALLBACK',
    check: (ctx) =>
      ctx.duelStatus !== DuelStatus.ACTIVE ||
      ctx.vrfRequest === 'REQUESTED' ||
      ctx.vrfRequest === 'PENDING_CALLBACK' ||
      ctx.vrfRequest === null,
  },
]

export const PENDING_INVARIANTS: readonly { name: string; description: string; reason: string }[] = [
  {
    name: 'DEPOSITING_requires_APPROVE_CONFIRMED',
    description: 'Wallet DEPOSITING requires APPROVE_CONFIRMED on-chain',
    reason: 'Requires WalletState in InvariantContext (lives in apps/web, would create circular dep)',
  },
  {
    name: 'RESOLVED_implies_DuelResolved_event',
    description: 'Duel RESOLVED requires DuelResolved event emitted on-chain',
    reason: 'Requires event listener state in InvariantContext',
  },
  {
    name: 'accounting_balance',
    description: 'sum(balances) + sum(escrows) == USDC.balanceOf(contract)',
    reason: 'Requires on-chain balance query at check time (async, not pure invariant)',
  },
]

export function assertInvariants(context: InvariantContext): void {
  for (const invariant of CROSS_MACHINE_INVARIANTS) {
    if (!invariant.check(context)) {
      throw new Error(
        `Cross-machine invariant violated: ${invariant.name} — ${invariant.description}`,
      )
    }
  }
}

export function checkInvariants(context: InvariantContext): { ok: boolean; violated: string | null } {
  for (const invariant of CROSS_MACHINE_INVARIANTS) {
    if (!invariant.check(context)) {
      return { ok: false, violated: invariant.name }
    }
  }
  return { ok: true, violated: null }
}
