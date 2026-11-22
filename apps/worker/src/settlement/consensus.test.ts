/**
 * TDD for the skill-duel settlement consensus state machine (T2).
 *
 * odd/tasks/permissionless-settlement.md TDD items (a), (d) + the EWIO
 * first-tap-locks and ChainEsport dispute rules pinned here as behavior:
 *
 *  (a) first-tap-locks: a second proposal from the SAME player is rejected
 *      (`locked`) — only the counterparty's report counts once A proposed.
 *  (c) disagreement (winner mismatch OR either player choosing dispute)
 *      triggers the void outcome.
 *  (d) consensus reset clears a stale proposal; terminal consensus is
 *      not resettable.
 *
 * The state machine is pure — no Redis needed here (the CAS store is covered
 * by consensus.wire.test.ts against real Redis DB 15).
 */

import { describe, expect, it } from 'vitest';
import {
  applySettleReport,
  applySettleReset,
  type ConsensusRecord,
  resolveWinnerSlot,
  SETTLE_CONSENSUS_KEY_PREFIX,
  settleConsensusKey,
} from './consensus.js';

const NOW = 1_700_000_000_000;

function proposed(
  proposedBy: 'p1' | 'p2',
  winner: 'p1' | 'p2',
  replayHash: string | null = null,
): ConsensusRecord {
  return { state: 'proposed', proposedBy, winner, replayHash, v: 1 };
}

describe('resolveWinnerSlot — server-authoritative winner mapping', () => {
  it('maps `won` to the reporter and `lost` to the opponent', () => {
    expect(resolveWinnerSlot('p1', 'won')).toBe('p1');
    expect(resolveWinnerSlot('p1', 'lost')).toBe('p2');
    expect(resolveWinnerSlot('p2', 'won')).toBe('p2');
    expect(resolveWinnerSlot('p2', 'lost')).toBe('p1');
  });

  it('has no winner for a dispute', () => {
    expect(resolveWinnerSlot('p1', 'dispute')).toBeNull();
    expect(resolveWinnerSlot('p2', 'dispute')).toBeNull();
  });
});

describe('applySettleReport — first tap locks the proposal (TDD a)', () => {
  it('a first `won` report proposes with the reporter as winner', () => {
    const action = applySettleReport(null, {
      reporter: 'p1',
      outcome: 'won',
      replayHash: null,
      now: NOW,
    });
    expect(action.kind).toBe('proposed');
    if (action.kind === 'proposed') {
      expect(action.record).toEqual({
        state: 'proposed',
        proposedBy: 'p1',
        winner: 'p1',
        replayHash: null,
        v: 1,
      });
    }
  });

  it('a first `lost` report proposes with the opponent as winner', () => {
    const action = applySettleReport(null, {
      reporter: 'p2',
      outcome: 'lost',
      replayHash: null,
      now: NOW,
    });
    expect(action.kind).toBe('proposed');
    if (action.kind === 'proposed') {
      expect(action.record.proposedBy).toBe('p2');
      expect(action.record.winner).toBe('p1');
    }
  });

  it('locks the replay hash from the first non-empty report', () => {
    const action = applySettleReport(null, {
      reporter: 'p1',
      outcome: 'won',
      replayHash: '0xabc',
      now: NOW,
    });
    expect(action.kind).toBe('proposed');
    if (action.kind === 'proposed') {
      expect(action.record.replayHash).toBe('0xabc');
    }
  });

  it('REJECTS a second report from the SAME player (first-tap-locks)', () => {
    const current = proposed('p1', 'p1');
    // p1 proposed `won` (winner p1); p1 reports again with `lost` (winner p2).
    const action = applySettleReport(current, {
      reporter: 'p1',
      outcome: 'lost',
      replayHash: null,
      now: NOW,
    });
    expect(action).toEqual({ kind: 'locked' });
  });

  it('first-tap-locks also rejects a repeated identical proposal', () => {
    const current = proposed('p1', 'p1');
    const action = applySettleReport(current, {
      reporter: 'p1',
      outcome: 'won',
      replayHash: null,
      now: NOW,
    });
    expect(action).toEqual({ kind: 'locked' });
  });
});

describe('applySettleReport — agreement (TDD b trigger)', () => {
  it('counterparty confirming the proposed winner agrees', () => {
    const current = proposed('p1', 'p1');
    const action = applySettleReport(current, {
      reporter: 'p2',
      outcome: 'lost', // p2 lost → winner p1 = proposed winner
      replayHash: null,
      now: NOW,
    });
    expect(action.kind).toBe('agreed');
    if (action.kind === 'agreed') {
      expect(action.record.state).toBe('agreed');
      expect(action.record.winner).toBe('p1');
      expect(action.record.v).toBe(2);
    }
  });

  it('counterparty conceding with `lost` agrees when they are the loser', () => {
    const current = proposed('p1', 'p2'); // p1 proposed `lost` → winner p2
    const action = applySettleReport(current, {
      reporter: 'p2',
      outcome: 'won', // p2 won → winner p2 = proposed winner
      replayHash: null,
      now: NOW,
    });
    expect(action.kind).toBe('agreed');
  });

  it('the confirmer supplies a missing replay hash on agreement', () => {
    const current = proposed('p1', 'p1', null);
    const action = applySettleReport(current, {
      reporter: 'p2',
      outcome: 'lost',
      replayHash: '0xdef',
      now: NOW,
    });
    expect(action.kind).toBe('agreed');
    if (action.kind === 'agreed') {
      expect(action.record.replayHash).toBe('0xdef');
    }
  });

  it("keeps the proposer's replay hash when both report one", () => {
    const current = proposed('p1', 'p1', '0xabc');
    const action = applySettleReport(current, {
      reporter: 'p2',
      outcome: 'lost',
      replayHash: '0xdef',
      now: NOW,
    });
    expect(action.kind).toBe('agreed');
    if (action.kind === 'agreed') {
      expect(action.record.replayHash).toBe('0xabc');
    }
  });
});

describe('applySettleReport — disagreement / void (TDD c trigger)', () => {
  it('a winner mismatch voids the consensus', () => {
    const current = proposed('p1', 'p1');
    const action = applySettleReport(current, {
      reporter: 'p2',
      outcome: 'won', // p2 claims to have won — mismatch
      replayHash: null,
      now: NOW,
    });
    expect(action.kind).toBe('disagreed');
    if (action.kind === 'disagreed') {
      expect(action.record.state).toBe('disagreed');
      expect(action.record.v).toBe(2);
    }
  });

  it('either player choosing `dispute` voids (counterparty)', () => {
    const current = proposed('p1', 'p1');
    const action = applySettleReport(current, {
      reporter: 'p2',
      outcome: 'dispute',
      replayHash: null,
      now: NOW,
    });
    expect(action.kind).toBe('disagreed');
  });

  it('the proposer choosing `dispute` voids their own proposal', () => {
    const current = proposed('p1', 'p1');
    const action = applySettleReport(current, {
      reporter: 'p1',
      outcome: 'dispute',
      replayHash: null,
      now: NOW,
    });
    expect(action.kind).toBe('disagreed');
  });

  it('a `dispute` with no prior proposal voids immediately (no state needed)', () => {
    const action = applySettleReport(null, {
      reporter: 'p2',
      outcome: 'dispute',
      replayHash: null,
      now: NOW,
    });
    expect(action.kind).toBe('disagreed');
    if (action.kind === 'disagreed') {
      expect(action.record.state).toBe('disagreed');
      expect(action.record.v).toBe(1);
    }
  });

  it('rejects further reports once agreed (terminal)', () => {
    const current: ConsensusRecord = {
      state: 'agreed',
      proposedBy: 'p1',
      winner: 'p1',
      replayHash: '0xabc',
      v: 2,
    };
    const action = applySettleReport(current, {
      reporter: 'p2',
      outcome: 'won',
      replayHash: null,
      now: NOW,
    });
    expect(action).toEqual({ kind: 'final' });
  });

  it('rejects further reports once voided (terminal — no re-void, no re-settle)', () => {
    const current: ConsensusRecord = {
      state: 'disagreed',
      proposedBy: 'p1',
      winner: 'p1',
      replayHash: null,
      v: 2,
    };
    const action = applySettleReport(current, {
      reporter: 'p2',
      outcome: 'dispute',
      replayHash: null,
      now: NOW,
    });
    expect(action).toEqual({ kind: 'final' });
  });
});

describe('applySettleReset — EWIO consensus reset (TDD d)', () => {
  it('clears a stale proposal', () => {
    const action = applySettleReset(proposed('p1', 'p1'), NOW);
    expect(action.kind).toBe('cleared');
  });

  it('is an idempotent no-op when nothing was proposed', () => {
    expect(applySettleReset(null, NOW)).toEqual({ kind: 'noop', at: NOW });
  });

  it('cannot reset an agreed consensus (terminal — the on-chain ladder owns it)', () => {
    const action = applySettleReset(
      { state: 'agreed', proposedBy: 'p1', winner: 'p1', replayHash: null, v: 2 },
      NOW,
    );
    expect(action).toEqual({ kind: 'final' });
  });

  it('cannot reset a voided consensus', () => {
    const action = applySettleReset(
      { state: 'disagreed', proposedBy: 'p1', winner: 'p1', replayHash: null, v: 2 },
      NOW,
    );
    expect(action).toEqual({ kind: 'final' });
  });

  it('a reset clears the lock — the same player can re-propose afterwards', () => {
    const locked = proposed('p1', 'p1');
    expect(applySettleReset(locked, NOW).kind).toBe('cleared');
    // After the reset the store is empty: the very report that was `locked` now proposes.
    const rep = applySettleReport(null, {
      reporter: 'p1',
      outcome: 'lost',
      replayHash: null,
      now: NOW + 1,
    });
    expect(rep.kind).toBe('proposed');
  });
});

describe('settleConsensusKey — Redis key convention', () => {
  it('uses the house cryptoduels: prefix with the decimal duelId', () => {
    expect(settleConsensusKey(42n)).toBe(`${SETTLE_CONSENSUS_KEY_PREFIX}42`);
    expect(settleConsensusKey(1_844_674_407_370_955_161_5n)).toBe(
      `${SETTLE_CONSENSUS_KEY_PREFIX}18446744073709551615`,
    );
  });
});
