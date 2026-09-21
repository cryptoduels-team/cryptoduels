/**
 * Tests for TestableSessionManager — in-memory session manager for BDD tests.
 *
 * A2.1–A2.9: register, remove, notify, closeAll, reset, audit log.
 */

import type { ServerMessage } from '@cryptoduels/shared/src/types/message.js';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { WebSocket } from 'ws';
import { PLAYER_A, PLAYER_B } from '../src/__tests__/factories/constants.js';
import { createFakeSocket } from './bdd-fake-ws.js';
import { SessionExistsError, TestableSessionManager } from './bdd-session-manager.js';

function createManager(): TestableSessionManager {
  return new TestableSessionManager();
}

// Test fixtures — these tests exercise session management, not specific message payloads.
function makeMsg(type: string): ServerMessage {
  return { type, payload: {}, correlationId: 'test-corr' } as ServerMessage;
}

// ── A2.1: Register / get ──────────────────────────────────────────────────

describe('TestableSessionManager', () => {
  let sessionManager: TestableSessionManager;

  beforeEach(() => {
    sessionManager = createManager();
  });

  afterEach(() => {
    sessionManager.closeAll(1000, 'test-cleanup');
  });

  // A2.1: register + get
  it('A2.1 — register() stores session, get() returns it', () => {
    const ws = createFakeSocket();
    sessionManager.register(PLAYER_A, ws as unknown as WebSocket);

    expect(sessionManager.get(PLAYER_A)).toBe(ws);
  });

  // A2.2: onlineCount
  it('A2.2 — onlineCount reflects registered sessions', () => {
    const ws1 = createFakeSocket();
    const ws2 = createFakeSocket();

    sessionManager.register(PLAYER_A, ws1 as unknown as WebSocket);
    expect(sessionManager.onlineCount).toBe(1);

    sessionManager.register(PLAYER_B, ws2 as unknown as WebSocket);
    expect(sessionManager.onlineCount).toBe(2);
  });

  // ── A2.3: Duplicate registration ────────────────────────────────────────

  it('A2.3 — duplicate registration throws SessionExistsError when socket is open', () => {
    const oldWs = createFakeSocket();
    const newWs = createFakeSocket();

    sessionManager.register(PLAYER_A, oldWs as unknown as WebSocket);

    expect(() => sessionManager.register(PLAYER_A, newWs as unknown as WebSocket)).toThrow(
      SessionExistsError,
    );
  });

  it('A2.3b — stale closed session can be reused without error', () => {
    const oldWs = createFakeSocket();
    oldWs.close(); // closed session

    sessionManager.register(PLAYER_A, oldWs as unknown as WebSocket);
    const newWs = createFakeSocket();

    // Should not throw — old session is closed
    expect(() => sessionManager.register(PLAYER_A, newWs as unknown as WebSocket)).not.toThrow();
    expect(sessionManager.get(PLAYER_A)).toBe(newWs);
  });

  // ── A2.4: Remove ────────────────────────────────────────────────────────

  it('A2.4 — remove() deletes session, get() returns undefined', () => {
    const ws = createFakeSocket();
    sessionManager.register(PLAYER_A, ws as unknown as WebSocket);

    sessionManager.remove(PLAYER_A);

    expect(sessionManager.get(PLAYER_A)).toBeUndefined();
    expect(sessionManager.onlineCount).toBe(0);
  });

  // ── A2.5: notifyPlayer ──────────────────────────────────────────────────

  it('A2.5.1 — notifyPlayer() calls FakeSocket.send() with serialized message', () => {
    const ws = createFakeSocket();
    sessionManager.register(PLAYER_A, ws as unknown as WebSocket);

    sessionManager.notifyPlayer(PLAYER_A, makeMsg('match:found'));

    expect(ws.messagesSent).toHaveLength(1);
  });

  it('A2.5.2 — notifyPlayer() returns false for unknown address', () => {
    const result = sessionManager.notifyPlayer(PLAYER_A, makeMsg('match:found'));

    expect(result).toBe(false);
  });

  it('A2.5.3 — notifyPlayer() tracks messagesSent audit log', () => {
    const ws = createFakeSocket();
    sessionManager.register(PLAYER_A, ws as unknown as WebSocket);

    sessionManager.notifyPlayer(PLAYER_A, makeMsg('queue:joined'));

    expect(sessionManager.messagesSent).toHaveLength(1);
    expect(sessionManager.messagesSent[0].address).toBe(PLAYER_A);
  });

  // ── A2.6: notifyPlayers ─────────────────────────────────────────────────

  it('A2.6.1 — notifyPlayers() calls send on all registered sessions', () => {
    const ws1 = createFakeSocket();
    const ws2 = createFakeSocket();

    sessionManager.register(PLAYER_A, ws1 as unknown as WebSocket);
    sessionManager.register(PLAYER_B, ws2 as unknown as WebSocket);

    sessionManager.notifyPlayers([PLAYER_A, PLAYER_B], makeMsg('broadcast'));

    expect(ws1.messagesSent).toHaveLength(1);
    expect(ws2.messagesSent).toHaveLength(1);
  });

  it('A2.6.2 — notificationsByType counts per type', () => {
    const ws = createFakeSocket();
    sessionManager.register(PLAYER_A, ws as unknown as WebSocket);

    sessionManager.notifyPlayer(PLAYER_A, makeMsg('queue:joined'));
    sessionManager.notifyPlayer(PLAYER_A, makeMsg('queue:joined'));
    sessionManager.notifyPlayer(PLAYER_A, makeMsg('match:found'));

    expect(sessionManager.notificationsByType.get('queue:joined')).toBe(2);
    expect(sessionManager.notificationsByType.get('match:found')).toBe(1);
  });

  // ── A2.7: Iterators ─────────────────────────────────────────────────────

  it('A2.7.1 — values() returns all sessions', () => {
    const ws1 = createFakeSocket();
    const ws2 = createFakeSocket();

    sessionManager.register(PLAYER_A, ws1 as unknown as WebSocket);
    sessionManager.register(PLAYER_B, ws2 as unknown as WebSocket);

    const values = Array.from(sessionManager.values());
    expect(values).toHaveLength(2);
  });

  it('A2.7.2 — entries() returns [address, ws] pairs', () => {
    const ws = createFakeSocket();
    sessionManager.register(PLAYER_A, ws as unknown as WebSocket);

    const entries = Array.from(sessionManager.entries());
    expect(entries).toHaveLength(1);
    expect(entries[0][0]).toBe(PLAYER_A);
  });

  // ── A2.8: closeAll ──────────────────────────────────────────────────────

  it('A2.8 — closeAll() closes all open sockets and clears map', () => {
    const ws1 = createFakeSocket();
    const ws2 = createFakeSocket();

    sessionManager.register(PLAYER_A, ws1 as unknown as WebSocket);
    sessionManager.register(PLAYER_B, ws2 as unknown as WebSocket);

    sessionManager.closeAll(4009, 'shutdown');

    expect(sessionManager.onlineCount).toBe(0);
    expect(ws1.closed).toBe(true);
    expect(ws2.closed).toBe(true);
  });

  // ── A2.9: reset ─────────────────────────────────────────────────────────

  it('A2.9 — reset() clears sessions and audit log', () => {
    const ws = createFakeSocket();
    sessionManager.register(PLAYER_A, ws as unknown as WebSocket);
    sessionManager.notifyPlayer(PLAYER_A, makeMsg('test'));

    sessionManager.reset();

    expect(sessionManager.onlineCount).toBe(0);
    expect(sessionManager.messagesSent).toHaveLength(0);
    expect(sessionManager.notificationsByType.size).toBe(0);
  });
});
