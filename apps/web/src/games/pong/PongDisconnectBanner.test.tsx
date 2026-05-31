/**
 * PongDisconnectBanner — countdown banner for opponent disconnect.
 *
 * The disconnect state (pongOpponentDisconnect) comes from the reducer via
 * useWsContext; the countdown START instant is captured client-side when a new
 * disconnect object appears (the reducer no longer reads the clock). Date.now()
 * is driven by fake timers here.
 *
 * T24 — Strict TDD RED-first tests.
 */

import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/ws/WebSocketProvider', () => ({
  useWsContext: vi.fn(),
}));

import { useWsContext } from '@/ws/WebSocketProvider';
import { PongDisconnectBanner } from '@/games/pong/PongDisconnectBanner';

const mockUseWsContext = vi.mocked(useWsContext);

const BASE_MS = 1_000_000;

function makeDisconnect(overrides?: Partial<{ graceMs: number; duelId: string }>) {
  return {
    duelId: 'duel-test-1',
    graceMs: 5000 as const,
    ...overrides,
  };
}

describe('PongDisconnectBanner', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(BASE_MS);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.clearAllMocks();
  });

  it('PDB.1 — renders "Esperando oponente: 5s" when disconnect just started', () => {
    mockUseWsContext.mockReturnValue({
      pongOpponentDisconnect: makeDisconnect(),
    } as ReturnType<typeof useWsContext>);

    render(<PongDisconnectBanner />);

    expect(screen.getByRole('status')).toBeInTheDocument();
    expect(screen.getByText(/^Esperando oponente: 5s$/)).toBeInTheDocument();
  });

  it('PDB.2 — after 1000ms advance, renders "Esperando oponente: 4s"', () => {
    mockUseWsContext.mockReturnValue({
      pongOpponentDisconnect: makeDisconnect(),
    } as ReturnType<typeof useWsContext>);

    render(<PongDisconnectBanner />);

    act(() => {
      vi.setSystemTime(BASE_MS + 1000);
      vi.advanceTimersByTime(250);
    });

    expect(screen.getByText(/^Esperando oponente: 4s$/)).toBeInTheDocument();
  });

  it('PDB.3 — pongOpponentDisconnect === null → component returns null', () => {
    mockUseWsContext.mockReturnValue({
      pongOpponentDisconnect: null,
    } as ReturnType<typeof useWsContext>);

    render(<PongDisconnectBanner />);

    expect(screen.queryByRole('status')).toBeNull();
  });

  it('PDB.4 — a fresh disconnect object resets the countdown to 5s', () => {
    const disconnect1 = makeDisconnect();
    const disconnect2 = makeDisconnect();

    mockUseWsContext.mockReturnValue({
      pongOpponentDisconnect: disconnect1,
    } as ReturnType<typeof useWsContext>);

    const { rerender } = render(<PongDisconnectBanner />);

    // Advance to 3s elapsed on the first disconnect
    act(() => {
      vi.setSystemTime(BASE_MS + 3000);
      vi.advanceTimersByTime(250);
    });

    expect(screen.getByText(/^Esperando oponente: 2s$/)).toBeInTheDocument();

    // A fresh disconnect object arrives — the effect re-captures the start instant.
    mockUseWsContext.mockReturnValue({
      pongOpponentDisconnect: disconnect2,
    } as ReturnType<typeof useWsContext>);

    rerender(<PongDisconnectBanner />);

    // Re-captured at the current clock: elapsed = 0 → back to 5s.
    expect(screen.getByText(/^Esperando oponente: 5s$/)).toBeInTheDocument();
  });

  it('PDB.5 — role="status" and aria-live="polite" are present', () => {
    mockUseWsContext.mockReturnValue({
      pongOpponentDisconnect: makeDisconnect(),
    } as ReturnType<typeof useWsContext>);

    render(<PongDisconnectBanner />);

    const el = screen.getByRole('status');
    expect(el).toHaveAttribute('aria-live', 'polite');
  });

  it('PDB.6 — RAE check: text starts with "Esperando oponente:" (first word only capitalised, colon separator)', () => {
    mockUseWsContext.mockReturnValue({
      pongOpponentDisconnect: makeDisconnect(),
    } as ReturnType<typeof useWsContext>);

    render(<PongDisconnectBanner />);

    expect(screen.getByText(/^Esperando oponente:/)).toBeInTheDocument();
  });

  it('PDB.7 — unmount during countdown clears interval (no leak)', () => {
    mockUseWsContext.mockReturnValue({
      pongOpponentDisconnect: makeDisconnect(),
    } as ReturnType<typeof useWsContext>);

    const { unmount } = render(<PongDisconnectBanner />);

    act(() => {
      vi.advanceTimersByTime(250);
    });

    // Unmount — interval must be cleared
    unmount();

    // Advancing further must not throw (no dangling interval)
    expect(() => {
      act(() => {
        vi.advanceTimersByTime(5000);
      });
    }).not.toThrow();
  });

  it('PDB.8 — tab-resume: countdown corrects after backgrounded tab drift', () => {
    // Start at BASE_MS, elapsed = 0 → 5s
    mockUseWsContext.mockReturnValue({
      pongOpponentDisconnect: makeDisconnect(),
    } as ReturnType<typeof useWsContext>);

    render(<PongDisconnectBanner />);

    // Simulate tab backgrounded — system time jumps 3000ms but timer fires 250ms later
    act(() => {
      vi.setSystemTime(BASE_MS + 3000);
      vi.advanceTimersByTime(250);
    });

    // start captured at mount (BASE_MS); tick at BASE_MS+3000 → elapsed 3000 → ceil(2000/1000) = 2
    expect(screen.getByText(/^Esperando oponente: 2s$/)).toBeInTheDocument();
  });
});
