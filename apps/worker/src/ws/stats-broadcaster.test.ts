/**
 * StatsBroadcaster unit tests.
 *
 * Covers: start lifecycle, broadcast to OPEN sessions, debounce coalescing,
 * stop cleanup, and skip-when-empty behavior.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WebSocket } from 'ws';
import { StatsBroadcaster } from './stats-broadcaster.js';

// ── Mocks ──────────────────────────────────────────────────────────────

// ── Helpers ────────────────────────────────────────────────────────────

function createMockQueue(
  overrides: Partial<{
    totalWaiting: number;
    totalInDuel: number;
  }> = {},
) {
  return {
    getTotalWaiting: vi.fn().mockResolvedValue(overrides.totalWaiting ?? 3),
    getTotalInDuel: vi.fn().mockResolvedValue(overrides.totalInDuel ?? 2),
    queueDepth: vi.fn().mockResolvedValue(1),
  } as unknown as import('../infra/interfaces.js').IMatchmakingQueue;
}

function createMockSessions(entries: [string, { readyState: number }][]) {
  const notifyPlayer = vi.fn();
  const notifyPlayers = vi.fn();
  return {
    onlineCount: entries.length,
    entries: vi.fn(() => entries[Symbol.iterator]()),
    notifyPlayer,
    notifyPlayers,
  } as unknown as import('../infra/interfaces.js').ISessionManager;
}

/**
 * Mock TypedEventBus that exposes the underlying `vi.fn()` for `on` and the
 * captured unsubscribe spy. Tests need to access `.mock.calls` on `on` to
 * inspect subscription args, and `_unsub` to verify unsubscribe was called.
 *
 * The intersection in the return type preserves Mock identity at the call
 * site; only the production code receives the cast `TypedEventBus`.
 */
type MockBus = import('../infra/event-bus.js').TypedEventBus & {
  on: ReturnType<typeof vi.fn>;
  _unsub: ReturnType<typeof vi.fn>;
};

function createMockBus(): MockBus {
  const unsub = vi.fn();
  const on = vi.fn().mockReturnValue(unsub);
  return {
    on,
    _unsub: unsub,
  } as unknown as MockBus;
}

// ── Tests ──────────────────────────────────────────────────────────────

describe('StatsBroadcaster', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.clearAllMocks();
  });

  it('start() creates interval and subscribes to MatchmakingUpdated', () => {
    const queue = createMockQueue();
    const sessions = createMockSessions([]);
    const bus = createMockBus();
    const broadcaster = new StatsBroadcaster(queue, sessions, bus);

    broadcaster.start();

    expect(bus.on).toHaveBeenCalledWith('MatchmakingUpdated', expect.any(Function));

    broadcaster.stop();
  });

  it('broadcastAll sends stats once via the serialize-once broadcast path, skipping non-OPEN', async () => {
    const openWs = { readyState: WebSocket.OPEN };
    const closedWs = { readyState: WebSocket.CLOSED };
    const sessions = createMockSessions([
      ['0xOpen', openWs],
      ['0xClosed', closedWs],
    ]);
    const queue = createMockQueue({ totalWaiting: 5, totalInDuel: 2 });
    const bus = createMockBus();
    const broadcaster = new StatsBroadcaster(queue, sessions, bus);

    broadcaster.start();

    // Trigger the interval
    await vi.advanceTimersByTimeAsync(5_000);

    // Serialize-once broadcast: a single notifyPlayers call with only the OPEN
    // address (payload is JSON.stringify-ed once, not once per session).
    expect(sessions.notifyPlayers).toHaveBeenCalledTimes(1);
    expect(sessions.notifyPlayers).toHaveBeenCalledWith(['0xOpen'], {
      type: 'matchmaking:stats',
      payload: {
        totalWaiting: 5,
        totalInDuel: 2,
        online: 2,
      },
    });
    // The per-player path is no longer used by the broadcaster
    expect(sessions.notifyPlayer).not.toHaveBeenCalled();

    broadcaster.stop();
  });

  it('debounce coalesces rapid MatchmakingUpdated events into 1 broadcast', async () => {
    const sessions = createMockSessions([['0xA', { readyState: WebSocket.OPEN }]]);
    const queue = createMockQueue({ totalWaiting: 1 });
    const bus = createMockBus();
    const broadcaster = new StatsBroadcaster(queue, sessions, bus);

    broadcaster.start();

    // Get the MatchmakingUpdated callback
    const callback = bus.on.mock.calls[0][1] as () => void;

    // Fire event 5 times rapidly
    callback();
    callback();
    callback();
    callback();
    callback();

    // Advance past debounce (100ms)
    await vi.advanceTimersByTimeAsync(100);

    // Should only have broadcast once (from the debounced event)
    // getTotalWaiting called once for the debounced broadcast
    expect(queue.getTotalWaiting).toHaveBeenCalledTimes(1);

    broadcaster.stop();
  });

  it('stop() clears interval, timeout, and unsubscribes', async () => {
    const sessions = createMockSessions([['0xA', { readyState: WebSocket.OPEN }]]);
    const queue = createMockQueue({ totalWaiting: 2 });
    const bus = createMockBus();
    const broadcaster = new StatsBroadcaster(queue, sessions, bus);

    broadcaster.start();

    // Trigger a debounce so there's a pending timeout
    const callback = bus.on.mock.calls[0][1] as () => void;
    callback();

    broadcaster.stop();

    // Verify unsubscribe was called
    expect(bus._unsub).toHaveBeenCalled();

    // Advance timers — nothing should fire after stop
    await vi.advanceTimersByTimeAsync(10_000);
    expect(queue.getTotalWaiting).not.toHaveBeenCalled();
  });

  it('broadcastAll skips when totalWaiting is 0', async () => {
    const sessions = createMockSessions([['0xA', { readyState: WebSocket.OPEN }]]);
    const queue = createMockQueue({ totalWaiting: 0 });
    const bus = createMockBus();
    const broadcaster = new StatsBroadcaster(queue, sessions, bus);

    broadcaster.start();

    await vi.advanceTimersByTimeAsync(5_000);

    // getTotalWaiting returns 0, so no broadcast
    expect(sessions.notifyPlayer).not.toHaveBeenCalled();
    expect(sessions.notifyPlayers).not.toHaveBeenCalled();
    // getTotalInDuel should NOT even be called (early return)
    expect(queue.getTotalInDuel).not.toHaveBeenCalled();

    broadcaster.stop();
  });
});
