/**
 * usePracticeMachine.test.ts — hook smoke tests.
 *
 * The hook is a thin useReducer wrapper. Core logic lives in practiceReducer.
 * These tests verify the hook exposes the right interface and initial state.
 *
 * AC#1: Phase transitions accessible via returned dispatch actions.
 * AC#5: No wallet/wagmi/WS involved.
 *
 * RED phase: hooks/usePracticeMachine.ts does not exist yet.
 */

import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/shared/lib/random', () => ({
  cryptoRandomByte: vi.fn().mockReturnValue(0),
  cryptoRandomInt: vi.fn().mockReturnValue(0),
  cryptoRandomFloat: vi.fn().mockReturnValue(0),
  cryptoRandomSignedFloat: vi.fn().mockReturnValue(0),
}));

import { usePracticeMachine } from './usePracticeMachine';

describe('usePracticeMachine', () => {
  it('UPM.1 — initial phase is choosing', () => {
    const { result } = renderHook(() => usePracticeMachine());
    expect(result.current.state.phase).toBe('choosing');
  });

  it('UPM.2 — selectGame transitions to playing', () => {
    const { result } = renderHook(() => usePracticeMachine());
    act(() => {
      result.current.actions.selectGame('dice');
    });
    expect(result.current.state.phase).toBe('playing');
    if (result.current.state.phase === 'playing') {
      expect(result.current.state.gameId).toBe('dice');
    }
  });

  it('UPM.3 — gameOver transitions to result', () => {
    const { result } = renderHook(() => usePracticeMachine());
    act(() => {
      result.current.actions.selectGame('higher-lower');
    });
    act(() => {
      result.current.actions.gameOver({ outcome: 'draw', playerResult: '50', opponentResult: '50' });
    });
    expect(result.current.state.phase).toBe('result');
  });

  it('UPM.4 — restart from result returns to choosing', () => {
    const { result } = renderHook(() => usePracticeMachine());
    act(() => result.current.actions.selectGame('coin-flip'));
    act(() =>
      result.current.actions.gameOver({ outcome: 'win', playerResult: 'CARA', opponentResult: 'CRUZ' }),
    );
    expect(result.current.state.phase).toBe('result');
    act(() => result.current.actions.restart());
    expect(result.current.state.phase).toBe('choosing');
  });

  it('UPM.5 — resolveInstantGame is exposed for instant games', () => {
    const { result } = renderHook(() => usePracticeMachine());
    expect(typeof result.current.actions.resolveInstantGame).toBe('function');
  });
});
