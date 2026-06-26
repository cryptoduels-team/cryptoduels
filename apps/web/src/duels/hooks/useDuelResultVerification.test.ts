import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, type Mock, vi } from 'vitest';
import { useWatchContractEvent } from 'wagmi';
import { useDuelResultVerification } from './useDuelResultVerification';

vi.mock('wagmi', () => ({
  useWatchContractEvent: vi.fn(),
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

function makeDuelResolvedLog(duelId: bigint, winner: `0x${string}`) {
  return {
    args: {
      duelId,
      winner,
      seed: 123456n,
      gameType: 1,
      prize: 20_000_000n,
      fee: 400_000n,
    },
  };
}

describe('useDuelResultVerification', () => {
  let capturedOnLogs: ((logs: unknown[]) => void) | undefined;

  beforeEach(() => {
    vi.clearAllMocks();
    capturedOnLogs = undefined;

    (useWatchContractEvent as Mock).mockImplementation(
      (config: { onLogs?: (logs: unknown[]) => void }) => {
        capturedOnLogs = config.onLogs;
      },
    );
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

    expect(useWatchContractEvent).toHaveBeenCalledWith(
      expect.objectContaining({ eventName: 'DuelResolved' }),
    );

    act(() => {
      result.current.markOptimistic();
    });

    expect(capturedOnLogs).toBeDefined();

    act(() => {
      // biome-ignore lint/style/noNonNullAssertion: test — capturedOnLogs set by mock in beforeEach
      capturedOnLogs!([makeDuelResolvedLog(DUEL_ID, PLAYER_A)]);
    });

    expect(result.current.state.kind).toBe('verified');
    if (result.current.state.kind === 'verified') {
      expect(result.current.state.verifiedResult).toEqual({
        winner: PLAYER_A,
        prize: 20_000_000n,
        seed: 123456n,
        gameType: 1,
      });
    }
  });

  it('transitions to mismatch when chain winner differs from WS winner', () => {
    const { result } = renderHook(() => useDuelResultVerification(DUEL_ID, PLAYER_A));

    act(() => {
      result.current.markOptimistic();
    });

    act(() => {
      // biome-ignore lint/style/noNonNullAssertion: test — capturedOnLogs set by mock in beforeEach
      capturedOnLogs!([makeDuelResolvedLog(DUEL_ID, PLAYER_B)]);
    });

    expect(result.current.state.kind).toBe('mismatch');
  });

  it('returns chain winner as source of truth on mismatch', () => {
    const { result } = renderHook(() => useDuelResultVerification(DUEL_ID, PLAYER_A));

    expect(capturedOnLogs).toBeDefined();

    act(() => {
      // biome-ignore lint/style/noNonNullAssertion: test — capturedOnLogs set by mock in beforeEach
      capturedOnLogs!([makeDuelResolvedLog(DUEL_ID, PLAYER_B)]);
    });

    expect(result.current.state.kind).toBe('mismatch');
    if (result.current.state.kind === 'mismatch') {
      // The verifiedResult must contain the chain winner, NOT the WS winner
      expect(result.current.state.verifiedResult.winner).toBe(PLAYER_B);
      expect(result.current.state.verifiedResult.winner).not.toBe(PLAYER_A);
    }
  });

  it('markOptimistic is monotonic — does not regress from terminal state', () => {
    const { result } = renderHook(() => useDuelResultVerification(DUEL_ID, PLAYER_A));

    act(() => {
      // biome-ignore lint/style/noNonNullAssertion: test — capturedOnLogs set by mock in beforeEach
      capturedOnLogs!([makeDuelResolvedLog(DUEL_ID, PLAYER_A)]);
    });

    expect(result.current.state.kind).toBe('verified');

    act(() => {
      result.current.markOptimistic();
    });

    // Terminal state is absorbing — markOptimistic does not regress to 'optimistic'
    expect(result.current.state.kind).toBe('verified');
  });

  it('onLogs replay does not downgrade mismatch back to verified', () => {
    const { result } = renderHook(() => useDuelResultVerification(DUEL_ID, PLAYER_A));

    // First batch: chain disagrees → mismatch
    act(() => {
      // biome-ignore lint/style/noNonNullAssertion: test — capturedOnLogs set by mock in beforeEach
      capturedOnLogs!([makeDuelResolvedLog(DUEL_ID, PLAYER_B)]);
    });
    expect(result.current.state.kind).toBe('mismatch');

    // Replay (e.g. websocket reconnect) with a benign matching log — must NOT downgrade
    act(() => {
      // biome-ignore lint/style/noNonNullAssertion: test — capturedOnLogs set by mock in beforeEach
      capturedOnLogs!([makeDuelResolvedLog(DUEL_ID, PLAYER_A)]);
    });

    expect(result.current.state.kind).toBe('mismatch');
    if (result.current.state.kind === 'mismatch') {
      // The chain truth is still the original disagreement
      expect(result.current.state.verifiedResult.winner).toBe(PLAYER_B);
    }
  });

  it('partial-decode does not freeze state machine — subsequent valid log still resolves', () => {
    const { result } = renderHook(() => useDuelResultVerification(DUEL_ID, PLAYER_A));

    // First: partial decode → no state change
    act(() => {
      // biome-ignore lint/style/noNonNullAssertion: test — capturedOnLogs set by mock in beforeEach
      capturedOnLogs!([
        {
          args: {
            duelId: DUEL_ID,
            // winner missing → partial decode
            seed: 1n,
            gameType: 1,
            prize: 10n,
          },
        },
      ]);
    });

    expect(result.current.state.kind).toBe('pending');

    // Second: valid mismatch → must reach mismatch
    act(() => {
      // biome-ignore lint/style/noNonNullAssertion: test — capturedOnLogs set by mock in beforeEach
      capturedOnLogs!([makeDuelResolvedLog(DUEL_ID, PLAYER_B)]);
    });

    expect(result.current.state.kind).toBe('mismatch');
  });

  // R2 FN-R2-02 (paired): markOptimistic discriminator — the original
  // monotonic test only proved markOptimistic does not regress FROM verified.
  // This test proves the monotonic guard does not BLOCK forward progress
  // pending → optimistic → verified.
  it('markOptimistic permits subsequent verified transition', () => {
    const { result } = renderHook(() => useDuelResultVerification(DUEL_ID, PLAYER_A));

    act(() => {
      result.current.markOptimistic();
    });
    expect(result.current.state.kind).toBe('optimistic');

    act(() => {
      // biome-ignore lint/style/noNonNullAssertion: test — capturedOnLogs set by mock in beforeEach
      capturedOnLogs!([makeDuelResolvedLog(DUEL_ID, PLAYER_A)]);
    });

    expect(result.current.state.kind).toBe('verified');
  });

  // R3-01 cross-model: changing `duelId` mid-session must reset the state
  // machine. Without the useEffect reset, terminalRef stays true and the new
  // duel's chain events are silently blocked → UI freezes in stale state.
  it('changing duelId resets state machine (R3-01 fund-safety)', () => {
    const FIRST_DUEL = 42n;
    const SECOND_DUEL = 99n;

    const { result, rerender } = renderHook(
      ({ duelId }: { duelId: bigint }) => useDuelResultVerification(duelId, PLAYER_A),
      { initialProps: { duelId: FIRST_DUEL } },
    );

    // First duel reaches verified terminal
    act(() => {
      // biome-ignore lint/style/noNonNullAssertion: test — capturedOnLogs set by mock in beforeEach
      capturedOnLogs!([makeDuelResolvedLog(FIRST_DUEL, PLAYER_A)]);
    });
    expect(result.current.state.kind).toBe('verified');

    // Switch to second duel — state machine MUST reset
    rerender({ duelId: SECOND_DUEL });
    expect(result.current.state.kind).toBe('pending');

    // Second duel must accept chain events normally.
    act(() => {
      // biome-ignore lint/style/noNonNullAssertion: test — capturedOnLogs set by mock in beforeEach
      capturedOnLogs!([makeDuelResolvedLog(SECOND_DUEL, PLAYER_B)]);
    });
    expect(result.current.state.kind).toBe('mismatch');
    if (result.current.state.kind === 'mismatch') {
      expect(result.current.state.verifiedResult.winner).toBe(PLAYER_B);
    }
  });
});