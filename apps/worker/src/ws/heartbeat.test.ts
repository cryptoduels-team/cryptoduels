/**
 * Heartbeat unit tests.
 *
 * Covers: start/tick/stop lifecycle, dead client termination, alive client ping,
 * and logging of terminated count.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WebSocket } from 'ws';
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

function createMockWs(
  overrides: Partial<{ isAlive: boolean; address: string; readyState: number }> = {},
) {
  return {
    isAlive: overrides.isAlive ?? true,
    address: overrides.address ?? '0xABC',
    readyState: overrides.readyState ?? WebSocket.OPEN,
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

  it('start() begins interval, tick pings alive clients and sets isAlive to false', async () => {
    const ws1 = createMockWs({ isAlive: true });
    const ws2 = createMockWs({ isAlive: true, address: '0xDEF' });
    const sessions = createMockSessionManager([ws1, ws2]);
    const hb = new Heartbeat(sessions);

    hb.start();

    // Advance past 30s interval
    await vi.advanceTimersByTimeAsync(30_000);

    expect(ws1.ping).toHaveBeenCalledOnce();
    expect(ws2.ping).toHaveBeenCalledOnce();
    expect(ws1.isAlive).toBe(false);
    expect(ws2.isAlive).toBe(false);
    expect(ws1.terminate).not.toHaveBeenCalled();
    expect(ws2.terminate).not.toHaveBeenCalled();

    hb.stop();
  });

  it('tick terminates dead clients and removes them from sessions', async () => {
    const deadWs = createMockWs({ isAlive: false, address: '0xDEAD' });
    const aliveWs = createMockWs({ isAlive: true, address: '0xALIVE' });
    const sessions = createMockSessionManager([deadWs, aliveWs]);
    const hb = new Heartbeat(sessions);

    hb.start();
    await vi.advanceTimersByTimeAsync(30_000);

    expect(deadWs.terminate).toHaveBeenCalledOnce();
    expect(sessions.remove).toHaveBeenCalledWith('0xDEAD');
    // Alive one just gets pinged
    expect(aliveWs.ping).toHaveBeenCalledOnce();

    hb.stop();
  });

  it('stop() clears interval so no more ticks fire', async () => {
    const ws = createMockWs({ isAlive: true });
    const sessions = createMockSessionManager([ws]);
    const hb = new Heartbeat(sessions);

    hb.start();
    hb.stop();

    // Advance well past the interval — nothing should fire
    await vi.advanceTimersByTimeAsync(90_000);
    expect(ws.ping).not.toHaveBeenCalled();
  });

  it('logs terminated count when > 0', async () => {
    const dead1 = createMockWs({ isAlive: false, address: '0xD1' });
    const dead2 = createMockWs({ isAlive: false, address: '0xD2' });
    const sessions = createMockSessionManager([dead1, dead2]);
    const hb = new Heartbeat(sessions);

    hb.start();
    await vi.advanceTimersByTimeAsync(30_000);

    expect(logger.info).toHaveBeenCalledWith('heartbeat:terminated', {
      terminated: 2,
      remaining: 0,
    });

    hb.stop();
  });

  // ── H3 keepalive race fix — Pong P0 ──────────────────────────────────
  //
  // Heartbeat must NOT ping a socket that is not yet OPEN, and must NOT
  // re-terminate a socket already in CLOSING/CLOSED. ws.ping() on non-OPEN
  // emits a synchronous 'error' event in ws@8.20.x — for Pong's 30Hz traffic
  // this fires hundreds of times during the reconnect window and pollutes
  // ws:socket_error logs. Counting CLOSING/CLOSED sockets toward the
  // `terminated` metric inflates the gauge and masks real zombie detections.

  it('HB.6: skips ping on CONNECTING socket and does not toggle isAlive', async () => {
    const connectingWs = createMockWs({
      isAlive: true,
      address: '0xCONN',
      readyState: WebSocket.CONNECTING,
    });
    const sessions = createMockSessionManager([connectingWs]);
    const hb = new Heartbeat(sessions);

    hb.start();
    await vi.advanceTimersByTimeAsync(30_000);

    expect(connectingWs.ping).not.toHaveBeenCalled();
    expect(connectingWs.isAlive).toBe(true);

    hb.stop();
  });

  it('HB.7: skips terminate on already-CLOSING socket and does not double-count', async () => {
    const closingWs = createMockWs({
      isAlive: false,
      address: '0xCLOSING',
      readyState: WebSocket.CLOSING,
    });
    const sessions = createMockSessionManager([closingWs]);
    const hb = new Heartbeat(sessions);

    hb.start();
    await vi.advanceTimersByTimeAsync(30_000);

    expect(closingWs.terminate).not.toHaveBeenCalled();
    // Heartbeat must NOT log `terminated` for sockets we did not actually
    // terminate this tick — that pollutes the zombie-count signal.
    expect(logger.info).not.toHaveBeenCalledWith(
      'heartbeat:terminated',
      expect.objectContaining({ terminated: expect.any(Number) }),
    );

    hb.stop();
  });

  it('HB.8: still pings OPEN sockets when mixed with non-OPEN ones', async () => {
    const openWs = createMockWs({
      isAlive: true,
      address: '0xOPEN',
      readyState: WebSocket.OPEN,
    });
    const connectingWs = createMockWs({
      isAlive: true,
      address: '0xCONN',
      readyState: WebSocket.CONNECTING,
    });
    const sessions = createMockSessionManager([openWs, connectingWs]);
    const hb = new Heartbeat(sessions);

    hb.start();
    await vi.advanceTimersByTimeAsync(30_000);

    expect(openWs.ping).toHaveBeenCalledOnce();
    expect(openWs.isAlive).toBe(false);
    expect(connectingWs.ping).not.toHaveBeenCalled();
    expect(connectingWs.isAlive).toBe(true);

    hb.stop();
  });
});
