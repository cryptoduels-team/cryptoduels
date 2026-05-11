/**
 * PR-9: Tests for useMockDuelMachine — duel state machine extracted from
 * DuelContent.tsx's monolithic MockDuelContent function.
 *
 * The hook owns: phase + result + gameResult + isChooser + the resolveDuel
 * timer + every handler. The host component owns: routing, search params,
 * wallet, wake lock.
 *
 * Tests pin down the public contract: initial phase per gameId, timer-driven
 * auto-resolution for non-coin-flip games, choice → resolve → animation flow,
 * fallback when plugin/import fails, and unmount safety.
 */

import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RESOLVE_DURATION_MS } from '@/duels/data/duel-constants';
import type { GamePlugin, GameResult } from '@/games/types';
import { useMockDuelMachine } from './useMockDuelMachine';

// Deterministic chooser: cryptoRandomByte → 0 → 0 % 2 === 0 → isChooser=true.
// Each test that needs the opposite path overrides the return value.
vi.mock('@/shared/lib/random', () => ({
  cryptoRandomByte: vi.fn(() => 0),
}));

vi.mock('@/duels/data/mock-duel', () => ({
  generateMockSeed: vi.fn(() => 1234567890n),
  generateMockResultFromSeed: vi.fn(
    (_seed: bigint, resolved: GameResult | null, gameId: number, _tierId: number) => ({
      outcome: resolved && resolved.winnerId === '0xPLAYER' ? 'win' : 'lose',
      playerResult: resolved?.winnerDisplay ?? '?',
      opponentResult: resolved?.loserDisplay ?? '?',
      prizeAmount: '9.60',
      entryAmount: '5.00',
      feeAmount: '0.40',
      txHash: `0x${gameId.toString().padStart(64, '0')}`,
    }),
  ),
}));

const PLAYER: `0x${string}` = '0xPLAYER';

type VrfPlugin = Extract<GamePlugin, { resolutionMode: 'vrf' }>;

function makeVrfPlugin(interpretResult: VrfPlugin['interpretResult']): GamePlugin {
  return {
    id: 1,
    name: 'Dice',
    description: 'Dice duel',
    icon: 'GameController',
    resolutionMode: 'vrf',
    Animation: () => null,
    interpretResult,
  };
}

describe('useMockDuelMachine', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.clearAllMocks();
  });

  describe('initial phase', () => {
    it('coin flip (gameId=0) starts in "choosing" when isChooser=true', async () => {
      const { cryptoRandomByte } = await import('@/shared/lib/random');
      vi.mocked(cryptoRandomByte).mockReturnValueOnce(0); // even → chooser

      const { result } = renderHook(() =>
        useMockDuelMachine({
          gameId: 0,
          tierId: 1,
          playerAddress: PLAYER,
          gamePlugin: undefined,
          tierAmount: '5.00',
        }),
      );

      expect(result.current.phase).toBe('choosing');
      expect(result.current.isChooser).toBe(true);
    });

    it('coin flip (gameId=0) with non-chooser auto-schedules resolve', async () => {
      const { cryptoRandomByte } = await import('@/shared/lib/random');
      vi.mocked(cryptoRandomByte).mockReturnValueOnce(1); // odd → non-chooser

      const { result } = renderHook(() =>
        useMockDuelMachine({
          gameId: 0,
          tierId: 1,
          playerAddress: PLAYER,
          gamePlugin: undefined,
          tierAmount: '5.00',
        }),
      );

      expect(result.current.isChooser).toBe(false);
      expect(result.current.phase).toBe('resolving');
    });

    it('non-coin-flip games start in "resolving"', () => {
      const { result } = renderHook(() =>
        useMockDuelMachine({
          gameId: 1,
          tierId: 2,
          playerAddress: PLAYER,
          gamePlugin: undefined,
          tierAmount: '10.00',
        }),
      );

      expect(result.current.phase).toBe('resolving');
    });
  });

  describe('VRF plugin flow', () => {
    it('coin flip: handleChoice → resolving → animating after RESOLVE_DURATION_MS', async () => {
      const interpretResult = vi.fn(
        (): GameResult => ({
          winnerId: PLAYER,
          loserId: '0xOPPONENT',
          winnerDisplay: 'CARA',
          loserDisplay: 'CRUZ',
          isTie: false,
        }),
      );
      const plugin = makeVrfPlugin(interpretResult);

      const { result } = renderHook(() =>
        useMockDuelMachine({
          gameId: 0,
          tierId: 1,
          playerAddress: PLAYER,
          gamePlugin: plugin,
          tierAmount: '5.00',
        }),
      );

      act(() => {
        result.current.handleChoice('CARA');
      });
      expect(result.current.phase).toBe('resolving');

      await act(async () => {
        vi.advanceTimersByTime(RESOLVE_DURATION_MS);
        await vi.runAllTimersAsync();
      });

      expect(interpretResult).toHaveBeenCalledTimes(1);
      expect(result.current.phase).toBe('animating');
      expect(result.current.gameResult).not.toBeNull();
      expect(result.current.gameResult?.winnerId).toBe(PLAYER);
    });

    it('non-coin-flip: auto-resolves on mount to "animating" with a VRF plugin', async () => {
      const plugin = makeVrfPlugin(() => ({
        winnerId: '0xOPPONENT',
        loserId: PLAYER,
        winnerDisplay: '6',
        loserDisplay: '3',
        isTie: false,
      }));

      const { result } = renderHook(() =>
        useMockDuelMachine({
          gameId: 1,
          tierId: 2,
          playerAddress: PLAYER,
          gamePlugin: plugin,
          tierAmount: '10.00',
        }),
      );

      await act(async () => {
        vi.advanceTimersByTime(RESOLVE_DURATION_MS);
        await vi.runAllTimersAsync();
      });

      expect(result.current.phase).toBe('animating');
      expect(result.current.gameResult).not.toBeNull();
    });

    it('handleAnimationComplete transitions to "result"', async () => {
      const plugin = makeVrfPlugin(() => ({
        winnerId: PLAYER,
        loserId: '0xOPPONENT',
        winnerDisplay: 'CARA',
        loserDisplay: 'CRUZ',
        isTie: false,
      }));

      const { result } = renderHook(() =>
        useMockDuelMachine({
          gameId: 0,
          tierId: 1,
          playerAddress: PLAYER,
          gamePlugin: plugin,
          tierAmount: '5.00',
        }),
      );

      act(() => {
        result.current.handleChoice('CARA');
      });

      await act(async () => {
        vi.advanceTimersByTime(RESOLVE_DURATION_MS);
        await vi.runAllTimersAsync();
      });

      act(() => {
        result.current.handleAnimationComplete();
      });

      expect(result.current.phase).toBe('result');
    });
  });

  describe('fallback paths', () => {
    it('falls back to "result" when no plugin is available', async () => {
      const { result } = renderHook(() =>
        useMockDuelMachine({
          gameId: 1,
          tierId: 2,
          playerAddress: PLAYER,
          gamePlugin: undefined,
          tierAmount: '10.00',
        }),
      );

      await act(async () => {
        vi.advanceTimersByTime(RESOLVE_DURATION_MS);
        await vi.runAllTimersAsync();
      });

      expect(result.current.phase).toBe('result');
      expect(result.current.gameResult).toBeNull();
    });

    it('falls back to "result" when interpretResult throws', async () => {
      const plugin = makeVrfPlugin(() => {
        throw new Error('boom');
      });

      const { result } = renderHook(() =>
        useMockDuelMachine({
          gameId: 1,
          tierId: 2,
          playerAddress: PLAYER,
          gamePlugin: plugin,
          tierAmount: '10.00',
        }),
      );

      const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);

      await act(async () => {
        vi.advanceTimersByTime(RESOLVE_DURATION_MS);
        await vi.runAllTimersAsync();
      });

      expect(result.current.phase).toBe('result');
      expect(result.current.result?.outcome).toBe('lose');
      expect(result.current.result?.entryAmount).toBe('10.00');

      consoleSpy.mockRestore();
    });
  });

  describe('choice timeout', () => {
    it('handleChoiceTimeout transitions to resolving and resolves with assigned choice', async () => {
      const plugin = makeVrfPlugin(() => ({
        winnerId: PLAYER,
        loserId: '0xOPPONENT',
        winnerDisplay: 'CARA',
        loserDisplay: 'CRUZ',
        isTie: false,
      }));

      const { result } = renderHook(() =>
        useMockDuelMachine({
          gameId: 0,
          tierId: 1,
          playerAddress: PLAYER,
          gamePlugin: plugin,
          tierAmount: '5.00',
        }),
      );

      act(() => {
        result.current.handleChoiceTimeout();
      });
      expect(result.current.phase).toBe('resolving');

      await act(async () => {
        vi.advanceTimersByTime(RESOLVE_DURATION_MS);
        await vi.runAllTimersAsync();
      });

      expect(result.current.phase).toBe('animating');
    });
  });

  describe('lifetime safety', () => {
    it('unmount before resolution does not fire any setState (no warnings)', async () => {
      const plugin = makeVrfPlugin(() => ({
        winnerId: PLAYER,
        loserId: '0xOPPONENT',
        winnerDisplay: '6',
        loserDisplay: '3',
        isTie: false,
      }));

      const { unmount } = renderHook(() =>
        useMockDuelMachine({
          gameId: 1,
          tierId: 2,
          playerAddress: PLAYER,
          gamePlugin: plugin,
          tierAmount: '10.00',
        }),
      );

      const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);

      act(() => {
        vi.advanceTimersByTime(1000);
      });

      unmount();

      await act(async () => {
        vi.advanceTimersByTime(60_000);
        await vi.runAllTimersAsync();
      });

      // React would emit a warning if a setState happened post-unmount.
      const reactWarnings = consoleErrorSpy.mock.calls.filter(([msg]) =>
        typeof msg === 'string' ? msg.includes("Can't perform a React state update") : false,
      );
      expect(reactWarnings).toHaveLength(0);

      consoleErrorSpy.mockRestore();
    });
  });
});
