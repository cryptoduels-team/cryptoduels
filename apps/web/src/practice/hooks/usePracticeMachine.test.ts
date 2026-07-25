/**
 * usePracticeMachine.test.ts — hook smoke tests + seed delegation verification.
 *
 * The hook is a thin useReducer wrapper. Core logic lives in practiceReducer.
 * These tests verify the hook exposes the right interface and initial state,
 * and that cryptoRandomByte is called in the hook (not the reducer) so the
 * reducer stays pure.
 *
 * AC#1: Phase transitions accessible via returned dispatch actions.
 * AC#5: No wallet/wagmi/WS involved.
 *
 * H1 verification: the hook calls cryptoRandomByte 4× when resolveInstantGame()
 * is invoked, building the seed before dispatching to the pure reducer.
 */

import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

type CryptoRandomByteFn = () => number;
const { cryptoRandomByteSpy } = vi.hoisted(() => ({
  cryptoRandomByteSpy: vi.fn<CryptoRandomByteFn>(),
}));

vi.mock('@/shared/lib/random', () => ({
  cryptoRandomByte: cryptoRandomByteSpy,
  cryptoRandomInt: vi.fn(),
  cryptoRandomFloat: vi.fn(),
  cryptoRandomSignedFloat: vi.fn(),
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
      result.current.actions.gameOver({
        outcome: 'draw',
        playerResult: '50',
        opponentResult: '50',
      });
    });
    expect(result.current.state.phase).toBe('result');
  });

  it('UPM.4 — restart from result returns to choosing', () => {
    const { result } = renderHook(() => usePracticeMachine());
    act(() => result.current.actions.selectGame('coin-flip'));
    act(() =>
      result.current.actions.gameOver({
        outcome: 'win',
        playerResult: 'CARA',
        opponentResult: 'CRUZ',
      }),
    );
    expect(result.current.state.phase).toBe('result');
    act(() => result.current.actions.restart());
    expect(result.current.state.phase).toBe('choosing');
  });

  it('UPM.5 — resolveInstantGame is exposed for instant games', () => {
    const { result } = renderHook(() => usePracticeMachine());
    expect(typeof result.current.actions.resolveInstantGame).toBe('function');
  });

  it('UPM.6 — resolveInstantGame calls cryptoRandomByte exactly 4 times (seed built in hook)', () => {
    // This verifies H1: entropy lives in the hook, not the reducer.
    // The hook calls cryptoRandomByte 4× to build a 32-bit bigint seed.
    cryptoRandomByteSpy.mockReset();
    cryptoRandomByteSpy.mockReturnValue(0); // always returns 0

    const { result } = renderHook(() => usePracticeMachine());

    // Move to playing with an instant game
    act(() => result.current.actions.selectGame('coin-flip'));
    expect(result.current.state.phase).toBe('playing');

    const callsBefore = cryptoRandomByteSpy.mock.calls.length;

    act(() => result.current.actions.resolveInstantGame());

    const callsAfter = cryptoRandomByteSpy.mock.calls.length;
    expect(callsAfter - callsBefore).toBe(4);
  });

  it('UPM.7 — resolveInstantGame with bytes [0,0,0,0] produces coin-flip win (seed=0n)', () => {
    // Seed 0n = even → CARA wins → player wins
    cryptoRandomByteSpy.mockReset();
    cryptoRandomByteSpy.mockReturnValue(0);

    const { result } = renderHook(() => usePracticeMachine());

    act(() => result.current.actions.selectGame('coin-flip'));
    act(() => result.current.actions.resolveInstantGame());

    expect(result.current.state.phase).toBe('result');
    if (result.current.state.phase === 'result') {
      expect(result.current.state.result.outcome).toBe('win');
      expect(result.current.state.result.playerResult).toBe('CARA');
    }
  });

  it('UPM.8 — actions reference is referentially stable across re-renders (invariant)', () => {
    // Why this matters: consumers list `actions.<method>` in useEffect deps.
    // If the actions object identity changes per render, those effects re-fire
    // on every parent render, causing infinite render loops or dropped state.
    // Three biome-ignore suppressions in PracticeContent.tsx existed precisely
    // because actions was being recreated on every render. Stabilising the
    // reference here removes the need for those suppressions and keeps consumer
    // effects honest about their dependencies.
    const { result, rerender } = renderHook(() => usePracticeMachine());

    const actionsOnFirstRender = result.current.actions;
    rerender();
    const actionsOnSecondRender = result.current.actions;
    rerender();
    const actionsOnThirdRender = result.current.actions;

    expect(actionsOnSecondRender).toBe(actionsOnFirstRender);
    expect(actionsOnThirdRender).toBe(actionsOnFirstRender);
  });

  it('UPM.9 — individual action callbacks are referentially stable across re-renders', () => {
    // Defensive: even if `actions` object becomes stable, a future refactor
    // could rebuild the inner callbacks. Pin each callback identity so the
    // contract is explicit at the method level.
    const { result, rerender } = renderHook(() => usePracticeMachine());

    const { selectGame, resolveInstantGame, gameOver, restart } = result.current.actions;
    rerender();

    expect(result.current.actions.selectGame).toBe(selectGame);
    expect(result.current.actions.resolveInstantGame).toBe(resolveInstantGame);
    expect(result.current.actions.gameOver).toBe(gameOver);
    expect(result.current.actions.restart).toBe(restart);
  });
});
