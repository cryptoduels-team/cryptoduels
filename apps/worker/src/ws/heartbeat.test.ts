/**
 * Heartbeat unit tests.
 *
 * Covers: start/tick/stop lifecycle, dead client termination, alive client ping,
 * and logging of terminated count.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Heartbeat } from './heartbeat.js';

// ── Mocks ──────────────────────────────────────────────────────────────

vi.mock('../logger.js', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

import { logger } from '../logger.js';

// ── Helpers ────────────────────────────────────────────────────────────

function createMockWs(overrides: Partial<{ isAlive: boolean; address: string }> = {}) {
  return {
    isAlive: overrides.isAlive ?? true,
    address: overrides.address ?? '0xABC',
    terminate: vi.fn(),
    ping: vi.fn(),
  };
}

function createMockSessionManager(clients: ReturnType<typeof createMockWs>[]) {
  return {
    values: vi.fn(() => clients[Symbol.iterator]()),
    remove: vi.fn(),
  } as unknown as import('./sessions.js').SessionManager;
}

// ── Tests ──────────────────────────────────────────────────────────────

describe('Heartbeat', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.clearAllMocks();
  });

  it('start() begins interval, tick pings alive clients and sets isAlive to false', () => {
    const ws1 = createMockWs({ isAlive: true });
    const ws2 = createMockWs({ isAlive: true, address: '0xDEF' });
    const sessions = createMockSessionManager([ws1, ws2]);
    const hb = new Heartbeat(sessions);

    hb.start();

    // Advance past 30s interval
    vi.advanceTimersByTime(30_000);

    expect(ws1.ping).toHaveBeenCalledOnce();
    expect(ws2.ping).toHaveBeenCalledOnce();
    expect(ws1.isAlive).toBe(false);
    expect(ws2.isAlive).toBe(false);
    expect(ws1.terminate).not.toHaveBeenCalled();
    expect(ws2.terminate).not.toHaveBeenCalled();

    hb.stop();
  });

  it('tick terminates dead clients and removes them from sessions', () => {
    const deadWs = createMockWs({ isAlive: false, address: '0xDEAD' });
    const aliveWs = createMockWs({ isAlive: true, address: '0xALIVE' });
    const sessions = createMockSessionManager([deadWs, aliveWs]);
    const hb = new Heartbeat(sessions);

    hb.start();
    vi.advanceTimersByTime(30_000);

    expect(deadWs.terminate).toHaveBeenCalledOnce();
    expect(sessions.remove).toHaveBeenCalledWith('0xDEAD');
    // Alive one just gets pinged
    expect(aliveWs.ping).toHaveBeenCalledOnce();

    hb.stop();
  });

  it('stop() clears interval so no more ticks fire', () => {
    const ws = createMockWs({ isAlive: true });
    const sessions = createMockSessionManager([ws]);
    const hb = new Heartbeat(sessions);

    hb.start();
    hb.stop();

    // Advance well past the interval — nothing should fire
    vi.advanceTimersByTime(90_000);
    expect(ws.ping).not.toHaveBeenCalled();
  });

  it('logs terminated count when > 0', () => {
    const dead1 = createMockWs({ isAlive: false, address: '0xD1' });
    const dead2 = createMockWs({ isAlive: false, address: '0xD2' });
    const sessions = createMockSessionManager([dead1, dead2]);
    const hb = new Heartbeat(sessions);

    hb.start();
    vi.advanceTimersByTime(30_000);

    expect(logger.info).toHaveBeenCalledWith('heartbeat:terminated', {
      terminated: 2,
      remaining: 0,
    });

    hb.stop();
  });
});
