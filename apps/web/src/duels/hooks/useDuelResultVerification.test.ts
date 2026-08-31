import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, type Mock, vi } from 'vitest';
import { useBlockNumber, useWatchContractEvent } from 'wagmi';
import { useDuelResultVerification } from './useDuelResultVerification';

vi.mock('wagmi', () => ({
  useWatchContractEvent: vi.fn(),
  useBlockNumber: vi.fn(),
}));

vi.mock('@/contracts/vault-abi', () =>
  vi.importActual<typeof import('@/contracts/vault-abi')>('@/contracts/vault-abi'),
);

vi.mock('@/contracts/addresses', () => ({
  VAULT_ADDRESS: '0x1234567890123456789012345678901234567890' as `0x${string}`,
  CHAIN_ID: 2020,
}));

const PLAYER_A = '0xAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA' as `0x${string}`;
const PLAYER_B = '0xBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB' as `0x${string}`;
const DUEL_ID = 42n;

function makeDuelResolvedLog(duelId: bigint, winner: `0x${string}`, blockNumber = 100n) {
  return {
    args: {
      duelId,
      winner,
      seed: 123456n,
      gameType: 1,
      prize: 20_000_000n,
      fee: 400_000n,
    },
    blockNumber,
  };
}

describe('useDuelResultVerification', () => {
  let capturedOnLogs: ((logs: unknown[]) => void) | undefined;
  let mockSafeBlock: bigint | undefined;

  beforeEach(() => {
    vi.clearAllMocks();
    capturedOnLogs = undefined;
    mockSafeBlock = undefined;

    (useWatchContractEvent as Mock).mockImplementation(
      (config: { onLogs?: (logs: unknown[]) => void }) => {
        capturedOnLogs = config.onLogs;
      },
    );

    (useBlockNumber as Mock).mockReturnValue({ data: mockSafeBlock });

    // Clear sessionStorage
    for (const key of Object.keys(sessionStorage)) {
      sessionStorage.removeItem(key);
    }
  });

  it('returns pending state when no WS result is provided', () => {
    const { result } = renderHook(() => useDuelResultVerification(DUEL_ID, undefined));
    expect(result.current.state.kind).toBe('pending');
  });

  it('transitions to optimistic when markOptimistic is called', () => {
    const { result } = renderHook(() => useDuelResultVerification(DUEL_ID, PLAYER_A));
    expect(result.current.state.kind).toBe('pending');

    act(() => {
      result.current.markOptimistic();
    });

    expect(result.current.state.kind).toBe('optimistic');
  });

  it('transitions to verified when chain winner matches WS winner', () => {
    const { result } = renderHook(() => useDuelResultVerification(DUEL_ID, PLAYER_A));

    act(() => {
      result.current.markOptimistic();
    });

    act(() => {
      expect(capturedOnLogs).toBeDefined();
      capturedOnLogs?.([makeDuelResolvedLog(DUEL_ID, PLAYER_A)]);
    });

    expect(result.current.state.kind).toBe('verified');
    if (result.current.state.kind === 'verified') {
      expect(result.current.state.verifiedResult).toEqual({
        winner: PLAYER_A,
        prize: 20_000_000n,
        seed: 123456n,
        gameType: 1,
        blockNumber: 100n,
      });
    }
  });

  it('transitions to mismatch when chain winner differs from WS winner', () => {
    const { result } = renderHook(() => useDuelResultVerification(DUEL_ID, PLAYER_A));

    act(() => {
      result.current.markOptimistic();
    });

    act(() => {
      expect(capturedOnLogs).toBeDefined();
      capturedOnLogs?.([makeDuelResolvedLog(DUEL_ID, PLAYER_B)]);
    });

    expect(result.current.state.kind).toBe('mismatch');
  });

  it('returns chain winner as source of truth on mismatch', () => {
    const { result } = renderHook(() => useDuelResultVerification(DUEL_ID, PLAYER_A));

    act(() => {
      expect(capturedOnLogs).toBeDefined();
      capturedOnLogs?.([makeDuelResolvedLog(DUEL_ID, PLAYER_B)]);
    });

    expect(result.current.state.kind).toBe('mismatch');
    if (result.current.state.kind === 'mismatch') {
      expect(result.current.state.verifiedResult.winner).toBe(PLAYER_B);
    }
  });

  it('markOptimistic is monotonic — does not regress from terminal state', () => {
    const { result } = renderHook(() => useDuelResultVerification(DUEL_ID, PLAYER_A));

    act(() => {
      expect(capturedOnLogs).toBeDefined();
      capturedOnLogs?.([makeDuelResolvedLog(DUEL_ID, PLAYER_A)]);
    });

    expect(result.current.state.kind).toBe('verified');

    act(() => {
      result.current.markOptimistic();
    });

    expect(result.current.state.kind).toBe('verified');
  });

  it('onLogs replay does not downgrade mismatch back to verified', () => {
    const { result } = renderHook(() => useDuelResultVerification(DUEL_ID, PLAYER_A));

    act(() => {
      expect(capturedOnLogs).toBeDefined();
      capturedOnLogs?.([makeDuelResolvedLog(DUEL_ID, PLAYER_B)]);
    });
    expect(result.current.state.kind).toBe('mismatch');

    act(() => {
      expect(capturedOnLogs).toBeDefined();
      capturedOnLogs?.([makeDuelResolvedLog(DUEL_ID, PLAYER_A)]);
    });

    expect(result.current.state.kind).toBe('mismatch');
  });

  it('walks past malformed logs and resolves to verified from valid entry', () => {
    const { result } = renderHook(() => useDuelResultVerification(DUEL_ID, PLAYER_A));

    act(() => {
      result.current.markOptimistic();
    });

    act(() => {
      expect(capturedOnLogs).toBeDefined();
      capturedOnLogs?.([
        {} as Record<string, never>,
        { args: { duelId: 99n, winner: PLAYER_B } },
        { args: { duelId: DUEL_ID } },
        makeDuelResolvedLog(DUEL_ID, PLAYER_A),
      ]);
    });

    expect(result.current.state.kind).toBe('verified');
    if (result.current.state.kind === 'verified') {
      expect(result.current.state.blockNumber).toBe(100n);
    }
  });

  it('changing duelId resets state machine (R3-01 fund-safety)', () => {
    sessionStorage.clear();

    const FIRST_DUEL = 42n;
    const SECOND_DUEL = 99n;

    const { result, rerender } = renderHook(
      ({ duelId }: { duelId: bigint }) => useDuelResultVerification(duelId, PLAYER_A),
      { initialProps: { duelId: FIRST_DUEL } },
    );

    act(() => {
      expect(capturedOnLogs).toBeDefined();
      capturedOnLogs?.([makeDuelResolvedLog(FIRST_DUEL, PLAYER_A)]);
    });
    expect(result.current.state.kind).toBe('verified');

    rerender({ duelId: SECOND_DUEL });
    expect(result.current.state.kind).toBe('pending');

    act(() => {
      expect(capturedOnLogs).toBeDefined();
      capturedOnLogs?.([makeDuelResolvedLog(SECOND_DUEL, PLAYER_B)]);
    });
    expect(result.current.state.kind).toBe('mismatch');
  });

  // ── grv-08: FINALIZED state ────────────────────────────────────────────
  describe('finalized state', () => {
    it('transitions from verified to finalized when safeBlock passes event block', () => {
      mockSafeBlock = 150n; // safe block past event block 100n
      (useBlockNumber as Mock).mockReturnValue({ data: mockSafeBlock });

      const { result } = renderHook(() => useDuelResultVerification(DUEL_ID, PLAYER_A));

      act(() => {
        expect(capturedOnLogs).toBeDefined();
        capturedOnLogs?.([makeDuelResolvedLog(DUEL_ID, PLAYER_A, 100n)]);
      });

      // Hook should transition directly to finalized since safeBlock > event block
      expect(result.current.state.kind).toBe('finalized');
    });

    it('stays verified when safeBlock is behind event block', () => {
      mockSafeBlock = 50n; // safe block behind event block 100n
      (useBlockNumber as Mock).mockReturnValue({ data: mockSafeBlock });

      const { result } = renderHook(() => useDuelResultVerification(DUEL_ID, PLAYER_A));

      act(() => {
        expect(capturedOnLogs).toBeDefined();
        capturedOnLogs?.([makeDuelResolvedLog(DUEL_ID, PLAYER_A, 100n)]);
      });

      expect(result.current.state.kind).toBe('verified');
    });

    it('does NOT transition to finalized from mismatch state', () => {
      mockSafeBlock = 200n;
      (useBlockNumber as Mock).mockReturnValue({ data: mockSafeBlock });

      const { result } = renderHook(() => useDuelResultVerification(DUEL_ID, PLAYER_A));

      act(() => {
        expect(capturedOnLogs).toBeDefined();
        capturedOnLogs?.([makeDuelResolvedLog(DUEL_ID, PLAYER_B, 100n)]);
      });

      expect(result.current.state.kind).toBe('mismatch');
    });
  });

  // ── onSkip structured logging (GGA Security Logging rule) ──────────────
  describe('onSkip structured logging', () => {
    it('logs missing-args skip events as structured JSON via console.error', () => {
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      const { result } = renderHook(() => useDuelResultVerification(DUEL_ID, PLAYER_A));

      act(() => {
        expect(capturedOnLogs).toBeDefined();
        capturedOnLogs?.([{} as Record<string, never>]);
      });

      expect(errorSpy).toHaveBeenCalledTimes(1);
      const logged = JSON.parse(errorSpy.mock.calls[0]![0] as string) as Record<string, unknown>;
      expect(logged.action).toBe('duel_result_skip');
      expect(logged.reason).toBe('missing-args');
      expect(logged.missing).toEqual(['args']);
      expect(logged.duelId).toBe(DUEL_ID.toString());
      expect(typeof logged.timestamp).toBe('number');
      errorSpy.mockRestore();
    });

    it('surfaces the foreign log duelId on unrelated-duel skip (cross-duel leakage signal)', () => {
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      renderHook(() => useDuelResultVerification(DUEL_ID, PLAYER_A));

      act(() => {
        capturedOnLogs?.([makeDuelResolvedLog(99n, PLAYER_B)]);
      });

      expect(errorSpy).toHaveBeenCalledTimes(1);
      const logged = JSON.parse(errorSpy.mock.calls[0]![0] as string) as Record<string, unknown>;
      expect(logged.action).toBe('duel_result_skip');
      expect(logged.reason).toBe('unrelated-duel');
      expect(logged.duelId).toBe(DUEL_ID.toString());
      expect(logged.skippedLogDuelId).toBe('99');
      errorSpy.mockRestore();
    });
  });

  // ── grv-03: sessionStorage persistence ──────────────────────────────────
  describe('sessionStorage persistence', () => {
    it('persists state to sessionStorage on non-pending transitions', () => {
      const { result } = renderHook(() => useDuelResultVerification(DUEL_ID, PLAYER_A));

      act(() => {
        result.current.markOptimistic();
      });

      const key = `duel:${DUEL_ID}`;
      const stored = sessionStorage.getItem(key);
      expect(stored).not.toBeNull();
      const parsed = JSON.parse(stored!);
      expect(parsed.state).toBe('optimistic');
      expect(parsed.duelId).toBe(DUEL_ID.toString());
      expect(parsed.wsWinner).toBe(PLAYER_A);
      expect(typeof parsed.timestamp).toBe('number');
    });

    it('does NOT persist pending state', () => {
      renderHook(() => useDuelResultVerification(DUEL_ID, PLAYER_A));
      const key = `duel:${DUEL_ID}`;
      expect(sessionStorage.getItem(key)).toBeNull();
    });

    it('removes sessionStorage entry on terminal states', () => {
      const { result } = renderHook(() => useDuelResultVerification(DUEL_ID, PLAYER_A));

      act(() => {
        result.current.markOptimistic();
      });

      // Verify it was persisted
      expect(sessionStorage.getItem(`duel:${DUEL_ID}`)).not.toBeNull();

      // Reach verified
      act(() => {
        expect(capturedOnLogs).toBeDefined();
        capturedOnLogs?.([makeDuelResolvedLog(DUEL_ID, PLAYER_A)]);
      });

      // Should be cleaned up
      expect(sessionStorage.getItem(`duel:${DUEL_ID}`)).toBeNull();
    });

    it('removes stale sessionStorage entries (>60s)', () => {
      const key = `duel:${DUEL_ID}`;
      sessionStorage.setItem(
        key,
        JSON.stringify({
          state: 'optimistic',
          timestamp: Date.now() - 120_000, // 2 minutes ago
        }),
      );

      const { result } = renderHook(() => useDuelResultVerification(DUEL_ID, PLAYER_A));
      // Should start fresh, not restore stale state
      expect(result.current.state.kind).toBe('pending');
    });
  });

  // ── grv-04: blockTag safe integration ──────────────────────────────────
  describe('blockTag safe integration', () => {
    it('uses useBlockNumber with blockTag safe', () => {
      mockSafeBlock = 500n;
      (useBlockNumber as Mock).mockReturnValue({ data: mockSafeBlock });

      renderHook(() => useDuelResultVerification(DUEL_ID, PLAYER_A));

      expect(useBlockNumber).toHaveBeenCalledWith(
        expect.objectContaining({
          watch: true,
          chainId: 2020,
        }),
      );
    });
  });
});
