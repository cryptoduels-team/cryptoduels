/**
 * ClockTicker unit tests — drives server-authoritative time control.
 *
 * Tests cover: interval creation, idempotency, error handling,
 * stop behavior, and safe multiple stops.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ClockTicker } from './clock-ticker.js';

vi.mock('../logger.js', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
    fatal: vi.fn(),
  },
}));

afterEach(() => {
  vi.useRealTimers();
});

function mockManager() {
  return {
    tickClocks: vi.fn(),
  };
}

describe('ClockTicker', () => {
  let manager: ReturnType<typeof mockManager>;
  let ticker: ClockTicker;

  beforeEach(() => {
    vi.useFakeTimers();
    manager = mockManager();
    ticker = new ClockTicker(manager as unknown as import('./game-manager.js').ChessGameManager);
  });

  it('start() calls manager.tickClocks every 1000ms', () => {
    ticker.start();

    vi.advanceTimersByTime(3_000);

    expect(manager.tickClocks).toHaveBeenCalledTimes(3);
  });

  it('start() is idempotent — second call does not create duplicate interval', () => {
    ticker.start();
    ticker.start(); // should be ignored

    vi.advanceTimersByTime(3_000);

    // Still only 3 calls, not 6
    expect(manager.tickClocks).toHaveBeenCalledTimes(3);
  });

  it('error in tickClocks is caught and logged, does not crash', () => {
    manager.tickClocks.mockImplementation(() => {
      throw new Error('tick boom');
    });

    ticker.start();

    // Should not throw
    expect(() => vi.advanceTimersByTime(2_000)).not.toThrow();
    // tickClocks was still called
    expect(manager.tickClocks).toHaveBeenCalledTimes(2);
  });

  it('stop() clears interval', () => {
    ticker.start();
    vi.advanceTimersByTime(1_000);
    expect(manager.tickClocks).toHaveBeenCalledTimes(1);

    ticker.stop();
    vi.advanceTimersByTime(3_000);

    // No more calls after stop
    expect(manager.tickClocks).toHaveBeenCalledTimes(1);
  });

  it('stop() is safe to call multiple times', () => {
    ticker.start();
    ticker.stop();
    expect(() => ticker.stop()).not.toThrow();
    expect(() => ticker.stop()).not.toThrow();
  });
});
