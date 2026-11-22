/**
 * settle-report-reducer — pure state machine for the skill-duel settlement
 * report UI (odd/tasks/permissionless-settlement.md, T4).
 *
 * The wire truth is `settle:consensus` (broadcast) + `duel:force_cancelled`
 * (terminal); the local first-tap flag covers what the client already knows
 * (its own `settle:report` left the socket) while the broadcast is in flight.
 */
import { WsErrorCode } from '@cryptoduels/shared/types/ws-error-codes';
import { describe, expect, it } from 'vitest';
import {
  INITIAL_SETTLE_REPORT_STATE,
  type SettleReportState,
  settleReportReducer,
} from './settle-report-reducer';

describe('settleReportReducer', () => {
  it('SRR.1 — initial state: no consensus, no report, no terminal state, no error', () => {
    expect(INITIAL_SETTLE_REPORT_STATE).toEqual({
      consensus: null,
      hasReported: false,
      voidedByDispute: false,
      cancelledExternally: false,
      errorCode: null,
    });
  });

  it('SRR.2 — mirrors every `settle:consensus` wire state', () => {
    for (const state of ['proposed', 'agreed', 'disagreed', 'reset'] as const) {
      const next = settleReportReducer(INITIAL_SETTLE_REPORT_STATE, { type: 'consensus', state });
      expect(next.consensus).toBe(state);
    }
  });

  it('SRR.3 — a consensus broadcast clears a stale error (the error is superseded)', () => {
    const withError = settleReportReducer(INITIAL_SETTLE_REPORT_STATE, {
      type: 'error',
      code: WsErrorCode.SETTLE_PROPOSAL_LOCKED,
    });
    expect(withError.errorCode).toBe(WsErrorCode.SETTLE_PROPOSAL_LOCKED);
    const cleared = settleReportReducer(withError, { type: 'consensus', state: 'proposed' });
    expect(cleared.errorCode).toBeNull();
    expect(cleared.consensus).toBe('proposed');
  });

  it('SRR.4 — `reported` marks the local first tap', () => {
    const next = settleReportReducer(INITIAL_SETTLE_REPORT_STATE, { type: 'reported' });
    expect(next.hasReported).toBe(true);
  });

  it('SRR.5 — `consensus reset` clears the local first tap so the player may report again', () => {
    const reported = settleReportReducer(INITIAL_SETTLE_REPORT_STATE, { type: 'reported' });
    const reset = settleReportReducer(reported, { type: 'consensus', state: 'reset' });
    expect(reset.hasReported).toBe(false);
  });

  it('SRR.6 — `error` stores the actionable code', () => {
    const next = settleReportReducer(INITIAL_SETTLE_REPORT_STATE, {
      type: 'error',
      code: WsErrorCode.SETTLE_CONSENSUS_FINAL,
    });
    expect(next.errorCode).toBe(WsErrorCode.SETTLE_CONSENSUS_FINAL);
  });

  it('SRR.7 — `void_by_dispute` is terminal: no later action mutates the state', () => {
    const voided: SettleReportState = settleReportReducer(INITIAL_SETTLE_REPORT_STATE, {
      type: 'void_by_dispute',
    });
    expect(voided.voidedByDispute).toBe(true);
    expect(settleReportReducer(voided, { type: 'consensus', state: 'reset' })).toBe(voided);
    expect(settleReportReducer(voided, { type: 'reported' })).toBe(voided);
    expect(
      settleReportReducer(voided, { type: 'error', code: WsErrorCode.SETTLE_PROPOSAL_LOCKED }),
    ).toBe(voided);
    expect(settleReportReducer(voided, { type: 'cancelled_external' })).toBe(voided);
  });

  it('SRR.8 — `cancelled_external` is terminal: no later action mutates the state', () => {
    const cancelled: SettleReportState = settleReportReducer(INITIAL_SETTLE_REPORT_STATE, {
      type: 'cancelled_external',
    });
    expect(cancelled.cancelledExternally).toBe(true);
    expect(settleReportReducer(cancelled, { type: 'consensus', state: 'agreed' })).toBe(cancelled);
    expect(settleReportReducer(cancelled, { type: 'reported' })).toBe(cancelled);
  });
});

// ── R1 fixes: unknown settle errors surface and un-claim the report ──────

describe('unknown settle error codes (R1 fix)', () => {
  it('SRR.9 — DUEL_NOT_FOUND surfaces as an error and un-claims the report (retryable)', () => {
    const reported = settleReportReducer(INITIAL_SETTLE_REPORT_STATE, { type: 'reported' });
    const errored = settleReportReducer(reported, {
      type: 'error',
      code: 4040, // DUEL_NOT_FOUND — not a settle-gate code
    });
    expect(errored.errorCode).toBe(4040);
    expect(errored.hasReported).toBe(false);
  });

  it('SRR.10 — INTERNAL_ERROR surfaces the same way', () => {
    const reported = settleReportReducer(INITIAL_SETTLE_REPORT_STATE, { type: 'reported' });
    const errored = settleReportReducer(reported, { type: 'error', code: 4500 });
    expect(errored.errorCode).toBe(4500);
    expect(errored.hasReported).toBe(false);
  });

  it('SRR.11 — settle-gate codes keep the local claim (first-tap-locks is real)', () => {
    const reported = settleReportReducer(INITIAL_SETTLE_REPORT_STATE, { type: 'reported' });
    const errored = settleReportReducer(reported, { type: 'error', code: 4045 });
    expect(errored.errorCode).toBe(4045);
    expect(errored.hasReported).toBe(true);
  });
});
