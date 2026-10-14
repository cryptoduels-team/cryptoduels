import { GameType } from '@cryptoduels/shared/types/duel';
import { describe, expect, it } from 'vitest';
import type { DuelResult } from '@/duels/types';
import {
  initialLiveDuelState,
  type LiveDuelState,
  liveDuelReducer,
} from '@/duels/ui/live-duel-reducer';
import type { GameResult } from '@/games/types';

const SAMPLE_DUEL_RESULT: DuelResult = {
  outcome: 'win',
  playerResult: 'CARA',
  opponentResult: 'CRUZ',
  prizeAmount: '9.60',
  entryAmount: '5.00',
  feeAmount: '0.40',
  txHash: '0xabc',
};

const SAMPLE_GAME_RESULT: GameResult = {
  winnerId: '0xWinner',
  loserId: '0xLoser',
  winnerDisplay: 'CARA',
  loserDisplay: 'CRUZ',
  isTie: false,
};

describe('initialLiveDuelState', () => {
  it('all game types start in resolving phase (no pre-VRF choice)', () => {
    const stateCoin = initialLiveDuelState({ gameId: GameType.COIN_FLIP });
    expect(stateCoin.phase).toBe('resolving');
    expect(stateCoin.result).toBeNull();
    expect(stateCoin.gameResult).toBeNull();
    expect(stateCoin.cancelReason).toBeNull();

    const stateDice = initialLiveDuelState({ gameId: GameType.DICE });
    expect(stateDice.phase).toBe('resolving');
  });
});

describe('liveDuelReducer', () => {
  it('RESOLVED_WITH_ANIMATION stores both results and moves to animating', () => {
    const before = initialLiveDuelState({ gameId: GameType.DICE });
    const after = liveDuelReducer(before, {
      type: 'RESOLVED_WITH_ANIMATION',
      result: SAMPLE_DUEL_RESULT,
      gameResult: SAMPLE_GAME_RESULT,
    });

    expect(after.phase).toBe('animating');
    expect(after.result).toEqual(SAMPLE_DUEL_RESULT);
    expect(after.gameResult).toEqual(SAMPLE_GAME_RESULT);
  });

  it('RESOLVED_NO_ANIMATION stores duel result and skips straight to result', () => {
    const before = initialLiveDuelState({ gameId: GameType.DICE });
    const after = liveDuelReducer(before, {
      type: 'RESOLVED_NO_ANIMATION',
      result: SAMPLE_DUEL_RESULT,
    });

    expect(after.phase).toBe('result');
    expect(after.result).toEqual(SAMPLE_DUEL_RESULT);
    expect(after.gameResult).toBeNull();
  });

  it('RESOLVED_NO_ANIMATION clears any pre-existing gameResult (defends against retry races)', () => {
    const stale: LiveDuelState = {
      phase: 'animating',
      result: SAMPLE_DUEL_RESULT,
      gameResult: SAMPLE_GAME_RESULT,
      cancelReason: null,
    };
    const after = liveDuelReducer(stale, {
      type: 'RESOLVED_NO_ANIMATION',
      result: SAMPLE_DUEL_RESULT,
    });

    expect(after.phase).toBe('result');
    expect(after.result).toEqual(SAMPLE_DUEL_RESULT);
    expect(after.gameResult).toBeNull();
  });

  it('pipeline RESOLVED_WITH_ANIMATION then RESOLVED_NO_ANIMATION normalises gameResult to null', () => {
    const init = initialLiveDuelState({ gameId: GameType.COIN_FLIP });
    const animating = liveDuelReducer(init, {
      type: 'RESOLVED_WITH_ANIMATION',
      result: SAMPLE_DUEL_RESULT,
      gameResult: SAMPLE_GAME_RESULT,
    });
    expect(animating.gameResult).toEqual(SAMPLE_GAME_RESULT);

    const recovered = liveDuelReducer(animating, {
      type: 'RESOLVED_NO_ANIMATION',
      result: SAMPLE_DUEL_RESULT,
    });
    expect(recovered.gameResult).toBeNull();
    expect(recovered.phase).toBe('result');
  });

  it('ANIMATION_COMPLETED transitions from animating to result', () => {
    const animating: LiveDuelState = {
      phase: 'animating',
      result: SAMPLE_DUEL_RESULT,
      gameResult: SAMPLE_GAME_RESULT,
      cancelReason: null,
    };
    const after = liveDuelReducer(animating, { type: 'ANIMATION_COMPLETED' });

    expect(after.phase).toBe('result');
    expect(after.result).toEqual(SAMPLE_DUEL_RESULT);
    expect(after.gameResult).toEqual(SAMPLE_GAME_RESULT);
  });

  it('does not mutate the input state', () => {
    const before = initialLiveDuelState({ gameId: GameType.COIN_FLIP });
    const snapshot = JSON.stringify(before);

    liveDuelReducer(before, {
      type: 'RESOLVED_WITH_ANIMATION',
      result: SAMPLE_DUEL_RESULT,
      gameResult: SAMPLE_GAME_RESULT,
    });
    liveDuelReducer(before, { type: 'ANIMATION_COMPLETED' });

    expect(JSON.stringify(before)).toBe(snapshot);
  });

  it('unknown action returns current state by reference (default branch)', () => {
    const before = initialLiveDuelState({ gameId: GameType.COIN_FLIP });
    const after = liveDuelReducer(before, {
      // @ts-expect-error testing the default branch — exhaustive switch must keep the input
      type: 'UNKNOWN',
    });
    expect(after).toBe(before);
  });
});

describe('liveDuelReducer — FORCE_CANCELLED (Duel Reaper / on-chain emergency cancel)', () => {
  it('transitions resolving → cancelled and records the reason', () => {
    const before = initialLiveDuelState({ gameId: GameType.DICE });
    const after = liveDuelReducer(before, { type: 'FORCE_CANCELLED', reason: 'emergency' });
    expect(after.phase).toBe('cancelled');
    expect(after.cancelReason).toBe('emergency');
  });

  it('transitions resolving → cancelled (CoinFlip chooser still picking)', () => {
    const before = initialLiveDuelState({ gameId: GameType.COIN_FLIP });
    const after = liveDuelReducer(before, { type: 'FORCE_CANCELLED', reason: 'emergency' });
    expect(after.phase).toBe('cancelled');
    expect(after.cancelReason).toBe('emergency');
  });

  it('IGNORES a force-cancel after the result is shown (on-chain resolution wins the race)', () => {
    const resolved = liveDuelReducer(initialLiveDuelState({ gameId: GameType.DICE }), {
      type: 'RESOLVED_NO_ANIMATION',
      result: SAMPLE_DUEL_RESULT,
    });
    const after = liveDuelReducer(resolved, { type: 'FORCE_CANCELLED', reason: 'emergency' });
    expect(after.phase).toBe('result');
    expect(after.result).toEqual(SAMPLE_DUEL_RESULT);
  });

  it('IGNORES a force-cancel during the result animation (already resolving to a result)', () => {
    const animating = liveDuelReducer(initialLiveDuelState({ gameId: GameType.DICE }), {
      type: 'RESOLVED_WITH_ANIMATION',
      result: SAMPLE_DUEL_RESULT,
      gameResult: SAMPLE_GAME_RESULT,
    });
    const after = liveDuelReducer(animating, { type: 'FORCE_CANCELLED', reason: 'emergency' });
    expect(after.phase).toBe('animating');
  });

  it('is idempotent: a second force-cancel keeps the first reason', () => {
    const once = liveDuelReducer(initialLiveDuelState({ gameId: GameType.DICE }), {
      type: 'FORCE_CANCELLED',
      reason: 'emergency',
    });
    const twice = liveDuelReducer(once, { type: 'FORCE_CANCELLED', reason: 'expired' });
    expect(twice.phase).toBe('cancelled');
    expect(twice.cancelReason).toBe('emergency');
  });

  it('initial state has a null cancelReason', () => {
    expect(initialLiveDuelState({ gameId: GameType.DICE }).cancelReason).toBeNull();
  });
});

describe('liveDuelReducer — ENTER_VERIFYING (poll-budget exit, honest pending)', () => {
  it('transitions resolving → verifying', () => {
    const before = initialLiveDuelState({ gameId: GameType.DICE });
    const after = liveDuelReducer(before, { type: 'ENTER_VERIFYING' });
    expect(after.phase).toBe('verifying');
    expect(after.result).toBeNull();
    expect(after.gameResult).toBeNull();
    expect(after.cancelReason).toBeNull();
  });

  it('IGNORES ENTER_VERIFYING from an already-verifying state (idempotent)', () => {
    const verifying: LiveDuelState = {
      phase: 'verifying',
      result: null,
      gameResult: null,
      cancelReason: null,
    };
    const after = liveDuelReducer(verifying, { type: 'ENTER_VERIFYING' });
    expect(after.phase).toBe('verifying');
  });

  it('IGNORES ENTER_VERIFYING from a cancelled state (already terminal)', () => {
    const cancelled: LiveDuelState = {
      phase: 'cancelled',
      result: null,
      gameResult: null,
      cancelReason: 'emergency',
    };
    const after = liveDuelReducer(cancelled, { type: 'ENTER_VERIFYING' });
    expect(after.phase).toBe('cancelled');
  });

  it('IGNORES ENTER_VERIFYING from an animating state (animation already won)', () => {
    const animating: LiveDuelState = {
      phase: 'animating',
      result: SAMPLE_DUEL_RESULT,
      gameResult: SAMPLE_GAME_RESULT,
      cancelReason: null,
    };
    const after = liveDuelReducer(animating, { type: 'ENTER_VERIFYING' });
    expect(after.phase).toBe('animating');
  });

  it('IGNORES ENTER_VERIFYING from a result state (result already won)', () => {
    const resolved = liveDuelReducer(initialLiveDuelState({ gameId: GameType.DICE }), {
      type: 'RESOLVED_NO_ANIMATION',
      result: SAMPLE_DUEL_RESULT,
    });
    const after = liveDuelReducer(resolved, { type: 'ENTER_VERIFYING' });
    expect(after.phase).toBe('result');
  });

  /**
   * A late on-chain resolution wins over the verifying phase — the player
   * sees the result, not a stale "verifying" screen.
   */
  it('a late on-chain RESOLVED wins over the verifying phase', () => {
    const verifying = liveDuelReducer(initialLiveDuelState({ gameId: GameType.DICE }), {
      type: 'ENTER_VERIFYING',
    });
    const after = liveDuelReducer(verifying, {
      type: 'RESOLVED_NO_ANIMATION',
      result: SAMPLE_DUEL_RESULT,
    });
    expect(after.phase).toBe('result');
    expect(after.result).toEqual(SAMPLE_DUEL_RESULT);
  });

  /**
   * A late verified cancellation wins over the verifying phase — the
   * on-chain poll confirmed the duel was cancelled.
   */
  it('a late verified FORCE_CANCELLED wins over the verifying phase', () => {
    const verifying = liveDuelReducer(initialLiveDuelState({ gameId: GameType.DICE }), {
      type: 'ENTER_VERIFYING',
    });
    const after = liveDuelReducer(verifying, {
      type: 'FORCE_CANCELLED',
      reason: 'emergency',
    });
    expect(after.phase).toBe('cancelled');
    expect(after.cancelReason).toBe('emergency');
  });
});
