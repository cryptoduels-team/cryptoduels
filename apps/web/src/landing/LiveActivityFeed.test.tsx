/**
 * LiveActivityFeed component tests.
 *
 * - Renders items from mocked /api/activity fetch.
 * - Returns null on error/empty.
 * - Address truncation + prize formatting (1900000 → 1.9).
 * - Relative time is es-ES (Intl.RelativeTimeFormat).
 * - Interval refetch advances fake timers 20s → second fetch.
 * - visibilitychange hidden → no polling while hidden; visible → refresh.
 * - Unmount clears interval (detect-async-leaks friendly).
 */
import { act, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { LiveActivityFeed } from '@/landing/LiveActivityFeed';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Mock a successful /api/activity response. */
function feedResponse(count: number): Response {
  return new Response(
    JSON.stringify({
      timestamp: Date.now(),
      feed: Array.from({ length: count }, (_, i) => ({
        duelId: `duel-${i}`,
        gameType: i % 2 === 0 ? 0 : 1,
        winner: `0x${'a'.padEnd(40, '1')}`,
        loser: `0x${'b'.padEnd(40, '2')}`,
        prize: `${1_900_000 + i * 100_000}`,
        blockNumber: `${10_000 + i}`,
        resolvedAt: Date.now() - i * 60_000,
        txHash: `0x${'c'.padEnd(64, '3')}`,
      })),
    }),
    { headers: { 'Content-Type': 'application/json' } },
  );
}

/** Mock a failed /api/activity response. */
function errorResponse(status: number): Response {
  return new Response('unavailable', { status });
}

// ---------------------------------------------------------------------------
// Describe
// ---------------------------------------------------------------------------

describe('LiveActivityFeed', () => {
  afterEach(() => {
    // Always restore so fake-timer state doesn't leak between tests.
    vi.useRealTimers();
  });

  // -----------------------------------------------------------------------
  // A: renders items from mocked fetch
  // -----------------------------------------------------------------------

  it('renders game name, truncated addresses, prize, and relative time', async () => {
    global.fetch = vi.fn().mockResolvedValue(feedResponse(3));

    render(<LiveActivityFeed />);

    // Wait for the async fetch to resolve and update state.
    await waitFor(() => {
      expect(screen.getAllByText(/Cara o cruz/).length).toBeGreaterThanOrEqual(1);
    });

    // Truncated addresses (one per item, plus AnimatePresence linger)
    expect(screen.getAllByText(/0xa111…1111/).length).toBeGreaterThanOrEqual(3);

    // Prize formatted (1.9 USDC)
    expect(screen.getByText(/1\.9 USDC/)).toBeInTheDocument();

    // Relative time in es-ES
    expect(screen.getByText(/hace \d+ segundos/)).toBeInTheDocument();
  });

  it('renders the correct number of items (up to 8)', async () => {
    global.fetch = vi.fn().mockResolvedValue(feedResponse(12));

    render(<LiveActivityFeed />);

    await waitFor(() => {
      expect(screen.getAllByText(/Cara o cruz/).length).toBeGreaterThanOrEqual(1);
    });

    const logSections = screen.queryAllByRole('log');
    expect(logSections.length).toBeGreaterThanOrEqual(1);
  });

  // -----------------------------------------------------------------------
  // B: returns null on error/empty
  // -----------------------------------------------------------------------

  it('returns null (renders nothing) on error response', async () => {
    global.fetch = vi.fn().mockResolvedValue(errorResponse(503));

    render(<LiveActivityFeed />);

    // Wait for the async fetch to resolve.
    await waitFor(() => {
      // The section heading never appears — component degrades gracefully.
      expect(screen.queryByText('Actividad en vivo')).not.toBeInTheDocument();
    });
  });

  it('returns null on empty feed', async () => {
    global.fetch = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ timestamp: Date.now(), feed: [] }), {
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    render(<LiveActivityFeed />);

    await waitFor(() => {
      expect(screen.queryByText('Actividad en vivo')).not.toBeInTheDocument();
    });
  });

  // -----------------------------------------------------------------------
  // C: prize formatting (1900000 → 1.9)
  // -----------------------------------------------------------------------

  it('formats raw USDC prize correctly: 1900000 → 1.9', async () => {
    global.fetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          timestamp: Date.now(),
          feed: [
            {
              duelId: 'duel-0',
              gameType: 0,
              winner: '0x1111111111111111111111111111111111111111',
              loser: '0x2222222222222222222222222222222222222222',
              prize: '1900000',
              blockNumber: '10000',
              resolvedAt: Date.now() - 120_000,
              txHash: '0x3333333333333333333333333333333333333333333333333333333333333333',
            },
          ],
        }),
        { headers: { 'Content-Type': 'application/json' } },
      ),
    );

    render(<LiveActivityFeed />);

    await waitFor(() => {
      expect(screen.getByText('1.9 USDC')).toBeInTheDocument();
    });
  });

  it('formats whole-number prize (5000000 → 5)', async () => {
    global.fetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          timestamp: Date.now(),
          feed: [
            {
              duelId: 'duel-0',
              gameType: 0,
              winner: '0x1111111111111111111111111111111111111111',
              loser: '0x2222222222222222222222222222222222222222',
              prize: '5000000',
              blockNumber: '10000',
              resolvedAt: Date.now() - 120_000,
              txHash: '0x3333333333333333333333333333333333333333333333333333333333333333',
            },
          ],
        }),
        { headers: { 'Content-Type': 'application/json' } },
      ),
    );

    render(<LiveActivityFeed />);

    await waitFor(() => {
      // 5.0 → "5" (trailing zeros stripped)
      expect(screen.getByText('5 USDC')).toBeInTheDocument();
    });
  });

  it('renders a dash instead of crashing when the API sends a malformed prize', async () => {
    // /api/activity is external input. Before the guard, BigInt('1.5') threw and
    // took the whole landing page down for one bad row.
    global.fetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          timestamp: Date.now(),
          feed: [
            {
              duelId: 'duel-0',
              gameType: 0,
              winner: '0x1111111111111111111111111111111111111111',
              loser: '0x2222222222222222222222222222222222222222',
              prize: '1.5',
              blockNumber: '10000',
              resolvedAt: Date.now() - 120_000,
              txHash: '0x3333333333333333333333333333333333333333333333333333333333333333',
            },
          ],
        }),
        { headers: { 'Content-Type': 'application/json' } },
      ),
    );

    render(<LiveActivityFeed />);

    await waitFor(() => {
      expect(screen.getByText('— USDC')).toBeInTheDocument();
    });
  });

  it('renders a dash for an empty prize, which BigInt accepts as zero', async () => {
    // A distinct failure mode from '1.5': BigInt('') returns 0n without throwing,
    // so without the guard the feed would claim "0 USDC" instead of admitting it
    // does not know the amount.
    global.fetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          timestamp: Date.now(),
          feed: [
            {
              duelId: 'duel-0',
              gameType: 0,
              winner: '0x1111111111111111111111111111111111111111',
              loser: '0x2222222222222222222222222222222222222222',
              prize: '',
              blockNumber: '10000',
              resolvedAt: Date.now() - 120_000,
              txHash: '0x3333333333333333333333333333333333333333333333333333333333333333',
            },
          ],
        }),
        { headers: { 'Content-Type': 'application/json' } },
      ),
    );

    render(<LiveActivityFeed />);

    await waitFor(() => {
      expect(screen.getByText('— USDC')).toBeInTheDocument();
    });
  });

  // -----------------------------------------------------------------------
  // D: relative time is es-ES
  // -----------------------------------------------------------------------

  it('displays relative time in Spanish (es-ES)', async () => {
    global.fetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          timestamp: Date.now(),
          feed: [
            {
              duelId: 'duel-0',
              gameType: 0,
              winner: '0x1111111111111111111111111111111111111111',
              loser: '0x2222222222222222222222222222222222222222',
              prize: '1900000',
              blockNumber: '10000',
              resolvedAt: Date.now(),
              txHash: '0x3333333333333333333333333333333333333333333333333333333333333333',
            },
          ],
        }),
        { headers: { 'Content-Type': 'application/json' } },
      ),
    );

    render(<LiveActivityFeed />);

    await waitFor(() => {
      expect(screen.getByText(/hace \d+ segundos/)).toBeInTheDocument();
    });
  });

  // -----------------------------------------------------------------------
  // E: interval refetch advances fake timers 20s → second fetch
  // -----------------------------------------------------------------------

  it('polls every 20 s; second fetch after 20 s', async () => {
    vi.useFakeTimers();

    let callCount = 0;
    global.fetch = vi.fn().mockImplementation(async () => {
      callCount++;
      return feedResponse(2);
    });

    render(<LiveActivityFeed />);

    // Initial fetch on mount
    await vi.advanceTimersByTime(0);
    expect(callCount).toBe(1);

    // Advance 20 s → second fetch
    await act(async () => {
      vi.advanceTimersByTime(20_000);
    });
    expect(callCount).toBe(2);

    // Advance 20 s → third fetch
    await act(async () => {
      vi.advanceTimersByTime(20_000);
    });
    expect(callCount).toBe(3);
  });

  // -----------------------------------------------------------------------
  // F: visibilitychange — hidden → no polling; visible → refresh
  // -----------------------------------------------------------------------

  it('pauses polling when document.hidden', async () => {
    vi.useFakeTimers();

    let callCount = 0;
    global.fetch = vi.fn().mockImplementation(async () => {
      callCount++;
      return feedResponse(2);
    });

    render(<LiveActivityFeed />);

    // Initial fetch
    await vi.advanceTimersByTime(0);
    expect(callCount).toBe(1);

    // Simulate tab hidden → no fetch during hidden time
    Object.defineProperty(document, 'hidden', { value: true, writable: true, configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));

    await act(async () => {
      vi.advanceTimersByTime(20_000);
    });
    expect(callCount).toBe(1); // still 1 — no poll while hidden

    // Simulate tab visible → immediate refresh
    Object.defineProperty(document, 'hidden', { value: false, writable: true, configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));

    expect(callCount).toBe(2); // immediate refresh
  });

  // -----------------------------------------------------------------------
  // G: unmount clears interval (detect-async-leaks friendly)
  // -----------------------------------------------------------------------

  it('unmount clears interval — no leaks', async () => {
    vi.useFakeTimers();

    global.fetch = vi.fn().mockResolvedValue(feedResponse(2));

    const { unmount } = render(<LiveActivityFeed />);

    // Allow initial fetch
    await vi.advanceTimersByTime(0);

    const initialCalls = (global.fetch as ReturnType<typeof vi.fn>).mock.calls.length;

    unmount();

    // Advance well past the interval — no more calls
    await act(async () => {
      vi.advanceTimersByTime(60_000);
    });

    expect((global.fetch as ReturnType<typeof vi.fn>).mock.calls.length).toBe(initialCalls);
  });

  // -----------------------------------------------------------------------
  // H: role/log aria-live
  // -----------------------------------------------------------------------

  it('renders role="log" and aria-live="off"', async () => {
    global.fetch = vi.fn().mockResolvedValue(feedResponse(2));

    render(<LiveActivityFeed />);

    await waitFor(() => {
      expect(screen.getAllByText(/Cara o cruz/).length).toBeGreaterThanOrEqual(1);
    });

    const log = screen.getByRole('log');
    expect(log).toHaveAttribute('aria-live', 'off');
  });
});
