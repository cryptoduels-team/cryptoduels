/**
 * Pure reducer for the skill-duel settlement report UI
 * (odd/tasks/permissionless-settlement.md, T4).
 *
 * The wire truth is the `settle:consensus` broadcast (shared schema, T2) and
 * the terminal `duel:force_cancelled` — the panel only reflects them plus one
 * local fact: the player's own `settle:report` left the socket (first tap is
 * locked server-side before the broadcast lands). Terminal states are sticky:
 * once the duel is voided by dispute or cancelled for another reason, no
 * later frame mutates the panel.
 */
import { WsErrorCode, type WsErrorCodeValue } from '@cryptoduels/shared/types/ws-error-codes';

/** Mirror of the `settle:consensus` payload state (shared schema, T2). */
export type SettleConsensusWireState = 'proposed' | 'agreed' | 'disagreed' | 'reset';

/**
 * The three settle-gate error codes the panel maps to actionable messages
 * (shared `WsErrorCode`: SETTLE_PROPOSAL_LOCKED / SETTLE_CONSENSUS_FINAL /
 * SETTLE_NOT_SKILL_DUEL).
 */
export type SettleErrorCode = WsErrorCodeValue;

export interface SettleReportState {
  /** Last `settle:consensus` state seen for this duel; null before the first broadcast. */
  readonly consensus: SettleConsensusWireState | null;
  /** Local first tap left the socket — Gané/Perdí lock immediately (first-tap-locks). */
  readonly hasReported: boolean;
  /** Terminal: `duel:force_cancelled` reason `dispute` — void + full refund. */
  readonly voidedByDispute: boolean;
  /** Terminal: force-cancelled for another reason — the panel steps aside. */
  readonly cancelledExternally: boolean;
  /** Last wire error code; the settle-gate trio gets specific copy, the rest the generic retry. */
  readonly errorCode: SettleErrorCode | null;
}

export const INITIAL_SETTLE_REPORT_STATE: SettleReportState = Object.freeze({
  consensus: null,
  hasReported: false,
  voidedByDispute: false,
  cancelledExternally: false,
  errorCode: null,
});

export type SettleReportAction =
  | { type: 'consensus'; state: SettleConsensusWireState }
  | { type: 'reported' }
  | { type: 'void_by_dispute' }
  | { type: 'cancelled_external' }
  | { type: 'error'; code: SettleErrorCode };

export function settleReportReducer(
  state: SettleReportState,
  action: SettleReportAction,
): SettleReportState {
  // Terminal: the on-chain ladder owns the duel now — no frame may mutate it.
  if (state.voidedByDispute || state.cancelledExternally) return state;

  switch (action.type) {
    case 'consensus':
      return {
        ...state,
        consensus: action.state,
        // `reset` clears a stale proposal — either player may report again.
        hasReported: action.state === 'reset' ? false : state.hasReported,
        // A fresh broadcast supersedes any actionable error still on screen.
        errorCode: null,
      };
    case 'reported':
      return { ...state, hasReported: true };
    case 'void_by_dispute':
      return { ...state, voidedByDispute: true };
    case 'cancelled_external':
      return { ...state, cancelledExternally: true };
    case 'error':
      // Known settle-gate codes set the specific message; any OTHER error on
      // this duel (DUEL_NOT_FOUND after an on-chain resolve, INTERNAL_ERROR,
      // transport) must still surface — a swallowed error leaves the player
      // tapping disabled buttons with no explanation. Un-claim hasReported so
      // the buttons stay retryable: the server rejected the report, so the
      // client's local claim is false.
      return {
        ...state,
        errorCode: action.code,
        hasReported:
          action.code === WsErrorCode.SETTLE_PROPOSAL_LOCKED ||
          action.code === WsErrorCode.SETTLE_CONSENSUS_FINAL ||
          action.code === WsErrorCode.SETTLE_NOT_SKILL_DUEL
            ? state.hasReported
            : false,
      };
    default: {
      // Exhaustive check — TypeScript errors here if a new action type is added
      // without a corresponding case.
      void (action as never);
      return state;
    }
  }
}
