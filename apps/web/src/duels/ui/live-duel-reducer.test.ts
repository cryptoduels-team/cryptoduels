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
  it('COIN_FLIP starts in choosing phase with all results null', () => {
    const state = initialLiveDuelState({ gameId: GameType.COIN_FLIP });
    expect(state.phase).toBe('choosing');
    expect(state.result).toBeNull();
    expect(state.gameResult).toBeNull();
    expect(state.playerChoice).toBeNull();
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
    };
    const after = liveDuelReducer(stale, {
      type: 'RESOLVED_NO_ANIMATION',
      result: SAMPLE_DUEL_RESULT,
    });

    expect(after.phase).toBe('result');
    expect(after.result).toEqual(SAMPLE_DUEL_RESULT);
    expect(after.gameResult).toBeNull();
  });

  it('ANIMATION_COMPLETED transitions from animating to result', () => {
    const animating: LiveDuelState = {
      phase: 'animating',
      result: SAMPLE_DUEL_RESULT,
      gameResult: SAMPLE_GAME_RESULT,
      playerChoice: 'CARA',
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
