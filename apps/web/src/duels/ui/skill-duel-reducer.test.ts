import { describe, expect, it } from 'vitest';
import {
  type SkillDuelState,
  initialSkillDuelState,
  skillDuelReducer,
} from '@/duels/ui/skill-duel-reducer';
import type { DuelResult } from '@/duels/types';

const PROD_SENTINEL = '0x0000000000000000000000000000000000000000' as const;
const MOCK_OPPONENT = '0x1111111111111111111111111111111111111111' as const;
const WS_OPPONENT = '0x2222222222222222222222222222222222222222' as const;

const SAMPLE_RESULT: DuelResult = {
  outcome: 'win',
  playerResult: 'WHITE',
  opponentResult: 'BLACK',
  prizeAmount: '9.60',
  entryAmount: '5.00',
  feeAmount: '0.40',
  txHash: '',
};

describe('initialSkillDuelState', () => {
  it('MOCK: starts in playing phase with mock opponent and synthetic duelId', () => {
    const state = initialSkillDuelState({
      isMockMode: true,
      gameId: 5,
      tierId: 2,
      mockOpponentAddress: MOCK_OPPONENT,
      mockPlayerSide: 'first',
    });

    expect(state.phase).toBe('playing');
    expect(state.activeDuelId).toBe('mock-5-2');
    expect(state.playerSide).toBe('first');
    expect(state.opponentAddr).toBe(MOCK_OPPONENT);
    expect(state.duelResult).toBeNull();
  });

  it('MOCK: respects the injected mockPlayerSide (second)', () => {
    const state = initialSkillDuelState({
      isMockMode: true,
      gameId: 5,
      tierId: 1,
      mockOpponentAddress: MOCK_OPPONENT,
      mockPlayerSide: 'second',
    });
    expect(state.playerSide).toBe('second');
  });

  it('PROD with wsOpponent + wsDuelId: starts in waiting with provided values', () => {
    const state = initialSkillDuelState({
      isMockMode: false,
      wsDuelId: 'duel-abc',
      wsOpponent: WS_OPPONENT,
      prodSentinel: PROD_SENTINEL,
    });

    expect(state.phase).toBe('waiting');
    expect(state.activeDuelId).toBe('duel-abc');
    expect(state.playerSide).toBe('first');
    expect(state.opponentAddr).toBe(WS_OPPONENT);
    expect(state.duelResult).toBeNull();
  });

  it('PROD without WS payload: falls back to sentinel + empty duelId (chess:game_start will fill)', () => {
    const state = initialSkillDuelState({
      isMockMode: false,
      prodSentinel: PROD_SENTINEL,
    });

    expect(state.phase).toBe('waiting');
    expect(state.activeDuelId).toBe('');
    expect(state.opponentAddr).toBe(PROD_SENTINEL);
  });
});

describe('skillDuelReducer', () => {
  it('GAME_STARTED transitions waiting → playing and stores duelId/side/opponent', () => {
    const before = initialSkillDuelState({
      isMockMode: false,
      prodSentinel: PROD_SENTINEL,
    });

    const after = skillDuelReducer(before, {
      type: 'GAME_STARTED',
      duelId: 'duel-xyz',
      color: 'black',
      opponentAddress: WS_OPPONENT,
    });

    expect(after.phase).toBe('playing');
    expect(after.activeDuelId).toBe('duel-xyz');
    expect(after.playerSide).toBe('second');
    expect(after.opponentAddr).toBe(WS_OPPONENT);
  });

  it('GAME_STARTED maps "white" → "first" and "black" → "second"', () => {
    const before = initialSkillDuelState({
      isMockMode: false,
      prodSentinel: PROD_SENTINEL,
    });

    const whiteResult = skillDuelReducer(before, {
      type: 'GAME_STARTED',
      duelId: 'd1',
      color: 'white',
      opponentAddress: WS_OPPONENT,
    });
    expect(whiteResult.playerSide).toBe('first');

    const blackResult = skillDuelReducer(before, {
      type: 'GAME_STARTED',
      duelId: 'd2',
      color: 'black',
      opponentAddress: WS_OPPONENT,
    });
    expect(blackResult.playerSide).toBe('second');
  });

  it('GAME_STARTED is a no-op outside the waiting phase (defense-in-depth)', () => {
    const playing: SkillDuelState = {
      phase: 'playing',
      duelResult: null,
      playerSide: 'first',
      opponentAddr: WS_OPPONENT,
      activeDuelId: 'duel-already-running',
    };
    const after = skillDuelReducer(playing, {
      type: 'GAME_STARTED',
      duelId: 'stale-duelId',
      color: 'black',
      opponentAddress: WS_OPPONENT,
    });
    expect(after).toBe(playing);
  });

  it('GAME_FINISHED transitions to result and stores the duel result', () => {
    const playing: SkillDuelState = {
      phase: 'playing',
      duelResult: null,
      playerSide: 'first',
      opponentAddr: WS_OPPONENT,
      activeDuelId: 'duel-xyz',
    };

    const after = skillDuelReducer(playing, {
      type: 'GAME_FINISHED',
      duelResult: SAMPLE_RESULT,
    });

    expect(after.phase).toBe('result');
    expect(after.duelResult).toEqual(SAMPLE_RESULT);
    // Game identity preserved so ResultState can still render opponent
    expect(after.opponentAddr).toBe(WS_OPPONENT);
    expect(after.playerSide).toBe('first');
  });

  it('does not mutate the input state', () => {
    const before = initialSkillDuelState({
      isMockMode: false,
      prodSentinel: PROD_SENTINEL,
    });
    const snapshot = JSON.stringify(before);

    skillDuelReducer(before, {
      type: 'GAME_STARTED',
      duelId: 'd1',
      color: 'white',
      opponentAddress: WS_OPPONENT,
    });
    skillDuelReducer(before, { type: 'GAME_FINISHED', duelResult: SAMPLE_RESULT });

    expect(JSON.stringify(before)).toBe(snapshot);
  });

  it('unknown action returns current state by reference (default branch)', () => {
    const before = initialSkillDuelState({
      isMockMode: false,
      prodSentinel: PROD_SENTINEL,
    });
    const after = skillDuelReducer(before, {
      // @ts-expect-error testing the default branch
      type: 'UNKNOWN',
    });
    expect(after).toBe(before);
  });
});
