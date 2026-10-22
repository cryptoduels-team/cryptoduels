import { renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

// ── Mocks ──────────────────────────────────────────────────────────────────

vi.mock('wagmi', () => ({
  useAccount: vi.fn() as unknown as never,
  usePublicClient: vi.fn(() => null) as unknown as never,
}));

vi.mock('@/contracts/addresses', () => ({
  CHAIN_ID: 202601,
  VAULT_ADDRESS: '0xc36fb6069f7104447553415d73b25eb9ffde3cac',
}));

import { useAccount, usePublicClient } from 'wagmi';
import { useOpenIntent } from './useOpenIntent';

const mockedUseAccount = vi.mocked(useAccount);
const mockedUsePublicClient = vi.mocked(usePublicClient);

// ── Helpers ────────────────────────────────────────────────────────────────

const ADDRESS = '0xDeaDbeefdEAdbeefdEadbEEFdeadbeEFdEaDbeeF' as `0x${string}`;
const OWN_INTENT_ID = 5n;
const NOW = Math.floor(Date.now() / 1000);

function setupMocks(overrides?: { address?: `0x${string}` | undefined }) {
  mockedUseAccount.mockReturnValue({
    address: overrides?.address ?? ADDRESS,
    isConnected: true,
  } as unknown as never);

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
    const { result } = renderHook(() => useOpenIntent(undefined));
    expect(result.current.info).toBeNull();
    expect(result.current.isExpired).toBe(false);
  });

  it('reads open intent and populates info', async () => {
    const { readContractFn } = setupMocks();

    // Override the default mock for this test
    readContractFn.mockResolvedValueOnce([ADDRESS, 1_000_000n, BigInt(NOW) + 60n, 1, 0, true]);

    const { result } = renderHook(() => useOpenIntent(OWN_INTENT_ID));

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

    const { result } = renderHook(() => useOpenIntent(OWN_INTENT_ID));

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

    const { result } = renderHook(() => useOpenIntent(OWN_INTENT_ID));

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

    const { result } = renderHook(() => useOpenIntent(OWN_INTENT_ID));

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

    const { result } = renderHook(() => useOpenIntent(OWN_INTENT_ID));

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
