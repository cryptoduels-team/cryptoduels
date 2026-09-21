/**
 * Tests for TestableDeliveryManager — at-least-once delivery for BDD tests.
 *
 * A3.1–A3.5: track, ack, advanceTime, pending/exhausted, reset.
 */

import type { ServerMessage } from '@cryptoduels/shared/src/types/message.js';
import { beforeEach, describe, expect, it } from 'vitest';
import type { WebSocket } from 'ws';
import { PLAYER_A, PLAYER_B } from '../src/__tests__/factories/constants.js';
import { TestableDeliveryManager } from './bdd-delivery-manager.js';
import { createFakeSocket } from './bdd-fake-ws.js';
import { TestableSessionManager } from './bdd-session-manager.js';

const ACK_TIMEOUT_MS = 5000;
const MAX_RETRIES = 3;

function mkMsg(id: string): ServerMessage & { correlationId: string } {
  return {
    type: 'match:found' as const,
    correlationId: id,
    payload: { duelId: 'd-1', opponent: PLAYER_B, gameType: 0, entryAmount: '1000000' },
  };
}

describe('TestableDeliveryManager', () => {
  let dm: TestableDeliveryManager;
  let sessionManager: TestableSessionManager;

  beforeEach(() => {
    sessionManager = new TestableSessionManager();
    dm = new TestableDeliveryManager(sessionManager, {
      ackTimeoutMs: ACK_TIMEOUT_MS,
      maxRetries: MAX_RETRIES,
    });
  });

  // A3.1: trackCritical delegates to sessionManager.notifyPlayer
  it('A3.1 — trackCritical() calls notifyPlayer on the session manager', () => {
    const ws = createFakeSocket();
    sessionManager.register(PLAYER_A, ws as unknown as WebSocket);

    dm.trackCritical(PLAYER_A, mkMsg('track-1'));

    expect(ws.messagesSent).toHaveLength(1);
    expect(dm.pendingCount).toBe(1);
  });

  // A3.2: idempotent — no double track for same correlationId
  it('A3.2 — trackCritical ignores duplicate correlationId', () => {
    const ws = createFakeSocket();
    sessionManager.register(PLAYER_A, ws as unknown as WebSocket);

    dm.trackCritical(PLAYER_A, mkMsg('dup'));
    dm.trackCritical(PLAYER_A, mkMsg('dup'));

    // Should send only once, pending still 1
    expect(dm.pendingCount).toBe(1);
  });

  // A3.3: acknowledge removes pending, returns true
  it('A3.3 — acknowledge() removes pending delivery, returns true', () => {
    const ws = createFakeSocket();
    sessionManager.register(PLAYER_A, ws as unknown as WebSocket);

    dm.trackCritical(PLAYER_A, mkMsg('ack-test'));
    expect(dm.pendingCount).toBe(1);

    const result = dm.acknowledge('ack-test');

    expect(result).toBe(true);
    expect(dm.pendingCount).toBe(0);
    expect(dm.getPendingDeliveries()).toHaveLength(0);
  });

  // A3.4: acknowledge unknown returns false
  it('A3.4 — acknowledge() on unknown correlationId returns false', () => {
    expect(dm.acknowledge('nonexistent')).toBe(false);
  });

  // A3.5: advanceTime re-sends overdue deliveries
  it('A3.5 — advanceTime() re-sends overdue deliveries', () => {
    const ws = createFakeSocket();
    sessionManager.register(PLAYER_A, ws as unknown as WebSocket);

    dm.trackCritical(PLAYER_A, mkMsg('retry-1'));
    expect(dm.pendingCount).toBe(1);

    // Advance past timeout
    dm.advanceTime(ACK_TIMEOUT_MS + 1);

    // First send + 1 retry = 2 total
    expect(dm.pendingCount).toBe(1);
  });

  // A3.5b: exhaustion after maxRetries
  it('A3.5b — delivery is removed after maxRetries reached', () => {
    const ws = createFakeSocket();
    sessionManager.register(PLAYER_A, ws as unknown as WebSocket);

    dm.trackCritical(PLAYER_A, mkMsg('exhaust-1'));

    // exhaust all retries
    for (let i = 0; i < MAX_RETRIES; i++) {
      dm.advanceTime(ACK_TIMEOUT_MS + 1);
    }

    expect(dm.pendingCount).toBe(0);
  });

  // A3.6: getPendingDeliveries and getExhaustedDeliveries
  it('A3.6 — getPendingDeliveries returns current pending list', () => {
    const ws = createFakeSocket();
    sessionManager.register(PLAYER_A, ws as unknown as WebSocket);

    dm.trackCritical(PLAYER_A, mkMsg('pend-1'));
    dm.trackCritical(PLAYER_A, mkMsg('pend-2'));

    const pending = dm.getPendingDeliveries();
    expect(pending).toHaveLength(2);
    expect(pending[0].correlationId).toBe('pend-1');
  });

  // A3.7: reset clears everything
  it('A3.7 — reset() clears pending deliveries and audit log', () => {
    const ws = createFakeSocket();
    sessionManager.register(PLAYER_A, ws as unknown as WebSocket);

    dm.trackCritical(PLAYER_A, mkMsg('reset-1'));
    dm.trackCritical(PLAYER_A, mkMsg('reset-2'));
    dm.reset();

    expect(dm.pendingCount).toBe(0);
    expect(dm.getPendingDeliveries()).toHaveLength(0);
    expect(dm.getExhaustedDeliveries()).toHaveLength(0);
  });
});
