/**
 * Heartbeat unit tests.
 *
 * Covers: start/tick/stop lifecycle, dead client close(4004) + terminate,
 * alive client ping, and logging of terminated count.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WebSocket } from 'ws';
import { CLOSE_CODES } from './close-codes.js';
import { Heartbeat } from './heartbeat.js';

// ── Mocks ──────────────────────────────────────────────────────────────

import {
  captureWideEvents,
  type WideEventCapture,
} from '../__tests__/factories/wide-event-capture.js';

let capture: WideEventCapture;

// ── Helpers ────────────────────────────────────────────────────────────

function createMockWs(
  overrides: Partial<{ isAlive: boolean; address: string; readyState: number }> = {},
) {
  return {
    isAlive: overrides.isAlive ?? true,
    address: overrides.address ?? '0xABC',
    readyState: overrides.readyState ?? WebSocket.OPEN,
    terminate: vi.fn(),
    close: vi.fn(),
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
    capture = captureWideEvents();
    vi.useFakeTimers();
  });

  afterEach(() => {
    capture.stop();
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

  it('HB.1: sends close(4004) on dead client, removes from sessions, and terminates after 1s', async () => {
    const deadWs = createMockWs({ isAlive: false, address: '0xDEAD' });
    const aliveWs = createMockWs({ isAlive: true, address: '0xALIVE' });
    const sessions = createMockSessionManager([deadWs, aliveWs]);
    const hb = new Heartbeat(sessions);

    hb.start();
    await vi.advanceTimersByTimeAsync(30_000);

    // Close frame sent first (so client knows WHY it's closing)
    expect(deadWs.close).toHaveBeenCalledWith(CLOSE_CODES.HEARTBEAT_TIMEOUT, 'heartbeat timeout');
    expect(sessions.remove).toHaveBeenCalledWith('0xDEAD');
    // Alive one just gets pinged
    expect(aliveWs.ping).toHaveBeenCalledOnce();

    // Advance past the terminate delay
    await vi.advanceTimersByTimeAsync(1_000);
    expect(deadWs.terminate).toHaveBeenCalledOnce();

    hb.stop();
  });

  it('HB.2: pong keeps alive — no close, no terminate', async () => {
    const aliveWs = createMockWs({ isAlive: true, address: '0xPING' });
    const sessions = createMockSessionManager([aliveWs]);
    const hb = new Heartbeat(sessions);

    hb.start();
    await vi.advanceTimersByTimeAsync(30_000);

    expect(aliveWs.ping).toHaveBeenCalledOnce();
    expect(aliveWs.close).not.toHaveBeenCalled();
    expect(aliveWs.terminate).not.toHaveBeenCalled();

    hb.stop();
  });

  it('HB.3: stuck socket is terminated after 1s even if close was not processed', async () => {
    const stuckWs = createMockWs({
      isAlive: false,
      address: '0xSTUCK',
      readyState: WebSocket.OPEN,
    });
    const sessions = createMockSessionManager([stuckWs]);
    const hb = new Heartbeat(sessions);

    hb.start();
    await vi.advanceTimersByTimeAsync(30_000);

    // Close is sent
    expect(stuckWs.close).toHaveBeenCalledWith(CLOSE_CODES.HEARTBEAT_TIMEOUT, 'heartbeat timeout');
    // After 1s, the socket is still OPEN (mock doesn't change state) → terminate
    await vi.advanceTimersByTimeAsync(1_000);
    expect(stuckWs.terminate).toHaveBeenCalledOnce();

    hb.stop();
  });

  // ── H5: CLOSING sockets must terminate (Defect 5 fix) ──────────────
  //
  // After ws.close(), the socket enters CLOSING state. A peer that never
  // completes the handshake will remain in CLOSING forever. The old code
  // only terminated OPEN || CONNECTING, so CLOSING zombies were never
  // killed. The fix changes the guard to !== CLOSED so terminate() fires
  // for CLOSING sockets too.

  it('HB.5: CLOSING dead socket gets terminated after 1s', async () => {
    const closingDeadWs = createMockWs({
      isAlive: false,
      address: '0xCLOSING_DEAD',
      readyState: WebSocket.CLOSING,
    });
    const sessions = createMockSessionManager([closingDeadWs]);
    const hb = new Heartbeat(sessions);

    hb.start();
    await vi.advanceTimersByTimeAsync(30_000);

    // Close is sent (may no-op on CLOSING, but must be attempted)
    expect(closingDeadWs.close).toHaveBeenCalledWith(
      CLOSE_CODES.HEARTBEAT_TIMEOUT,
      'heartbeat timeout',
    );
    expect(sessions.remove).toHaveBeenCalledWith('0xCLOSING_DEAD');

    // After 1s, terminate MUST fire (the fix: !== CLOSED guard)
    await vi.advanceTimersByTimeAsync(1_000);
    expect(closingDeadWs.terminate).toHaveBeenCalledOnce();

    hb.stop();
  });

  it('HB.5b: CLOSING alive socket gets pinged (alive check)', async () => {
    const closingAliveWs = createMockWs({
      isAlive: true,
      address: '0xCLOSING_ALIVE',
      readyState: WebSocket.CLOSING,
    });
    const sessions = createMockSessionManager([closingAliveWs]);
    const hb = new Heartbeat(sessions);

    hb.start();
    await vi.advanceTimersByTimeAsync(30_000);

    // Alive → just pinged (close/terminate only for !isAlive)
    expect(closingAliveWs.ping).toHaveBeenCalledOnce();
    expect(closingAliveWs.isAlive).toBe(false);
    expect(closingAliveWs.close).not.toHaveBeenCalled();
    expect(closingAliveWs.terminate).not.toHaveBeenCalled();

    hb.stop();
  });

  // ── CLOSED skip ─────────────────────────────────────────────────────

  it('HB.4: skips CLOSE/CLOSED sockets — no close, no terminate', async () => {
    const closedWs = createMockWs({
      isAlive: false,
      address: '0xCLOSED',
      readyState: WebSocket.CLOSED,
    });
    const sessions = createMockSessionManager([closedWs]);
    const hb = new Heartbeat(sessions);

    hb.start();
    await vi.advanceTimersByTimeAsync(30_000);

    expect(closedWs.close).not.toHaveBeenCalled();
    expect(closedWs.terminate).not.toHaveBeenCalled();
    expect(closedWs.ping).not.toHaveBeenCalled();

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

    expect(capture.fields('info', 'heartbeat:terminated')).toContainEqual({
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

  it('HB.6: pings CONNECTING socket if alive (it is alive)', async () => {
    const connectingWs = createMockWs({
      isAlive: true,
      address: '0xCONN',
      readyState: WebSocket.CONNECTING,
    });
    const sessions = createMockSessionManager([connectingWs]);
    const hb = new Heartbeat(sessions);

    hb.start();
    await vi.advanceTimersByTimeAsync(30_000);

    // CONNECTING is not CLOSED → enters heartbeat → isAlive=true → gets pinged
    expect(connectingWs.ping).toHaveBeenCalledOnce();
    expect(connectingWs.isAlive).toBe(false);

    hb.stop();
  });

  it('HB.7: CONNECTING dead socket gets close + terminate', async () => {
    const connectingDeadWs = createMockWs({
      isAlive: false,
      address: '0xCONN_DEAD',
      readyState: WebSocket.CONNECTING,
    });
    const sessions = createMockSessionManager([connectingDeadWs]);
    const hb = new Heartbeat(sessions);

    hb.start();
    await vi.advanceTimersByTimeAsync(30_000);

    // CONNECTING is not CLOSED → enters heartbeat → !isAlive → close + terminate
    expect(connectingDeadWs.close).toHaveBeenCalledWith(
      CLOSE_CODES.HEARTBEAT_TIMEOUT,
      'heartbeat timeout',
    );
    expect(sessions.remove).toHaveBeenCalledWith('0xCONN_DEAD');

    await vi.advanceTimersByTimeAsync(1_000);
    expect(connectingDeadWs.terminate).toHaveBeenCalledOnce();

    hb.stop();
  });

  it('HB.8: still pings OPEN sockets when mixed with non-CLOSED ones', async () => {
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
    expect(connectingWs.ping).toHaveBeenCalledOnce();
    expect(connectingWs.isAlive).toBe(false);

    hb.stop();
  });

  it('HB.7: a socket that throws on ping does not stop the loop or the process', () => {
    const broken = createMockWs({ address: '0xBROKEN' });
    broken.ping.mockImplementation(() => {
      throw new Error('WebSocket is not open: readyState 3 (CLOSED)');
    });
    const healthy = createMockWs({ address: '0xHEALTHY' });
    const heartbeat = new Heartbeat(createMockSessionManager([broken, healthy]));

    // The whole point: no throw escapes tick(), and the socket after the broken
    // one is still serviced. Before this guard one dead socket killed the
    // interval callback, and with it every remaining connection.
    expect(() => heartbeat.tick()).not.toThrow();
    expect(healthy.ping).toHaveBeenCalledTimes(1);
    expect(capture.fields('warn', 'heartbeat:socket_failed')).toContainEqual(
      expect.objectContaining({ address: '0xBROKEN' }),
    );
  });
});
