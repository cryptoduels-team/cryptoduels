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
  mockEnter: vi.fn(),
}));

// Explicit annotations: the inferred type of vi.fn() leaks a vitest-internal
// symbol, which TS refuses to emit from a declaration file boundary.
export const mockRouter: { push: Mock } = hoisted.mockRouter;
export const mockSearchParamGet: Mock = hoisted.mockSearchParamGet;
export const mockUseActiveTiers: Mock = hoisted.mockUseActiveTiers;

/**
 * The enter call spy — the useEnterQueue mock resolves enter() with it, so a
 * test asserts on the calls it received (called / not called / how many times)
 * in addition to the router's push. The outcome it returns is scripted per
 * test via setEnterQueueScripts ('confirm' → 'confirmed', 'reject' → 'failed').
 */
export const enterSpy: Mock = hoisted.mockEnter;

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

/**
 * Script the lobby's enterQueue write outcome for the sign-and-navigate flow:
 * 'confirm' = receipt success ('confirmed'), 'reject' = user rejects / revert
 * ('failed'), 'sent' = the tx left the wallet but the receipt never verified
 * ('sent'). The enter mock RESOLVES with the outcome — it never throws, the
 * production contract.
 */
let enterQueueScript: { mode: 'confirm' | 'reject' | 'sent' } = { mode: 'confirm' };

/** Script how the next enter() resolves. */
export function setEnterQueueScripts(mode: { mode: 'confirm' | 'reject' | 'sent' }): void {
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
        ? // In-flight: the fresh read is fetching (a cached remount would show
          // isFetching with isLoading false — the lobby gate consumes both).
          {
            data: undefined,
            isError: false,
            isLoading: true,
            isFetching: true,
            isSuccess: false,
            refetch: () => {},
          }
        : queueEntryReadState === 'error'
          ? {
              data: undefined,
              isError: true,
              isLoading: false,
              isFetching: false,
              isSuccess: false,
              refetch: () => {},
            }
          : {
              data: queueEntryData,
              isError: false,
              isLoading: false,
              isFetching: false,
              isSuccess: true,
              refetch: () => {},
            }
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

/** The tx hash the harness 'sent' mode reports (valid shape, deterministic). */
const SENT_TX_HASH = '0x1111111111111111111111111111111111111111111111111111111111111111' as const;

vi.mock('@/queue/useEnterQueue', () => {
  // The mock models the production contract: enter RESOLVES with the outcome
  // ('confirmed' | 'failed' | 'sent') and never throws — a rejected signature
  // is a resolvable outcome, not an exception. The step mirrors the real
  // machine via per-instance React state: 'idle' until enter() is invoked, then
  // 'failed' once the 'failed' outcome resolves — so the TxStatusNotice alert
  // renders only AFTER the click's continuation (not pre-rendered, as a
  // render-time computation would be). The spy lives in the hoisted block:
  // stable across renders, created before this factory runs, reset per test
  // in beforeEach.
  const useEnterQueue = () => {
    const [step, setStep] = useState<'idle' | 'failed' | 'sent'>('idle');
    const enter = (gameType: number, tierId: number): Promise<'confirmed' | 'failed' | 'sent'> => {
      setStep('idle');
      return Promise.resolve(hoisted.mockEnter(gameType, tierId)).then(
        (o: 'confirmed' | 'failed' | 'sent') => {
          if (o === 'failed') {
            setStep('failed');
          } else if (o === 'sent') {
            // The tx left the wallet but the receipt never verified: the real
            // machine lands in 'sent' and offers no retry (UQW.5).
            setStep('sent');
          } else {
            // A confirmed entry shows up on the next queueEntryOf read.
            setQueueEntryData([1_000_000n, BigInt(Math.floor(Date.now() / 1000)) + 600n, 1, 0]);
          }
          return o;
        },
      );
    };
    return {
      step,
      get error() {
        if (step === 'failed') return 'Transacción cancelada.';
        if (step === 'sent')
          return 'Transacción enviada: verifica su confirmación en el explorador.';
        return null;
      },
      txHash: step === 'sent' ? SENT_TX_HASH : undefined,
      isBusy: false,
      canRetry: true,
      enter,
      reset: vi.fn(),
    };
  };
  return { useEnterQueue };
});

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
  // The enter spy resolves with the production outcome for the scripted mode
  // ('confirm' → 'confirmed', 'reject' → 'failed', 'sent' → 'sent'); a test
  // asserts on enterSpy, not on a side effect it cannot see (JD-A-1 fix).
  hoisted.mockEnter.mockReset();
  hoisted.mockEnter.mockImplementation(async () => {
    if (enterQueueScript.mode === 'reject') return 'failed';
    if (enterQueueScript.mode === 'sent') return 'sent';
    return 'confirmed';
  });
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
