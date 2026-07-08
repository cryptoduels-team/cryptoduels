/**
 * LiveMatchmaking — pending phase + timeout tests (TDD RED-first additions).
 *
 * These tests cover behaviour introduced by the fix for engram #1811:
 *   - matchPhase='pending' must render MatchingState (not frozen SearchingState)
 *   - After PENDING_TIMEOUT_MS in 'pending' without a match:found, the UI must
 *     show an error state with a "Volver al lobby" button
 *
 * Uses vi.useFakeTimers() for deterministic timeout assertions.
 *
 * NOTE: LM.1-LM.13 live in LiveMatchmaking.test.tsx and must remain green.
 */

import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// === Mocks (hoisted) ===

vi.mock('@/shared/hooks/useBatchRnsNames', () => ({
  useBatchRnsNames: vi.fn(({ addresses }) =>
    addresses.map((addr: string) => ({
      address: addr,
      name: null,
      isLoading: false,
      isError: false,
    })),
  ),
  formatRnsDisplay: vi.fn((result: { name: string | null; address: string }) =>
    result.name || `${result.address.slice(0, 6)}...${result.address.slice(-4)}`,
  ),
}));

const { mockRouter, mockUseWallet, mockSearchParamGet, mockWs } = vi.hoisted(() => ({
  mockRouter: { push: vi.fn(), replace: vi.fn() },
  mockUseWallet: vi.fn(),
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
    botOfferExpiresInMs: null as number | null,
    send: vi.fn(),
    dispatch: vi.fn(),
  },
}));

vi.mock('next/navigation', () => ({
  useRouter: () => mockRouter,
  useSearchParams: () => ({ get: mockSearchParamGet }),
}));

vi.mock('@/wallet/context/WalletContext', async (orig) => {
  const real = (await orig()) as Record<string, unknown>;
  return { ...real, useWallet: mockUseWallet };
});

vi.mock('@/ws/WebSocketProvider', () => ({
  useWsContext: () => mockWs,
}));

vi.mock('@/matchmaking/lib/build-duel-url', async (orig) => {
  const real = (await orig()) as Record<string, unknown>;
  return { ...real, generateRandomKeyHex: vi.fn(() => 'abcd1234abcd1234') };
});

// eslint-disable-next-line import/order
import { LiveMatchmaking } from '@/matchmaking/ui/LiveMatchmaking';

beforeEach(() => {
  mockRouter.push.mockReset();
  mockRouter.replace.mockReset();
  mockUseWallet.mockReturnValue({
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
  mockWs.botOfferExpiresInMs = null;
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
    render(<LiveMatchmaking />);
    expect(
      screen.getByRole('heading', { level: 2, name: 'Emparejando…' }),
    ).toBeInTheDocument();
  });

  it('LM.P2 — ws.matchPhase="pending": does NOT show frozen "Buscando oponente…" heading', () => {
    mockWs.matchPhase = 'pending';
    render(<LiveMatchmaking />);
    expect(
      screen.queryByRole('heading', { level: 2, name: 'Buscando oponente…' }),
    ).not.toBeInTheDocument();
  });

  it('LM.P3 — ws.matchPhase="pending": shows subtitle text about preparing duel', () => {
    mockWs.matchPhase = 'pending';
    render(<LiveMatchmaking />);
    expect(
      screen.getByText('Oponente encontrado, preparando duelo…'),
    ).toBeInTheDocument();
  });

  it('LM.P4 — ws.matchPhase="pending": cancel button navigates to /lobby', () => {
    mockWs.matchPhase = 'pending';
    render(<LiveMatchmaking />);
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar y volver al lobby' }));
    expect(mockRouter.push).toHaveBeenCalledWith('/lobby');
  });
});

describe('LiveMatchmaking — pending timeout', () => {
  it('LM.T1 — pending timeout fires after PENDING_TIMEOUT_MS: shows error state with "Volver al lobby"', () => {
    vi.useFakeTimers();
    mockWs.matchPhase = 'pending';

    render(<LiveMatchmaking />);

    // Initially in matching state
    expect(
      screen.getByRole('heading', { level: 2, name: 'Emparejando…' }),
    ).toBeInTheDocument();

    // Advance past the pending timeout (15 seconds)
    act(() => {
      vi.advanceTimersByTime(15_000);
    });

    // Should now show error recovery UI
    expect(screen.getByRole('button', { name: 'Volver al lobby' })).toBeInTheDocument();
    // The "Emparejando…" heading must be gone
    expect(
      screen.queryByRole('heading', { level: 2, name: 'Emparejando…' }),
    ).not.toBeInTheDocument();
  });

  it('LM.T2 — timeout does NOT fire if match:found arrives before deadline (matchPhase transitions to "matched")', () => {
    vi.useFakeTimers();
    mockWs.matchPhase = 'pending';

    const { rerender } = render(<LiveMatchmaking />);

    // Advance halfway through timeout
    act(() => {
      vi.advanceTimersByTime(7_000);
    });

    // Simulate match:found arriving — matchPhase transitions to 'matched'
    mockWs.matchPhase = 'matched';
    mockWs.activeDuelId = 'duel-xyz';
    mockWs.matchedGameType = 0;
    mockWs.opponent = '0xdef0987654321fedcba0987654321fedcba09876';
    rerender(<LiveMatchmaking />);

    // Advance well past the original timeout
    act(() => {
      vi.advanceTimersByTime(15_000);
    });

    // Should be in found state, not error
    expect(
      screen.getByRole('heading', { level: 2, name: '¡Oponente encontrado!' }),
    ).toBeInTheDocument();
  });

  it('LM.T3 — timeout: "Volver al lobby" button click navigates to /lobby', () => {
    vi.useFakeTimers();
    mockWs.matchPhase = 'pending';

    render(<LiveMatchmaking />);

    act(() => {
      vi.advanceTimersByTime(15_000);
    });

    const btn = screen.getByRole('button', { name: 'Volver al lobby' });
    fireEvent.click(btn);
    expect(mockRouter.push).toHaveBeenCalledWith('/lobby');
  });

  it('LM.T4 — no timer leak: timeout clears on unmount without firing', () => {
    vi.useFakeTimers();
    mockWs.matchPhase = 'pending';

    const { unmount } = render(<LiveMatchmaking />);

    act(() => {
      vi.advanceTimersByTime(7_000);
    });

    // Unmount before timeout fires
    unmount();

    // Advance past timeout — should not throw or update state
    act(() => {
      vi.advanceTimersByTime(15_000);
    });

    // No error: test passes if no exception is thrown
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('LiveMatchmaking — hideBalance during matching phase', () => {
  it('LM.H1 — ws.matchPhase="pending" (phase="matching"): nav shows "En juego…" (hideBalance=true)', () => {
    mockWs.matchPhase = 'pending';
    render(<LiveMatchmaking />);
    // hideBalance=true renders "En juego…" and hides the balance amount
    expect(screen.getByText('En juego…')).toBeInTheDocument();
    expect(screen.queryByText('100.00')).not.toBeInTheDocument();
  });

  it('LM.H2 — ws.matchPhase="searching" (phase="searching"): nav shows "En juego…" (hideBalance=true)', () => {
    mockWs.matchPhase = 'searching';
    render(<LiveMatchmaking />);
    expect(screen.getByText('En juego…')).toBeInTheDocument();
    expect(screen.queryByText('100.00')).not.toBeInTheDocument();
  });

  it('LM.H3 — ws.matchPhase="matched" + activeDuelId set (phase="found"): nav shows "En juego…" (hideBalance=true)', () => {
    mockWs.matchPhase = 'matched';
    mockWs.activeDuelId = 'duel-abc';
    mockWs.matchedGameType = 0;
    mockWs.opponent = '0xdef0987654321fedcba0987654321fedcba09876';
    render(<LiveMatchmaking />);
    expect(screen.getByText('En juego…')).toBeInTheDocument();
    expect(screen.queryByText('100.00')).not.toBeInTheDocument();
  });
});
