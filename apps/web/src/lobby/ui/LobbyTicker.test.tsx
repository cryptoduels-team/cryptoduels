/**
 * LobbyTicker — live counters.
 *
 * The rule under test (design/HANDOFF-v2.md §6.7): the counters come from real
 * metrics, and when they cannot be measured the ticker does not render. A
 * plausible zero would be worse than no ticker at all.
 */

import { render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LobbyTicker } from './LobbyTicker';

function jsonResponse(body: unknown, init?: ResponseInit) {
  return new Response(JSON.stringify(body), {
    headers: { 'Content-Type': 'application/json' },
    ...init,
  });
}

const goodPayload = {
  timestamp: Date.now(),
  stats: {
    activeDuels: 1284,
    queued: 23,
    escrowUsdc: 38420,
    resolvedToday: 12907,
    avgResolutionMs: 8400,
  },
};

describe('LobbyTicker', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('LT.1 — renders the four counters with their labels when data is real', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => jsonResponse(goodPayload)),
    );

    render(<LobbyTicker />);

    await waitFor(() => {
      expect(screen.getByRole('status', { name: 'Estado del juego en vivo' })).toBeInTheDocument();
    });
    // The four figures and their order come from the master design (frame 04).
    expect(screen.getByText('En juego')).toBeInTheDocument();
    expect(screen.getByText('1.284')).toBeInTheDocument();
    expect(screen.getByText('En escrow')).toBeInTheDocument();
    expect(screen.getByText('38.420 USDC')).toBeInTheDocument();
    expect(screen.getByText('Resueltos hoy')).toBeInTheDocument();
    expect(screen.getByText('12.907')).toBeInTheDocument();
    expect(screen.getByText('Media')).toBeInTheDocument();
    expect(screen.getByText('8,4 s')).toBeInTheDocument();
  });

  it('LT.2 — renders nothing when the endpoint fails (no invented zero)', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => jsonResponse({ error: 'unavailable' }, { status: 503 })),
    );

    const { container } = render(<LobbyTicker />);

    await waitFor(() => {
      expect(container).toBeEmptyDOMElement();
    });
    expect(screen.queryByText('En juego')).toBeNull();
    // The number a fabricated ticker would show:
    expect(screen.queryByText('0')).toBeNull();
  });

  it('LT.3 — rejects a payload with a numeric string and stays hidden', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        jsonResponse({
          timestamp: Date.now(),
          stats: {
            activeDuels: 2,
            queued: 1,
            escrowUsdc: 3,
            resolvedToday: 1234,
            avgResolutionMs: null,
          },
        }),
      ),
    );

    const { container } = render(<LobbyTicker />);

    await waitFor(() => {
      expect(container).toBeEmptyDOMElement();
    });
  });

  it('LT.4 — stops polling while the tab is hidden and refreshes on return', async () => {
    const fetchMock = vi.fn(async () => jsonResponse(goodPayload));
    vi.stubGlobal('fetch', fetchMock);

    render(<LobbyTicker />);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));

    // Hide the tab, then let a poll interval elapse: no extra call.
    Object.defineProperty(document, 'hidden', { configurable: true, value: true });
    document.dispatchEvent(new Event('visibilitychange'));
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // Back to visible: immediate refresh, no waiting for the interval.
    Object.defineProperty(document, 'hidden', { configurable: true, value: false });
    document.dispatchEvent(new Event('visibilitychange'));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
  });
});
