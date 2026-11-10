import { renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { walletWrapper } from '@/test/wallet-context';

// ── Mocks ──────────────────────────────────────────────────────────────────

vi.mock('wagmi', () => ({
  usePublicClient: vi.fn(() => ({ readContract: vi.fn() })) as unknown as never,
}));

vi.mock('@/contracts/addresses', () => ({
  CHAIN_ID: 202601,
  VAULT_ADDRESS: '0xc36fb6069f7104447553415d73b25eb9ffde3cac',
}));

import { usePublicClient } from 'wagmi';
import { useOpenIntent } from './useOpenIntent';

const mockedUsePublicClient = vi.mocked(usePublicClient);

// ── Helpers ────────────────────────────────────────────────────────────────

const ADDRESS = '0xDeaDbeefdEAdbeefdEadbEEFdeadbeEFdEaDbeeF' as `0x${string}`;
const OWN_INTENT_ID = 5n;

// Pin only Date, and pin it BEFORE NOW is captured.
//
// The hook reads `Date.now()` at query time while NOW is evaluated at module load,
// so with a real clock `expiresAt - now` equals 30 only when the read lands in the
// same wall-clock second. Cross a boundary and it is 29 — the assertion never
// becomes true, waitFor burns its whole 5s budget, and the test fails looking like
// a timeout. It did exactly that once the suite grew slow enough under the fork
// pool. Faking setTimeout as well would break waitFor's own polling, hence the
// toFake list.
vi.useFakeTimers({ toFake: ['Date'], now: Date.now() });
const NOW = Math.floor(Date.now() / 1000);

function setupMocks() {
  const readContractFn = vi
    .fn()
    .mockResolvedValue([ADDRESS, 1_000_000n, BigInt(NOW) + 60n, 1, 0, true]);

  mockedUsePublicClient.mockReturnValue({
    readContract: readContractFn,
  } as unknown as never);

  return { readContractFn };
}

afterEach(() => {
  vi.resetAllMocks();
});

// ── Tests ──────────────────────────────────────────────────────────────────

describe('useOpenIntent', () => {
  it('initial state is null when no intentId', () => {
    setupMocks();
    const { result } = renderHook(() => useOpenIntent(undefined), {
      wrapper: walletWrapper({ address: ADDRESS }),
    });
    expect(result.current.info).toBeNull();
    expect(result.current.isExpired).toBe(false);
  });

  it('reads open intent and populates info', async () => {
    const { readContractFn } = setupMocks();

    // Override the default mock for this test
    readContractFn.mockResolvedValueOnce([ADDRESS, 1_000_000n, BigInt(NOW) + 60n, 1, 0, true]);

    const { result } = renderHook(() => useOpenIntent(OWN_INTENT_ID), {
      wrapper: walletWrapper({ address: ADDRESS }),
    });

    await waitFor(
      () => {
        expect(readContractFn).toHaveBeenCalled();
        expect(result.current.info).not.toBeNull();
      },
      { timeout: 5000 },
    );

    expect(result.current.info?.open).toBe(true);
    expect(result.current.info?.amount).toBe(1_000_000n);
    expect(result.current.info?.tier).toBe(1);
    expect(result.current.info?.gameType).toBe(0);
    expect(result.current.isExpired).toBe(false);
  });

  it('flips to expired when expiresAt < now', async () => {
    const { readContractFn } = setupMocks();
    readContractFn.mockResolvedValueOnce([
      ADDRESS,
      1_000_000n,
      BigInt(NOW) - 10n, // already expired
      1,
      0,
      true,
    ]);

    const { result } = renderHook(() => useOpenIntent(OWN_INTENT_ID), {
      wrapper: walletWrapper({ address: ADDRESS }),
    });

    await waitFor(
      () => {
        expect(readContractFn).toHaveBeenCalled();
        expect(result.current.isExpired).toBe(true);
      },
      { timeout: 5000 },
    );

    expect(result.current.info?.expired).toBe(true);
    expect(result.current.info?.secondsRemaining).toBe(0);
  });

  it('ignores intents belonging to other players', async () => {
    const { readContractFn } = setupMocks();
    readContractFn.mockResolvedValueOnce([
      '0x0000000000000000000000000000000000000000' as `0x${string}`,
      1_000_000n,
      0n,
      0,
      0,
      true,
    ]);

    const { result } = renderHook(() => useOpenIntent(OWN_INTENT_ID), {
      wrapper: walletWrapper({ address: ADDRESS }),
    });

    await waitFor(
      () => {
        expect(readContractFn).toHaveBeenCalled();
      },
      { timeout: 5000 },
    );

    // Should be null since the intent doesn't belong to the connected address
    expect(result.current.info).toBeNull();
  });

  it('handles RPC read failure gracefully', async () => {
    const { readContractFn } = setupMocks();
    readContractFn.mockRejectedValueOnce(new Error('RPC error'));

    const { result } = renderHook(() => useOpenIntent(OWN_INTENT_ID), {
      wrapper: walletWrapper({ address: ADDRESS }),
    });

    await waitFor(
      () => {
        expect(readContractFn).toHaveBeenCalled();
      },
      { timeout: 5000 },
    );

    // Should not crash — info stays null
    expect(result.current.info).toBeNull();
    expect(result.current.isExpired).toBe(false);
  });

  it('secondsRemaining reflects countdown', async () => {
    const { readContractFn } = setupMocks();
    readContractFn.mockResolvedValueOnce([
      ADDRESS,
      1_000_000n,
      BigInt(NOW) + 30n, // 30 seconds remaining
      1,
      0,
      true,
    ]);

    const { result } = renderHook(() => useOpenIntent(OWN_INTENT_ID), {
      wrapper: walletWrapper({ address: ADDRESS }),
    });

    // The hook ticks once per second, so an exact 30 is a race: assert the
    // window instead. 20s budget because this file runs inside the affected-tests
    // pool where the wall clock is shared with other suites.
    await waitFor(
      () => {
        expect(readContractFn).toHaveBeenCalled();
        expect(result.current.info?.secondsRemaining).toBeGreaterThanOrEqual(28);
        expect(result.current.info?.secondsRemaining).toBeLessThanOrEqual(30);
      },
      { timeout: 20_000 },
    );
  });
});
