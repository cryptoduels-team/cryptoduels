import * as Sentry from '@sentry/nextjs';
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, type Mock, vi } from 'vitest';
import { useWatchContractEvent } from 'wagmi';
import { useDuelResultVerification } from './useDuelResultVerification';

vi.mock('wagmi', () => ({
  useWatchContractEvent: vi.fn(),
}));

vi.mock('@sentry/nextjs', () => ({
  captureMessage: vi.fn(),
}));

vi.mock('@/contracts/vault-abi', async () => {
  const actual =
    await vi.importActual<typeof import('@/contracts/vault-abi')>('@/contracts/vault-abi');
  return actual;
});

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

    (useWatchContractEvent as Mock).mockImplementation((config: { onLogs?: (logs: unknown[]) => void }) => {
      capturedOnLogs = config.onLogs;
    });
  });

  it('returns pending state when no WS result is provided', () => {
    const { result } = renderHook(() => useDuelResultVerification(DUEL_ID, undefined));

    expect(result.current.state).toBe('pending');
    expect(result.current.verifiedResult).toBeNull();
  });

  it('transitions to optimistic when markOptimistic is called', () => {
    const { result } = renderHook(() => useDuelResultVerification(DUEL_ID, PLAYER_A));

    expect(result.current.state).toBe('pending');

    act(() => {
      result.current.markOptimistic();
    });

    expect(result.current.state).toBe('optimistic');
    expect(result.current.verifiedResult).toBeNull();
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

    expect(result.current.state).toBe('verified');
    expect(result.current.verifiedResult).toEqual({
      winner: PLAYER_A,
      prize: 20_000_000n,
      seed: 123456n,
      gameType: 1,
    });
  });

  it('transitions to mismatch and calls Sentry when chain winner differs from WS winner', () => {
    const { result } = renderHook(() => useDuelResultVerification(DUEL_ID, PLAYER_A));

    act(() => {
      result.current.markOptimistic();
    });

    act(() => {
      // biome-ignore lint/style/noNonNullAssertion: test — capturedOnLogs set by mock in beforeEach
      capturedOnLogs!([makeDuelResolvedLog(DUEL_ID, PLAYER_B)]);
    });

    expect(result.current.state).toBe('mismatch');
    expect(Sentry.captureMessage).toHaveBeenCalledOnce();
    expect(Sentry.captureMessage).toHaveBeenCalledWith(
      'Duel result mismatch: WS vs on-chain winner',
      expect.objectContaining({
        level: 'fatal',
        tags: { security: 'result-mismatch' },
        extra: expect.objectContaining({
          wsWinner: PLAYER_A,
          chainWinner: PLAYER_B,
          duelId: DUEL_ID.toString(),
        }),
      }),
    );
  });

  it('returns chain winner as source of truth on mismatch', () => {
    const { result } = renderHook(() => useDuelResultVerification(DUEL_ID, PLAYER_A));

    expect(capturedOnLogs).toBeDefined();

    act(() => {
      // biome-ignore lint/style/noNonNullAssertion: test — capturedOnLogs set by mock in beforeEach
      capturedOnLogs!([makeDuelResolvedLog(DUEL_ID, PLAYER_B)]);
    });

    expect(result.current.state).toBe('mismatch');
    // The verifiedResult must contain the chain winner, NOT the WS winner
    // biome-ignore lint/style/noNonNullAssertion: test — verifiedResult verified non-null by mismatch state above
    expect(result.current.verifiedResult!.winner).toBe(PLAYER_B);
    // biome-ignore lint/style/noNonNullAssertion: test — verifiedResult verified non-null by mismatch state above
    expect(result.current.verifiedResult!.winner).not.toBe(PLAYER_A);
  });
});
