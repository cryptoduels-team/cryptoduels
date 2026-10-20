/**
 * useActiveTiers tests — reads active flag for each tier from CryptoDuelsVault.
 *
 * Fail-open design: on loading / error / empty VAULT_ADDRESS → inactiveTierIds
 * is an empty Set (block nothing). Only marks tiers inactive on resolved data.
 *
 * TDD: these tests are written BEFORE the implementation.
 */

import { renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

// === Mocks ===

const mockUseReadContracts = vi.fn();

vi.mock('wagmi', () => ({
  useReadContracts: (...args: unknown[]) => mockUseReadContracts(...args),
}));

vi.mock('@/contracts/vault-abi', () => ({
  vaultAbi: [],
}));

// Must import AFTER mocks
const { useActiveTiers } = await import('./useActiveTiers');

beforeEach(() => {
  vi.clearAllMocks();
  mockUseReadContracts.mockReturnValue({
    data: undefined,
    isLoading: false,
    error: null,
  });
});

// ─── Scenario 1: empty VAULT_ADDRESS → fail-open ──────────────────────────

describe('useActiveTiers — empty VAULT_ADDRESS (mock/dev mode)', () => {
  it('UA.1 — empty VAULT_ADDRESS: inactiveTierIds is empty, isLoading false (fail-open)', async () => {
    // The fail-open branch depends on the configured address, so this test
    // configures the environment and reloads the module instead of toggling a
    // mock variable: the previous version proved nothing about the real branch.
    vi.stubEnv('NEXT_PUBLIC_VAULT_ADDRESS', '');
    vi.resetModules();
    const { useActiveTiers: useHookWithoutVault } = await import('./useActiveTiers');
    mockUseReadContracts.mockReturnValue({ data: undefined, isLoading: false, error: null });

    const { result } = renderHook(() => useHookWithoutVault());

    expect(result.current.inactiveTierIds.size).toBe(0);
    expect(result.current.isLoading).toBe(false);
    expect(result.current.error).toBeNull();

    vi.unstubAllEnvs();
    vi.resetModules();
  });
});

// ─── Scenario 2: loading state → fail-open ──────────────────────────────────

describe('useActiveTiers — loading state', () => {
  it('UA.2 — data undefined + isLoading true: inactiveTierIds is empty (fail-open)', () => {
    mockUseReadContracts.mockReturnValue({
      data: undefined,
      isLoading: true,
      error: null,
    });

    const { result } = renderHook(() => useActiveTiers());

    expect(result.current.inactiveTierIds.size).toBe(0);
    expect(result.current.isLoading).toBe(true);
  });
});

// ─── Scenario 3: resolved data with mix of active/inactive tiers ─────────────

describe('useActiveTiers — resolved data', () => {
  it('UA.3 — tiers 1-3 active, 4-6 inactive: inactiveTierIds === Set{4,5,6}', () => {
    // tiers getter outputs [amount: bigint, feeBps: number, active: boolean]
    // Tiers in order: id 1,2,3 active=true; id 4,5,6 active=false
    const resolvedData: readonly [bigint, number, boolean][] = [
      [1_000000n, 500, true], // tier id 1
      [5_000000n, 400, true], // tier id 2
      [10_000000n, 350, true], // tier id 3
      [25_000000n, 300, false], // tier id 4
      [50_000000n, 250, false], // tier id 5
      [100_000000n, 200, false], // tier id 6
    ];

    mockUseReadContracts.mockReturnValue({
      data: resolvedData,
      isLoading: false,
      error: null,
    });

    const { result } = renderHook(() => useActiveTiers());

    expect(result.current.inactiveTierIds).toEqual(new Set([4, 5, 6]));
    expect(result.current.isLoading).toBe(false);
    expect(result.current.error).toBeNull();
  });

  it('UA.3b — all tiers active: inactiveTierIds is empty', () => {
    const resolvedData: readonly [bigint, number, boolean][] = [
      [1_000000n, 500, true],
      [5_000000n, 400, true],
      [10_000000n, 350, true],
      [25_000000n, 300, true],
      [50_000000n, 250, true],
      [100_000000n, 200, true],
    ];

    mockUseReadContracts.mockReturnValue({
      data: resolvedData,
      isLoading: false,
      error: null,
    });

    const { result } = renderHook(() => useActiveTiers());

    expect(result.current.inactiveTierIds.size).toBe(0);
  });
});

// ─── Scenario 4: error → fail-open ───────────────────────────────────────────

describe('useActiveTiers — error state', () => {
  it('UA.4 — error: inactiveTierIds empty (fail-open), error is returned', () => {
    const rpcError = new Error('RPC timeout');
    mockUseReadContracts.mockReturnValue({
      data: undefined,
      isLoading: false,
      error: rpcError,
    });

    const { result } = renderHook(() => useActiveTiers());

    expect(result.current.inactiveTierIds.size).toBe(0);
    expect(result.current.error).toBe(rpcError);
    expect(result.current.isLoading).toBe(false);
  });
});

// ─── Config forwarding ────────────────────────────────────────────────────────

describe('useActiveTiers — wagmi config', () => {
  it('UA.5 — passes correct contracts array and query config to useReadContracts', () => {
    mockUseReadContracts.mockReturnValue({
      data: undefined,
      isLoading: false,
      error: null,
    });

    renderHook(() => useActiveTiers());

    expect(mockUseReadContracts).toHaveBeenCalledWith(
      expect.objectContaining({
        allowFailure: false,
        query: expect.objectContaining({
          enabled: true,
          refetchInterval: 30_000,
        }),
      }),
    );

    const call = mockUseReadContracts.mock.calls[0][0];
    // Should build one contract call per tier (6 tiers)
    expect(call.contracts).toHaveLength(6);
    // Each item calls 'tiers' function with tier id
    expect(call.contracts[0]).toMatchObject({
      functionName: 'tiers',
      args: [1],
    });
    expect(call.contracts[5]).toMatchObject({
      functionName: 'tiers',
      args: [6],
    });
  });

  it('UA.6 — empty VAULT_ADDRESS: query disabled (enabled: false)', async () => {
    // The branch depends on the configured address, so the test configures the
    // environment and reloads the module: toggling a mock variable would prove
    // nothing about what the app does with an unset address.
    vi.stubEnv('NEXT_PUBLIC_VAULT_ADDRESS', '');
    vi.resetModules();
    const { useActiveTiers: useHookWithoutVault } = await import('./useActiveTiers');
    mockUseReadContracts.mockReturnValue({ data: undefined, isLoading: false, error: null });

    renderHook(() => useHookWithoutVault());

    expect(mockUseReadContracts).toHaveBeenCalledWith(
      expect.objectContaining({
        query: expect.objectContaining({
          enabled: false,
        }),
      }),
    );
  });
});
