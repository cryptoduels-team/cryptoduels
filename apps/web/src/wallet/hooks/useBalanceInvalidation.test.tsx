/**
 * Tests for useBalanceInvalidation hook.
 *
 * cs-12: The hook must watch for Deposited/Withdrawn events and
 * invalidate the balance cache so the UI reflects on-chain state.
 */

import { QueryClientProvider } from '@tanstack/react-query';
import { renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { makeQueryClient } from '@/shared/lib/query-client';

// Mock the vault ABI
vi.mock('@/contracts/vault-abi', () => ({
  vaultAbi: [
    {
      name: 'Deposited',
      type: 'event',
      anonymous: false,
      inputs: [{ indexed: true, internalType: 'address', name: 'player', type: 'address' }],
    },
    {
      name: 'Withdrawn',
      type: 'event',
      anonymous: false,
      inputs: [{ indexed: true, internalType: 'address', name: 'player', type: 'address' }],
    },
    { name: 'balances', type: 'function', stateMutability: 'view', inputs: [], outputs: [] },
  ] as const,
}));

vi.mock('@/contracts/addresses', () => ({
  VAULT_ADDRESS: '0x0000000000000000000000000000000000000001',
}));

// Track useWatchContractEvent calls
const watchEventCalls: Array<Record<string, unknown>> = [];
const mockWatchEvent = vi.fn((args: Record<string, unknown>) => {
  watchEventCalls.push(args);
  return undefined;
});
vi.mock('wagmi', () => ({
  useAccount: () => ({ address: '0xabc', isConnected: true }),
  useWatchContractEvent: (args: Record<string, unknown>) => mockWatchEvent(args),
}));

// Mock wagmi/query
vi.mock('wagmi/query', () => ({
  readContractQueryKey: vi.fn(() => ['mock-query-key']),
}));

// Mock the invalidate utility
const mockInvalidate = vi.fn();
vi.mock('@/wallet/lib/invalidate-contract', () => ({
  invalidateContractRead: (...args: unknown[]) => mockInvalidate(...args),
}));

function createWrapper() {
  const queryClient = makeQueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return function Wrapper({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
  };
}

describe('useBalanceInvalidation (cs-12)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    watchEventCalls.length = 0;
  });

  it('is exported as a function', async () => {
    const mod = await import('./useBalanceInvalidation.js');
    expect(mod.useBalanceInvalidation).toBeDefined();
    expect(typeof mod.useBalanceInvalidation).toBe('function');
  });

  it('calls useWatchContractEvent with Deposited eventName', async () => {
    const { useBalanceInvalidation } = await import('./useBalanceInvalidation.js');

    renderHook(() => useBalanceInvalidation(), { wrapper: createWrapper() });

    expect(watchEventCalls.length).toBeGreaterThanOrEqual(1);
    const depositedCalls = watchEventCalls.filter((c) => c.eventName === 'Deposited');
    expect(depositedCalls.length).toBeGreaterThanOrEqual(1);
  });

  it('watches for Withdrawn events', async () => {
    const { useBalanceInvalidation } = await import('./useBalanceInvalidation.js');

    renderHook(() => useBalanceInvalidation(), { wrapper: createWrapper() });

    const withdrawnCalls = watchEventCalls.filter((c) => c.eventName === 'Withdrawn');
    expect(withdrawnCalls.length).toBeGreaterThanOrEqual(1);
  });
});
