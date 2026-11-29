/**
 * Shared harness for the LobbyContent test suites.
 *
 * The mocks here must load BEFORE the component modules under test, so every
 * suite imports this file first. Splitting the original single suite in two
 * (core wiring vs. mode-specific branches) left both files needing the same
 * 70 lines of setup; duplicating them would trip the DRY gate and drift apart.
 *
 * `vi.mock` and `vi.hoisted` are module-scoped: they register when this module
 * evaluates, which happens at the importing suite's first import statement.
 */

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { useState } from 'react';
import { afterEach, beforeEach, type Mock, vi } from 'vitest';

// === Mocks ===

const hoisted = vi.hoisted(() => ({
  mockRouter: { push: vi.fn() },
  mockSearchParamGet: vi.fn(),
  mockUseActiveTiers: vi.fn(),
}));

// Explicit annotations: the inferred type of vi.fn() leaks a vitest-internal
// symbol, which TS refuses to emit from a declaration file boundary.
export const mockRouter: { push: Mock } = hoisted.mockRouter;
export const mockSearchParamGet: Mock = hoisted.mockSearchParamGet;
export const mockUseActiveTiers: Mock = hoisted.mockUseActiveTiers;

/**
 * Scripted `queueEntryOf` read for the ADR-0036 T5 search gate. Read by the
 * wagmi mock below at call time (after this module is fully evaluated, so a
 * plain `let` is safe — the factory only closes over it, never reads it).
 * `null` = the player has no on-chain queue entry.
 */
let queueEntryData: [bigint, bigint, number, number] | null = null;

/** Set the on-chain queue entry the next render reads (search gate). */
export function setQueueEntryData(entry: [bigint, bigint, number, number] | null): void {
  queueEntryData = entry;
}

/** Script the lobby's enterQueue write outcome for the sign-and-navigate flow:
 * 'confirm' = receipt success, 'reject' = user rejects / revert. Consumed by
 * the useEnterQueue mock's execute(). */
let enterQueueScript: { mode: 'confirm' | 'reject' } = { mode: 'confirm' };

/** Script how the next render's enterQueue write resolves. */
export function setEnterQueueScripts(mode: { mode: 'confirm' | 'reject' }): void {
  enterQueueScript = mode;
}

/** Script the queue-entry read lifecycle for the ADR-0036 T5 gate branches: 'pending' = read in flight, 'error' = readError after retries, 'settled' = normal. */
let queueEntryReadState: 'settled' | 'pending' | 'error' = 'settled';

/** Set the queue-entry read state the next render sees (in-flight / failed / settled). */
export function setQueueEntryReadState(state: 'settled' | 'pending' | 'error'): void {
  queueEntryReadState = state;
}

vi.mock('next/navigation', () => ({
  useRouter: () => mockRouter,
  useSearchParams: () => ({ get: mockSearchParamGet }),
}));

vi.mock('@/lobby/hooks/useActiveTiers', () => ({
  useActiveTiers: (...args: unknown[]) => mockUseActiveTiers(...args),
}));

vi.mock('wagmi', () => ({
  usePublicClient: () => null,
  // The fee now comes from wagmi's query layer; without this the lobby tree
  // cannot render at all under the harness. queueEntryOf is answered from the
  // scripted `queueEntryData` so the ADR-0036 T5 search gate is observable.
  useReadContract: (opts: { functionName?: string }) =>
    opts?.functionName === 'queueEntryOf'
      ? queueEntryReadState === 'pending'
        ? { data: undefined, isError: false, isLoading: true, refetch: () => {} }
        : queueEntryReadState === 'error'
          ? { data: undefined, isError: true, isLoading: false, refetch: () => {} }
          : { data: queueEntryData, isError: false, isLoading: false, refetch: () => {} }
      : { data: 10_000_000_000_000_000n },
  useAccount: () => ({ address: null, isConnected: false }),
  useWriteContract: () => ({}),
  useWatchContractEvent: () => vi.fn(),
  useBalance: () => ({ data: undefined }),
}));

import { makeWalletValue } from '@/test/wallet-context';
import { makeWsValue } from '@/test/ws-context';
import type { WalletContextValue } from '@/wallet/context/WalletContext';
import { WalletContext } from '@/wallet/context/WalletContext';
import { WsContext } from '@/ws/WebSocketProvider';

const enterQueueRuntime = {
  get mode() {
    return enterQueueScript.mode;
  },
};

vi.mock('@/queue/useEnterQueue', () => ({
  useEnterQueue: () => {
    const failed = enterQueueRuntime.mode === 'reject';
    return {
      step: failed ? 'failed' : 'idle',
      error: failed ? 'Transacción cancelada.' : null,
      txHash: undefined,
      isBusy: false,
      canRetry: true,
      enter: vi.fn(async (_gameType: number, _tierId: number) => {
        if (enterQueueRuntime.mode === 'reject') {
          setQueueEntryData(null);
          return;
        }
        setQueueEntryData([1_000_000n, BigInt(Math.floor(Date.now() / 1000)) + 600n, 1, 0]);
      }),
      reset: vi.fn(),
    };
  },
}));

// Each test sets the wallet it needs, then renders. The wrapper reads the current
// overrides, so the real context carries the value — no module mock involved.
export let walletOverrides: Partial<WalletContextValue> = {};

/** Replace the wallet overrides for the next render. */
export function setWalletOverrides(next: Partial<WalletContextValue>): void {
  walletOverrides = next;
}

/**
 * A provider wrapper that re-reads walletOverrides on every render.
 *
 * The queue write hooks (useEnterQueue → useQueueWrite) call useQueryClient for
 * their post-write read invalidation, so the tree needs a query client even
 * though the wagmi hooks are mocked here.
 */
export function WalletWrapper({ children }: { children: ReactNode }) {
  const [queryClient] = useState(
    () => new QueryClient({ defaultOptions: { queries: { retry: false } } }),
  );
  return (
    <QueryClientProvider client={queryClient}>
      <WalletContext.Provider value={makeWalletValue(walletOverrides)}>
        <WsContext.Provider value={makeWsValue()}>{children}</WsContext.Provider>
      </WalletContext.Provider>
    </QueryClientProvider>
  );
}

/** Re-reads walletOverrides on every render — for tests that reload the component under test. */
export async function loadWalletWrapper(overrides?: Partial<WalletContextValue>) {
  const wcMod = await import('@/wallet/context/WalletContext');
  const { makeWalletValue } = await import('@/test/wallet-context');
  const { makeWsValue } = await import('@/test/ws-context');
  const { WsContext } = await import('@/ws/WebSocketProvider');
  // biome-ignore lint/correctness/noComponentHookFactories: dynamic factory for reloaded module graph
  function ReloadedWalletWrapper({ children }: { children: ReactNode }) {
    const [queryClient] = useState(
      () => new QueryClient({ defaultOptions: { queries: { retry: false } } }),
    );
    return (
      <QueryClientProvider client={queryClient}>
        <wcMod.WalletContext.Provider value={makeWalletValue(overrides ?? walletOverrides)}>
          <WsContext.Provider value={makeWsValue()}>{children}</WsContext.Provider>
        </wcMod.WalletContext.Provider>
      </QueryClientProvider>
    );
  }
  return ReloadedWalletWrapper;
}

import { resetMockMode } from '@/test/mock-mode';

beforeEach(() => {
  mockRouter.push.mockReset();
  queueEntryData = null;
  queueEntryReadState = 'settled';
  enterQueueScript = { mode: 'confirm' };
  walletOverrides = {
    isConnected: false,
    openConnectModal: vi.fn(),
    address: null,
    isConnecting: false,
  };
  mockSearchParamGet.mockReturnValue(null);
  // Default: no inactive tiers (fail-open)
  mockUseActiveTiers.mockReturnValue({
    inactiveTierIds: new Set<number>(),
    isLoading: false,
    error: null,
  });
});

afterEach(() => {
  vi.clearAllMocks();
  resetMockMode();
});
