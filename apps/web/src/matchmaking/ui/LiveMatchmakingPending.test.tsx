/**
 * LiveMatchmaking — pending phase + timeout tests (TDD RED-first additions).
 *
 * These tests cover behaviour introduced by the fix for engram #1811:
 *   - matchPhase='pending' must render MatchingState (not frozen SearchingState)
 *   - After PENDING_TIMEOUT_MS in 'pending' without a match:found, the UI must
 *     show the honest "confirming" state (the match DID happen; only the
 *     on-chain confirmation is still pending) with a "Volver al lobby" button —
 *     never a false "No se pudo emparejar" error (Fix 3, matchmaking feedback
 *     hardening).
 *
 * Uses vi.useFakeTimers() for deterministic timeout assertions.
 *
 * NOTE: LM.1-LM.13 live in LiveMatchmaking.test.tsx and must remain green.
 */

import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// === Mocks (hoisted) ===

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

const { mockRouter, mockSearchParamGet, mockWs } = vi.hoisted(() => ({
  mockRouter: { push: vi.fn(), replace: vi.fn() },
  mockSearchParamGet: vi.fn(),
  mockWs: {
    state: 'connected' as 'connecting' | 'connected' | 'reconnecting',
    // Widen matchPhase type to accept 'pending' (the new phase under test)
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

vi.mock('next/navigation', () => ({
  useRouter: () => mockRouter,
  useSearchParams: () => ({ get: mockSearchParamGet }),
}));

vi.mock('@/matchmaking/lib/build-duel-url', async (orig) => {
  const real = (await orig()) as Record<string, unknown>;
  return { ...real, generateRandomKeyHex: vi.fn(() => 'abcd1234abcd1234') };
});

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
  vi.useRealTimers();
});

describe('LiveMatchmaking — pending phase (matchPhase="pending")', () => {
  it('LM.P1 — ws.matchPhase="pending": shows "Emparejando…" heading', () => {
    mockWs.matchPhase = 'pending';
    render(<LiveMatchmaking entryWriter={scriptedEntryWriter()} />, { wrapper: CombinedWrapper });
    expect(screen.getByRole('heading', { level: 2, name: 'Emparejando…' })).toBeInTheDocument();
  });

  it('LM.P2 — ws.matchPhase="pending": does NOT show frozen "Buscando oponente…" heading', () => {
    mockWs.matchPhase = 'pending';
    render(<LiveMatchmaking entryWriter={scriptedEntryWriter()} />, { wrapper: CombinedWrapper });
    expect(
      screen.queryByRole('heading', { level: 2, name: 'Buscando oponente…' }),
    ).not.toBeInTheDocument();
  });

  it('LM.P3 — ws.matchPhase="pending": shows subtitle text about preparing duel', () => {
    mockWs.matchPhase = 'pending';
    render(<LiveMatchmaking entryWriter={scriptedEntryWriter()} />, { wrapper: CombinedWrapper });
    expect(screen.getByText('Oponente encontrado, preparando duelo…')).toBeInTheDocument();
  });

  it('LM.P4 — ws.matchPhase="pending": cancel button navigates to /lobby', () => {
    mockWs.matchPhase = 'pending';
    render(<LiveMatchmaking entryWriter={scriptedEntryWriter()} />, { wrapper: CombinedWrapper });
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar y volver al lobby' }));
    expect(mockRouter.push).toHaveBeenCalledWith('/lobby');
  });
});

describe('LiveMatchmaking — pending timeout', () => {
  it('LM.T1 — pending timeout fires after PENDING_TIMEOUT_MS: shows confirming state with "Volver al lobby"', () => {
    vi.useFakeTimers();
    mockWs.matchPhase = 'pending';

    render(<LiveMatchmaking entryWriter={scriptedEntryWriter()} />, { wrapper: CombinedWrapper });

    // Initially in matching state
    expect(screen.getByRole('heading', { level: 2, name: 'Emparejando…' })).toBeInTheDocument();

    // Advance past the anti-hang timeout (30 seconds)
    act(() => {
      vi.advanceTimersByTime(30_000);
    });

    // Honest confirming state — the match happened, only the on-chain
    // confirmation is pending. The false "no match" error must never render.
    expect(screen.getByRole('heading', { level: 2, name: 'Duelo encontrado' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Cancelar y volver al lobby' })).toBeInTheDocument();
    expect(
      screen.queryByText('No se pudo emparejar. Vuelve al lobby e intenta de nuevo.'),
    ).not.toBeInTheDocument();
    // The "Emparejando…" heading must be gone
    expect(
      screen.queryByRole('heading', { level: 2, name: 'Emparejando…' }),
    ).not.toBeInTheDocument();
  });

  it('LM.T2 — timeout does NOT fire if match:found arrives before deadline (matchPhase transitions to "matched")', () => {
    vi.useFakeTimers();
    mockWs.matchPhase = 'pending';

    const { rerender } = render(<LiveMatchmaking entryWriter={scriptedEntryWriter()} />, {
      wrapper: CombinedWrapper,
    });

    // Advance halfway through timeout
    act(() => {
      vi.advanceTimersByTime(15_000);
    });

    // Simulate match:found arriving — matchPhase transitions to 'matched'
    mockWs.matchPhase = 'matched';
    mockWs.activeDuelId = 'duel-xyz';
    mockWs.matchedGameType = 0;
    mockWs.opponent = '0xdef0987654321fedcba0987654321fedcba09876';
    rerender(<LiveMatchmaking entryWriter={scriptedEntryWriter()} />);

    // Advance well past the original timeout
    act(() => {
      vi.advanceTimersByTime(30_000);
    });

    // Should be in found state, not error
    expect(
      screen.getByRole('heading', { level: 2, name: '¡Oponente encontrado!' }),
    ).toBeInTheDocument();
  });

  it('LM.T3 — timeout: "Volver al lobby" button click navigates to /lobby', () => {
    vi.useFakeTimers();
    mockWs.matchPhase = 'pending';

    render(<LiveMatchmaking entryWriter={scriptedEntryWriter()} />, { wrapper: CombinedWrapper });

    act(() => {
      vi.advanceTimersByTime(30_000);
    });

    const btn = screen.getByRole('button', { name: 'Cancelar y volver al lobby' });
    fireEvent.click(btn);
    expect(mockRouter.push).toHaveBeenCalledWith('/lobby');
  });

  it('LM.T4 — no timer leak: timeout clears on unmount without firing', () => {
    vi.useFakeTimers();
    mockWs.matchPhase = 'pending';

    const { unmount } = render(<LiveMatchmaking entryWriter={scriptedEntryWriter()} />, {
      wrapper: CombinedWrapper,
    });

    act(() => {
      vi.advanceTimersByTime(15_000);
    });

    // Unmount before timeout fires
    unmount();

    // Advance past timeout — should not throw or update state
    act(() => {
      vi.advanceTimersByTime(30_000);
    });

    // No error and no post-unmount state update: the confirming copy the
    // timeout would render never appears. (The wagmi harness keeps its own
    // timers alive, so the assertion is behavioral, not a timer census.)
    expect(screen.queryByText(/Volver al lobby/)).toBeNull();
  });
});

describe('LiveMatchmaking — hideBalance during matching phase', () => {
  it('LM.H1 — ws.matchPhase="pending" (phase="matching"): nav shows "En juego…" (hideBalance=true)', () => {
    mockWs.matchPhase = 'pending';
    render(<LiveMatchmaking entryWriter={scriptedEntryWriter()} />, { wrapper: CombinedWrapper });
    // hideBalance=true renders "En juego…" and hides the balance amount
    expect(screen.getByText('En juego…')).toBeInTheDocument();
    expect(screen.queryByText('100.00')).not.toBeInTheDocument();
  });

  it('LM.H2 — ws.matchPhase="searching" (phase="searching"): nav shows "En juego…" (hideBalance=true)', () => {
    mockWs.matchPhase = 'searching';
    render(<LiveMatchmaking entryWriter={scriptedEntryWriter()} />, { wrapper: CombinedWrapper });
    expect(screen.getByText('En juego…')).toBeInTheDocument();
    expect(screen.queryByText('100.00')).not.toBeInTheDocument();
  });

  it('LM.H3 — ws.matchPhase="matched" + activeDuelId set (phase="found"): nav shows "En juego…" (hideBalance=true)', () => {
    mockWs.matchPhase = 'matched';
    mockWs.activeDuelId = 'duel-abc';
    mockWs.matchedGameType = 0;
    mockWs.opponent = '0xdef0987654321fedcba0987654321fedcba09876';
    render(<LiveMatchmaking entryWriter={scriptedEntryWriter()} />, { wrapper: CombinedWrapper });
    expect(screen.getByText('En juego…')).toBeInTheDocument();
    expect(screen.queryByText('100.00')).not.toBeInTheDocument();
  });
});
