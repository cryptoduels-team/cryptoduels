import { describe, expect, it } from 'vitest';
import { GameType } from '@cryptoduels/shared/src/types/duel';
import {
  type LiveDuelState,
  initialLiveDuelState,
  liveDuelReducer,
} from '@/duels/ui/live-duel-reducer';
import type { DuelResult } from '@/duels/types';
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
  it('COIN_FLIP chooser starts in choosing phase with all results null', () => {
    const state = initialLiveDuelState({ gameId: GameType.COIN_FLIP });
    expect(state.phase).toBe('choosing');
    expect(state.result).toBeNull();
    expect(state.gameResult).toBeNull();
    expect(state.playerChoice).toBeNull();
  });

  it('COIN_FLIP non-chooser receives pre-computed choice and skips to resolving', () => {
    const state = initialLiveDuelState({
      gameId: GameType.COIN_FLIP,
      nonChooserCoinFlipChoice: 'CRUZ',
    });
    expect(state.phase).toBe('resolving');
    expect(state.playerChoice).toBe('CRUZ');
  });

  it('non-COIN_FLIP starts in resolving phase (no choice required)', () => {
    const state = initialLiveDuelState({ gameId: GameType.DICE });
    expect(state.phase).toBe('resolving');
    expect(state.playerChoice).toBeNull();
  });
});

describe('liveDuelReducer', () => {
  it('CHOICE_MADE records the choice and transitions to resolving', () => {
    const before = initialLiveDuelState({ gameId: GameType.COIN_FLIP });
    const after = liveDuelReducer(before, { type: 'CHOICE_MADE', choice: 'CARA' });

    expect(after.phase).toBe('resolving');
    expect(after.playerChoice).toBe('CARA');
    expect(after.result).toBeNull();
    expect(after.gameResult).toBeNull();
  });

  it('CHOICE_MADE works for CRUZ as well', () => {
    const after = liveDuelReducer(
      initialLiveDuelState({ gameId: GameType.COIN_FLIP }),
      { type: 'CHOICE_MADE', choice: 'CRUZ' },
    );
    expect(after.playerChoice).toBe('CRUZ');
  });

  it('CHOICE_MADE is a no-op outside the choosing phase (defense-in-depth)', () => {
    const resolving: LiveDuelState = {
      phase: 'resolving',
      result: null,
      gameResult: null,
      playerChoice: 'CARA',
      cancelReason: null,
    };
    const after = liveDuelReducer(resolving, { type: 'CHOICE_MADE', choice: 'CRUZ' });
    expect(after).toBe(resolving);
  });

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
      playerChoice: null,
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

  it('pipeline CHOICE_MADE then RESOLVED_NO_ANIMATION preserves the recorded playerChoice', () => {
    let state = initialLiveDuelState({ gameId: GameType.COIN_FLIP });
    state = liveDuelReducer(state, { type: 'CHOICE_MADE', choice: 'CARA' });
    state = liveDuelReducer(state, {
      type: 'RESOLVED_NO_ANIMATION',
      result: SAMPLE_DUEL_RESULT,
    });
    expect(state.playerChoice).toBe('CARA');
    expect(state.phase).toBe('result');
  });

  it('ANIMATION_COMPLETED transitions from animating to result', () => {
    const animating: LiveDuelState = {
      phase: 'animating',
      result: SAMPLE_DUEL_RESULT,
      gameResult: SAMPLE_GAME_RESULT,
      playerChoice: 'CARA',
      cancelReason: null,
    };
    const after = liveDuelReducer(animating, { type: 'ANIMATION_COMPLETED' });

    expect(after.phase).toBe('result');
    expect(after.result).toEqual(SAMPLE_DUEL_RESULT);
    expect(after.gameResult).toEqual(SAMPLE_GAME_RESULT);
    expect(after.playerChoice).toBe('CARA');
  });

  it('does not mutate the input state', () => {
    const before = initialLiveDuelState({ gameId: GameType.COIN_FLIP });
    const snapshot = JSON.stringify(before);

    liveDuelReducer(before, { type: 'CHOICE_MADE', choice: 'CARA' });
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

  it('transitions choosing → cancelled (CoinFlip chooser still picking)', () => {
    const choosing = initialLiveDuelState({ gameId: GameType.COIN_FLIP });
    const after = liveDuelReducer(choosing, { type: 'FORCE_CANCELLED', reason: 'timeout' });
    expect(after.phase).toBe('cancelled');
    expect(after.cancelReason).toBe('timeout');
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
    const after = liveDuelReducer(animating, { type: 'FORCE_CANCELLED', reason: 'timeout' });
    expect(after.phase).toBe('animating');
  });

  it('is idempotent: a second force-cancel keeps the first reason', () => {
    const once = liveDuelReducer(initialLiveDuelState({ gameId: GameType.DICE }), {
      type: 'FORCE_CANCELLED',
      reason: 'timeout',
    });
    const twice = liveDuelReducer(once, { type: 'FORCE_CANCELLED', reason: 'emergency' });
    expect(twice.phase).toBe('cancelled');
    expect(twice.cancelReason).toBe('timeout');
  });

  it('initial state has a null cancelReason', () => {
    expect(initialLiveDuelState({ gameId: GameType.DICE }).cancelReason).toBeNull();
  });
});
