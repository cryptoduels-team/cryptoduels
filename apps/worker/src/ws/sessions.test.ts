/**
 * SessionManager + Heartbeat tests — session lifecycle, notification, and ping/pong.
 *
 * SS.1–SS.7: SessionManager (register, notify, closeAll)
 * SS.8: Heartbeat tick (terminate dead, ping alive)
 */

import type { ServerMessage } from '@cryptoduels/shared/types/message';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WebSocket } from 'ws';
import { PLAYER_A, PLAYER_B } from '../__tests__/factories/constants.js';

vi.mock('../logger.js', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn(), fatal: vi.fn() },
}));

import { CLOSE_CODES } from './close-codes.js';
import { Heartbeat } from './heartbeat.js';
import { SessionManager } from './sessions.js';
import type { AuthenticatedWebSocket } from './types.js';

// ── Mock factory ─────────────────────────────────────────────────────

function createMockSocket(overrides?: Partial<AuthenticatedWebSocket>): AuthenticatedWebSocket {
  return {
    readyState: WebSocket.OPEN,
    bufferedAmount: 0,
    send: vi.fn(),
    close: vi.fn(),
    terminate: vi.fn(),
    ping: vi.fn(),
    isAlive: true,
    address: undefined,
    ...overrides,
  } as unknown as AuthenticatedWebSocket;
}

// ── SessionManager ───────────────────────────────────────────────────

describe('SessionManager', () => {
  let sm: SessionManager;

  beforeEach(() => {
    vi.clearAllMocks();
    sm = new SessionManager();
  });

  it('SS.1: register — stores session, get() returns ws', () => {
    const ws = createMockSocket();
    sm.register(PLAYER_A, ws);

    expect(sm.get(PLAYER_A)).toBe(ws);
    expect(sm.onlineCount).toBe(1);
  });

  it('SS.2: register — replaces existing socket with SESSION_REPLACED close', () => {
    const oldWs = createMockSocket();
    const newWs = createMockSocket();

    sm.register(PLAYER_A, oldWs);
    sm.register(PLAYER_A, newWs);

    expect(oldWs.close).toHaveBeenCalledWith(CLOSE_CODES.SESSION_REPLACED, 'New session opened');
    expect(sm.get(PLAYER_A)).toBe(newWs);
    expect(sm.onlineCount).toBe(1);
  });

  it('SS.3: notifyPlayer — OPEN socket sends JSON, returns true', () => {
    const ws = createMockSocket();
    sm.register(PLAYER_A, ws);

    const payload = { type: 'queue:joined' as const, data: { position: 1 } };
    const result = sm.notifyPlayer(
      PLAYER_A,
      payload as unknown as import('@cryptoduels/shared/types/message').ServerMessage,
    );

    expect(result).toBe(true);
    expect(ws.send).toHaveBeenCalledWith(JSON.stringify(payload));
  });

  it('SS.4: notifyPlayer — CLOSED socket returns false, no send', () => {
    const ws = createMockSocket({ readyState: WebSocket.CLOSED });
    sm.register(PLAYER_A, ws);

    const result = sm.notifyPlayer(PLAYER_A, { type: 'queue:joined' } as unknown as ServerMessage);

    expect(result).toBe(false);
    expect(ws.send).not.toHaveBeenCalled();
  });

  it('SS.5: notifyPlayer — backpressure over 64KB returns false, no send', () => {
    const ws = createMockSocket({ bufferedAmount: 65 * 1024 });
    sm.register(PLAYER_A, ws);

    const result = sm.notifyPlayer(PLAYER_A, { type: 'queue:joined' } as unknown as ServerMessage);

    expect(result).toBe(false);
    expect(ws.send).not.toHaveBeenCalled();
  });

  it('SS.6: notifyPlayers — sends only to OPEN sockets', () => {
    const wsA = createMockSocket();
    const wsB = createMockSocket({ readyState: WebSocket.CLOSED });
    sm.register(PLAYER_A, wsA);
    sm.register(PLAYER_B, wsB);

    const payload = { type: 'duel:resolved' } as unknown as ServerMessage;
    sm.notifyPlayers([PLAYER_A, PLAYER_B], payload);

    expect(wsA.send).toHaveBeenCalledWith(JSON.stringify(payload));
    expect(wsB.send).not.toHaveBeenCalled();
  });

  // ── notifyPlayers broadcast drop observability — Pong P0 ─────────────
  //
  // The broadcast loop silently skips non-OPEN and backpressured sockets.
  // At chess message rates (2 msg/sec) this is invisible, but at Pong's
  // 30Hz snapshot rate a stalled socket buffers 64 KB in ~27s — under
  // 1 heartbeat — causing permanent desync with no log trail. Emit a
  // discrete `ws:broadcast_skipped` warn so the cause is visible without
  // dumping payloads.

  it('SS.9: notifyPlayers — logs warn for CLOSED target instead of silent skip', async () => {
    const { logger } = await import('../logger.js');
    const wsA = createMockSocket();
    const wsB = createMockSocket({ readyState: WebSocket.CLOSED });
    sm.register(PLAYER_A, wsA);
    sm.register(PLAYER_B, wsB);

    sm.notifyPlayers([PLAYER_A, PLAYER_B], { type: 'duel:resolved' } as unknown as ServerMessage);

    expect(logger.warn).toHaveBeenCalledWith(
      'ws:broadcast_skipped',
      expect.objectContaining({ address: PLAYER_B, reason: 'not_open' }),
    );
  });

  it('SS.10: notifyPlayers — logs warn for backpressured target', async () => {
    const { logger } = await import('../logger.js');
    const wsA = createMockSocket();
    const wsB = createMockSocket({ bufferedAmount: 65 * 1024 });
    sm.register(PLAYER_A, wsA);
    sm.register(PLAYER_B, wsB);

    sm.notifyPlayers([PLAYER_A, PLAYER_B], { type: 'duel:resolved' } as unknown as ServerMessage);

    expect(logger.warn).toHaveBeenCalledWith(
      'ws:broadcast_skipped',
      expect.objectContaining({ address: PLAYER_B, reason: 'backpressure' }),
    );
  });

  it('SS.7: closeAll — closes all OPEN sockets and clears sessions', () => {
    const wsA = createMockSocket();
    const wsB = createMockSocket();
    sm.register(PLAYER_A, wsA);
    sm.register(PLAYER_B, wsB);

    sm.closeAll(CLOSE_CODES.SERVER_SHUTDOWN, 'shutdown');

    expect(wsA.close).toHaveBeenCalledWith(CLOSE_CODES.SERVER_SHUTDOWN, 'shutdown');
    expect(wsB.close).toHaveBeenCalledWith(CLOSE_CODES.SERVER_SHUTDOWN, 'shutdown');
    expect(sm.onlineCount).toBe(0);
  });

  // ── Per-gameType backpressure (T19) ─────────────────────────────────
  //
  // Pong's 30Hz snapshot rate fills the default 64KB outbound buffer in ~7.6s
  // — far past the 5s disconnect grace window. Mark the session as Pong so
  // the tighter 8KB threshold fires `ws:broadcast_skipped` (or
  // `ws:backpressure` for notifyPlayer) INSIDE the grace window.

  it('SS.11: marked-pong session — bufferedAmount > 8KB returns false on notifyPlayer (under 64KB default)', () => {
    const ws = createMockSocket({ bufferedAmount: 10 * 1024 }); // 10KB
    sm.register(PLAYER_A, ws);
    sm.markGameType(PLAYER_A, 'pong');

    const result = sm.notifyPlayer(PLAYER_A, { type: 'queue:joined' } as unknown as ServerMessage);
    expect(result).toBe(false);
    expect(ws.send).not.toHaveBeenCalled();
  });

  it('SS.12: unmarked session — bufferedAmount = 10KB under default 64KB returns true', () => {
    const ws = createMockSocket({ bufferedAmount: 10 * 1024 });
    sm.register(PLAYER_A, ws);
    // No markGameType — session uses default 64KB threshold.

    const result = sm.notifyPlayer(PLAYER_A, { type: 'queue:joined' } as unknown as ServerMessage);
    expect(result).toBe(true);
    expect(ws.send).toHaveBeenCalled();
  });

  it('SS.13: clearGameType — reverts a previously-marked session to default threshold', () => {
    const ws = createMockSocket({ bufferedAmount: 10 * 1024 });
    sm.register(PLAYER_A, ws);
    sm.markGameType(PLAYER_A, 'pong');
    // Tight threshold blocks the send.
    expect(sm.notifyPlayer(PLAYER_A, { type: 'queue:joined' } as unknown as ServerMessage)).toBe(
      false,
    );

    sm.clearGameType(PLAYER_A);
    // After clear, default 64KB threshold allows the send.
    const result = sm.notifyPlayer(PLAYER_A, { type: 'queue:joined' } as unknown as ServerMessage);
    expect(result).toBe(true);
  });

  it('SS.14: register replaces session — gameType marker reset for the fresh socket', () => {
    const oldWs = createMockSocket({ bufferedAmount: 10 * 1024 });
    sm.register(PLAYER_A, oldWs);
    sm.markGameType(PLAYER_A, 'pong');

    // Re-register clears the marker (fresh session = clean slate).
    const newWs = createMockSocket({ bufferedAmount: 10 * 1024 });
    sm.register(PLAYER_A, newWs);

    // Default 64KB threshold applies again — 10KB passes.
    expect(sm.notifyPlayer(PLAYER_A, { type: 'queue:joined' } as unknown as ServerMessage)).toBe(
      true,
    );
  });

  it('SS.15: remove clears the gameType marker (defense in depth)', () => {
    const wsA = createMockSocket({ bufferedAmount: 10 * 1024 });
    sm.register(PLAYER_A, wsA);
    sm.markGameType(PLAYER_A, 'pong');
    expect(sm.notifyPlayer(PLAYER_A, { type: 'queue:joined' } as unknown as ServerMessage)).toBe(
      false,
    );

    sm.remove(PLAYER_A);
    // Re-register same address — marker must NOT leak from the removed session.
    const wsA2 = createMockSocket({ bufferedAmount: 10 * 1024 });
    sm.register(PLAYER_A, wsA2);
    expect(sm.notifyPlayer(PLAYER_A, { type: 'queue:joined' } as unknown as ServerMessage)).toBe(
      true,
    );
  });
});

// ── Heartbeat ────────────────────────────────────────────────────────

describe('Heartbeat', () => {
  let sm: SessionManager;
  let hb: Heartbeat;

  beforeEach(() => {
    vi.useFakeTimers();
    sm = new SessionManager();
    hb = new Heartbeat(sm);
  });

  afterEach(() => {
    hb.stop();
    vi.useRealTimers();
  });

  it('SS.8: tick — closes ws with 4004 and pings ws with isAlive=true', () => {
    const deadWs = createMockSocket({ isAlive: false, address: PLAYER_A });
    const aliveWs = createMockSocket({ isAlive: true, address: PLAYER_B });
    sm.register(PLAYER_A, deadWs);
    sm.register(PLAYER_B, aliveWs);

    hb.start();
    vi.advanceTimersByTime(30_000);

    // Dead socket gets a 4004 close frame (so the client knows WHY) and is
    // removed from the session map; forced terminate fires after the 1 s grace.
    expect(deadWs.close).toHaveBeenCalledWith(4004, 'heartbeat timeout');
    expect(sm.get(PLAYER_A)).toBeUndefined();
    vi.advanceTimersByTime(1_000);
    expect(deadWs.terminate).toHaveBeenCalled();

    // Alive socket pinged and isAlive set to false
    expect(aliveWs.ping).toHaveBeenCalled();
    expect(aliveWs.isAlive).toBe(false);

    // Only alive socket remains
    expect(sm.onlineCount).toBe(1);
  });
});
