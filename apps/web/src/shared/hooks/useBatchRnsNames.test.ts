/**
 * Tests for useBatchRnsNames — batch RNS resolution via useReadContracts.
 *
 * Tests the hook's mapping of useReadContracts results to address-name pairs:
 * happy path (all resolve), partial failure, RPC error, and empty input.
 */
import { renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// ---------------------------------------------------------------------------
// Mocks
// ---------------------------------------------------------------------------

const mockUseReadContracts = vi.fn();

vi.mock('wagmi', () => ({
  useReadContracts: (...args: unknown[]) => mockUseReadContracts(...args),
}));

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const ADDR_A = '0x1111111111111111111111111111111111111111';
const ADDR_B = '0x2222222222222222222222222222222222222222';

function buildSuccessResult(
  addresses: string[],
  names: (string | null)[],
): { data: unknown[] | undefined; isLoading: boolean } {
  return {
    data: addresses.map((_, i) => ({
      status: 'success' as const,
      result: names[i] ?? null,
    })),
    isLoading: false,
  };
}

function buildErrorResult(): { data: unknown[] | undefined; isLoading: boolean } {
  return {
    data: [{ status: 'failure' as const, error: new Error('RPC error') }],
    isLoading: false,
  };
}

function buildLoadingResult(): { data: undefined; isLoading: boolean } {
  return { data: undefined, isLoading: true };
}

import { useBatchRnsNames } from './useBatchRnsNames';

describe('useBatchRnsNames', () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('BRN-1 — returns empty array for empty addresses', () => {
    mockUseReadContracts.mockReturnValue({ data: [], isLoading: false });
    const { result } = renderHook(() => useBatchRnsNames({ addresses: [] }));
    expect(result.current).toEqual([]);
  });

  it('BRN-2 — resolves all addresses to .ron names (happy path)', async () => {
    mockUseReadContracts.mockReturnValue(
      buildSuccessResult([ADDR_A, ADDR_B], ['alice.ron', 'bob.ron']),
    );

    const { result } = renderHook(() => useBatchRnsNames({ addresses: [ADDR_A, ADDR_B] }));

    await waitFor(() => {
      expect(result.current).toHaveLength(2);
    });

    expect(result.current[0]).toEqual({
      address: ADDR_A,
      name: 'alice.ron',
      isLoading: false,
      isError: false,
    });
    expect(result.current[1]).toEqual({
      address: ADDR_B,
      name: 'bob.ron',
      isLoading: false,
      isError: false,
    });
  });

  it('BRN-3 — falls back to null for failed resolution', async () => {
    mockUseReadContracts.mockReturnValue(buildSuccessResult([ADDR_A], [null]));

    const { result } = renderHook(() => useBatchRnsNames({ addresses: [ADDR_A] }));

    await waitFor(() => {
      expect(result.current[0].name).toBeNull();
    });
  });

  it('BRN-4 — sets isError when contract read fails', async () => {
    mockUseReadContracts.mockReturnValue(buildErrorResult());

    const { result } = renderHook(() => useBatchRnsNames({ addresses: [ADDR_A] }));

    await waitFor(() => {
      expect(result.current[0].isError).toBe(true);
      expect(result.current[0].name).toBeNull();
    });
  });

  it('BRN-5 — sets isLoading during initial read', () => {
    mockUseReadContracts.mockReturnValue(buildLoadingResult());

    const { result } = renderHook(() => useBatchRnsNames({ addresses: [ADDR_A] }));

    expect(result.current[0].isLoading).toBe(true);
  });

  it('BRN-6 — mixes resolved, null, and error results correctly', async () => {
    mockUseReadContracts.mockReturnValue({
      data: [
        { status: 'success', result: 'alice.ron' },
        { status: 'success', result: null },
        { status: 'failure', error: new Error('RPC error') },
      ],
      isLoading: false,
    });

    const { result } = renderHook(() =>
      useBatchRnsNames({
        addresses: [ADDR_A, ADDR_B, '0x3333333333333333333333333333333333333333'],
      }),
    );

    await waitFor(() => {
      expect(result.current).toHaveLength(3);
    });

    expect(result.current[0]).toMatchObject({ name: 'alice.ron', isError: false });
    expect(result.current[1]).toMatchObject({ name: null, isError: false });
    expect(result.current[2]).toMatchObject({ name: null, isError: true });
  });

  it('BRN-7 — unknown chainId has no resolver: read disabled, entries report null without error', () => {
    // A miss (non-Ronin chainId) has no resolver. Disabled query → wagmi
    // resolves nothing: `data` stays undefined and `isLoading` stays false.
    mockUseReadContracts.mockReturnValue({ data: undefined, isLoading: false });

    const { result } = renderHook(() => useBatchRnsNames({ addresses: [ADDR_A], chainId: 1 }));

    // Consumer-visible behavior (primary): unresolvable — but a miss is not
    // a failure, so no entry may masquerade as `isError: true`.
    expect(result.current[0]).toEqual({
      address: ADDR_A,
      name: null,
      isLoading: false,
      isError: false,
    });
    // Mechanism (documented, not the assertion under test): the miss is
    // handled by disabling the read instead of flowing `undefined` into wagmi.
    const options = mockUseReadContracts.mock.calls[0]?.[0] as {
      query?: { enabled?: boolean };
    };
    expect(options.query?.enabled).toBe(false);
  });
});
