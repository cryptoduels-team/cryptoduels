/**
 * LiveMatchmaking — reconnect re-join tests (TDD RED-first).
 *
 * Regression: after a WebSocket drop + reconnect, the worker removes the player
 * from the queue once its grace period elapses. The client must re-send
 * `queue:join` on the rising edge back into 'connected' while still searching —
 * otherwise the player shows "searching" forever with no server-side entry
 * (the contador-00:00 / "Conectando al servidor…" + re-Sign-in loop).
 *
 * A reconnect during 'pending' (match found, on-chain creation in progress)
 * must NOT re-queue — that phase has its own PENDING_TIMEOUT recovery.
 */

import { act, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { mockRouter, mockSearchParamGet, mockWs } = vi.hoisted(() => ({
  mockRouter: { push: vi.fn(), replace: vi.fn() },
  mockSearchParamGet: vi.fn(),
  mockWs: {
    state: 'connected' as 'connecting' | 'connected' | 'reconnecting' | 'authenticating',
    matchPhase: 'searching' as string,
    activeDuelId: null as string | null,
    matchedGameType: null as number | null,
    opponent: null as string | null,
    isOpponentBot: false,
    lastError: null as string | null,
    send: vi.fn(),
    dispatch: vi.fn(),
  },
}));

const entryReverted = vi.hoisted(() => ({ reverted: false }));
const entryWriter = { enter: vi.fn(), reset: vi.fn() };
function scriptedEntryWriter() {
  entryWriter.enter.mockImplementation(async () => !entryReverted.reverted);
  return {
    step: 'idle' as const,
    error: null,
    txHash: undefined,
    enter: entryWriter.enter,
    reset: entryWriter.reset,
  };
}

vi.mock('@/shared/hooks/useBatchRnsNames', () => ({
  useBatchRnsNames: vi.fn(({ addresses }) =>
    addresses.map((addr: string) => ({
      address: addr,
      name: null,
      isLoading: false,
      isError: false,
    })),
  ),
  formatRnsDisplay: vi.fn(
    (result: { name: string | null; address: string }) =>
      result.name || `${result.address.slice(0, 6)}...${result.address.slice(-4)}`,
  ),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => mockRouter,
  useSearchParams: () => ({ get: mockSearchParamGet }),
}));

import type { ReactNode } from 'react';
import { LiveMatchmaking } from '@/matchmaking/ui/LiveMatchmaking';
import { makeMatchmakingHarness } from '@/test/matchmaking-harness';
import { makeWsValue } from '@/test/ws-context';
import type { WsContextValue } from '@/ws/WebSocketProvider';
import { WsContext } from '@/ws/WebSocketProvider';

// The suite mutates mockWs between renders, so the provider re-reads it every
// render instead of capturing it once.
function WsWrapper({ children }: { children: ReactNode }) {
  return (
    <WsContext.Provider value={makeWsValue(mockWs as Partial<WsContextValue>)}>
      {children}
    </WsContext.Provider>
  );
}

// Pages need both contexts; nesting keeps each provider independent.
let harnessStack: ((p: { children: ReactNode }) => ReactNode) | null = null;
function CombinedWrapper({ children }: { children: ReactNode }) {
  return harnessStack ? harnessStack({ children }) : null;
}

import { makeWalletValue } from '@/test/wallet-context';
import type { WalletContextValue } from '@/wallet/context/WalletContext';
import { WalletContext } from '@/wallet/context/WalletContext';

let walletValue: WalletContextValue = makeWalletValue();

function _WalletWrapper({ children }: { children: ReactNode }) {
  return <WalletContext.Provider value={walletValue}>{children}</WalletContext.Provider>;
}

function queueJoinCalls() {
  return mockWs.send.mock.calls.filter(([msg]) => msg?.type === 'queue:join');
}

beforeEach(() => {
  harnessStack = makeMatchmakingHarness(
    ({ children: kids }: { children: ReactNode }) => (
      <WalletContext.Provider value={walletValue}>{kids}</WalletContext.Provider>
    ),
    WsWrapper,
  ).Wrapper;
  mockRouter.push.mockReset();
  mockRouter.replace.mockReset();
  // The wallet value the provider carries; fixed for the whole file.
  walletValue = makeWalletValue({
    address: '0xabc1234567890abcdef1234567890abcdef12345',
    balance: '100.00',
    isConnected: true,
    isConnecting: false,
  });
  mockSearchParamGet.mockImplementation((key: string) => (key === 'tier' ? '1' : null));
  mockWs.state = 'connected';
  mockWs.matchPhase = 'searching';
  mockWs.activeDuelId = null;
  mockWs.matchedGameType = null;
  mockWs.opponent = null;
  mockWs.isOpponentBot = false;
  mockWs.lastError = null;
  mockWs.send.mockReset();
  mockWs.dispatch.mockReset();
});

afterEach(() => {
  vi.clearAllMocks();
});

describe('LiveMatchmaking — reconnect re-join', () => {
  it('LM.RC1 — first connect sends queue:join exactly once', async () => {
    render(<LiveMatchmaking entryWriter={scriptedEntryWriter()} />, { wrapper: CombinedWrapper });
    await act(async () => {});
    expect(queueJoinCalls()).toHaveLength(1);
  });

  it('LM.RC2 — reconnect while searching re-sends queue:join', async () => {
    const { rerender } = render(<LiveMatchmaking entryWriter={scriptedEntryWriter()} />, {
      wrapper: CombinedWrapper,
    });
    await act(async () => {});
    expect(queueJoinCalls()).toHaveLength(1);

    // Socket drops then reconnects: connected → reconnecting → connected.
    act(() => {
      mockWs.state = 'reconnecting';
    });
    rerender(<LiveMatchmaking entryWriter={scriptedEntryWriter()} />);
    await act(async () => {});

    act(() => {
      mockWs.state = 'connected';
    });
    rerender(<LiveMatchmaking entryWriter={scriptedEntryWriter()} />);
    await act(async () => {});

    expect(queueJoinCalls()).toHaveLength(2);
  });

  it('LM.RC3 — reconnect during pending does NOT re-send queue:join', async () => {
    const { rerender } = render(<LiveMatchmaking entryWriter={scriptedEntryWriter()} />, {
      wrapper: CombinedWrapper,
    });
    await act(async () => {});
    expect(queueJoinCalls()).toHaveLength(1);

    // Match found mid-flight (pending), then the socket flaps.
    act(() => {
      mockWs.matchPhase = 'pending';
      mockWs.state = 'reconnecting';
    });
    rerender(<LiveMatchmaking entryWriter={scriptedEntryWriter()} />);
    await act(async () => {});

    act(() => {
      mockWs.state = 'connected';
    });
    rerender(<LiveMatchmaking entryWriter={scriptedEntryWriter()} />);
    await act(async () => {});

    expect(queueJoinCalls()).toHaveLength(1);
  });

  it('LM.RC5 — repeated drop+reconnect while searching re-sends each time', async () => {
    const { rerender } = render(<LiveMatchmaking entryWriter={scriptedEntryWriter()} />, {
      wrapper: CombinedWrapper,
    });
    await act(async () => {});
    expect(queueJoinCalls()).toHaveLength(1);

    for (let i = 0; i < 2; i++) {
      act(() => {
        mockWs.state = 'reconnecting';
      });
      rerender(<LiveMatchmaking entryWriter={scriptedEntryWriter()} />);
      await act(async () => {});
      act(() => {
        mockWs.state = 'connected';
      });
      rerender(<LiveMatchmaking entryWriter={scriptedEntryWriter()} />);
      await act(async () => {});
    }

    // 1 initial + 2 reconnects.
    expect(queueJoinCalls()).toHaveLength(3);
  });

  it('LM.RC4 — matchPhase change without a drop does NOT re-send queue:join', async () => {
    const { rerender } = render(<LiveMatchmaking entryWriter={scriptedEntryWriter()} />, {
      wrapper: CombinedWrapper,
    });
    await act(async () => {});
    expect(queueJoinCalls()).toHaveLength(1);

    // Server progresses search → offered → searching without any socket drop.
    act(() => {
      mockWs.matchPhase = 'offered';
    });
    rerender(<LiveMatchmaking entryWriter={scriptedEntryWriter()} />);
    await act(async () => {});
    act(() => {
      mockWs.matchPhase = 'searching';
    });
    rerender(<LiveMatchmaking entryWriter={scriptedEntryWriter()} />);
    await act(async () => {});

    expect(queueJoinCalls()).toHaveLength(1);
  });
});
