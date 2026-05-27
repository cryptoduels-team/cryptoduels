/**
 * TDD RED tests — IP cap decrements post-SIWE-auth.
 *
 * The pre-SIWE IP cap (`MAX_CONNECTIONS_PER_IP`) protects the upgrade path
 * against connection flooding by unauthenticated peers. Once a socket
 * completes SIWE auth its wallet is verified, so it should release the slot
 * back to the pool — letting other clients (including users behind the same
 * NAT) connect within the cap. This file pins the contract for that behavior.
 *
 * NOTE: from a single Node test process all client sockets share the loopback
 * peer (127.0.0.1), which is why the harness lists it in `trustedProxyCidrs`
 * — every connection counts toward the same IP bucket, exactly matching the
 * NAT-collision scenario.
 *
 * Run: cd apps/worker && pnpm vitest run src/ws/server-ip-cap-postauth.test.ts
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import WebSocketClient from 'ws';
import {
  bootWsHarness,
  captureUpgradeOutcome,
  closeClient,
  openClient,
  openClientWithServerSide,
  type WsHarness,
} from '../__tests__/factories/ws-test-harness.js';
import type { AuthenticatedWebSocket } from './types.js';

vi.mock('../logger.js', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
    fatal: vi.fn(),
  },
}));

vi.mock('../matchmaking/bot.js', () => ({
  cancelBotMatch: vi.fn(),
  scheduleBotMatch: vi.fn(),
}));

vi.mock('../matchmaking/queue-timeout.js', () => ({
  cancelQueueTimeout: vi.fn(),
  startQueueTimeout: vi.fn(),
  cancelAllQueueTimeouts: vi.fn(),
}));

interface ReleasableWebSocket extends AuthenticatedWebSocket {
  releaseIpCapSlot?: () => void;
}

/**
 * Drive a server-side socket through a successful SIWE auth without going
 * through the full siwe verifier. We invoke `ws.releaseIpCapSlot?.()`
 * directly — that's the surface the GREEN implementation must expose so the
 * upgrade-counter is released the moment the auth handler completes. Returns
 * true when the surface exists (GREEN); false otherwise (RED).
 */
function simulateAuthSuccess(serverSide: AuthenticatedWebSocket, addr: `0x${string}`): boolean {
  const aws = serverSide as ReleasableWebSocket;
  aws.authenticated = true;
  aws.address = addr;
  if (typeof aws.releaseIpCapSlot !== 'function') return false;
  aws.releaseIpCapSlot();
  return true;
}

describe('WsServer — IP cap decrements on SIWE auth success', () => {
  let harness: WsHarness;

  beforeEach(async () => {
    vi.clearAllMocks();
    harness = await bootWsHarness();
  });

  afterEach(async () => {
    await harness.close();
  });

  it('C-01 four unauthenticated peers from the same IP — 4th gets 429', async () => {
    const c1 = await openClient(harness.port);
    const c2 = await openClient(harness.port);
    const c3 = await openClient(harness.port);

    // 4th client should be rejected at upgrade time — the cap defends the
    // pre-auth path against connection flooding.
    const c4 = new WebSocketClient(`ws://127.0.0.1:${harness.port}`, {
      origin: 'http://allowed.test',
    });
    const outcome = await captureUpgradeOutcome(c4);
    expect(outcome.statusCode).toBe(429);

    await Promise.all([closeClient(c1), closeClient(c2), closeClient(c3)]);
  });

  it('C-02 three peers authenticate then a fourth peer connects — 4th passes', async () => {
    const p1 = await openClientWithServerSide(harness);
    const p2 = await openClientWithServerSide(harness);
    const p3 = await openClientWithServerSide(harness);

    // Simulate SIWE auth completion for all three sockets in turn. After each
    // success the GREEN implementation MUST release the IP slot.
    const a = simulateAuthSuccess(p1.serverSide, '0xa1');
    const b = simulateAuthSuccess(p2.serverSide, '0xa2');
    const c = simulateAuthSuccess(p3.serverSide, '0xa3');
    expect([a, b, c]).toEqual([true, true, true]);

    // 4th connection — should now pass because the counter is at 0.
    const c4 = await openClient(harness.port);
    expect(c4.readyState).toBe(WebSocketClient.OPEN);

    await Promise.all([
      closeClient(p1.client),
      closeClient(p2.client),
      closeClient(p3.client),
      closeClient(c4),
    ]);
  });

  it('C-04 close after auth release does NOT double-decrement (idempotent)', async () => {
    const p1 = await openClientWithServerSide(harness);
    const p2 = await openClientWithServerSide(harness);
    const p3 = await openClientWithServerSide(harness);

    // Auth all three: counter goes 3 → 0 via release path.
    simulateAuthSuccess(p1.serverSide, '0xb1');
    simulateAuthSuccess(p2.serverSide, '0xb2');
    simulateAuthSuccess(p3.serverSide, '0xb3');

    // Close one — if close ALSO decremented, the counter would go to -1.
    // We then add three NEW unauth peers and verify the cap re-engages at
    // exactly the expected boundary (any negative drift would let a 4th in).
    await closeClient(p1.client);

    const d1 = await openClient(harness.port);
    const d2 = await openClient(harness.port);
    const d3 = await openClient(harness.port);
    const d4 = new WebSocketClient(`ws://127.0.0.1:${harness.port}`, {
      origin: 'http://allowed.test',
    });
    const outcome = await captureUpgradeOutcome(d4);
    // Three new unauth peers + the two still-open (p2, p3) = 5 sockets, but
    // p2/p3 don't count toward the cap (already released). So cap reads 3 from
    // d1/d2/d3, the 4th attempt = 429. Idempotent close preserves this.
    expect(outcome.statusCode).toBe(429);

    await Promise.all([
      closeClient(p2.client),
      closeClient(p3.client),
      closeClient(d1),
      closeClient(d2),
      closeClient(d3),
    ]);
  });

  it('C-05 close on auth FAILURE still decrements (counter not orphaned)', async () => {
    // 3 sockets connect, none authenticate. Closing all three must drop the
    // counter to 0 via the original close-path — release is only invoked
    // on auth success.
    const c1 = await openClient(harness.port);
    const c2 = await openClient(harness.port);
    const c3 = await openClient(harness.port);
    await Promise.all([closeClient(c1), closeClient(c2), closeClient(c3)]);

    // Now 3 fresh sockets should all be allowed in. If the close path was
    // broken by the release-flag refactor, the 1st of these would 429.
    const d1 = await openClient(harness.port);
    const d2 = await openClient(harness.port);
    const d3 = await openClient(harness.port);
    expect(d1.readyState).toBe(WebSocketClient.OPEN);
    expect(d2.readyState).toBe(WebSocketClient.OPEN);
    expect(d3.readyState).toBe(WebSocketClient.OPEN);
    await Promise.all([closeClient(d1), closeClient(d2), closeClient(d3)]);
  });

  it('C-06 fourth peer that arrives BEFORE existing peers authenticate gets 429', async () => {
    const c1 = await openClient(harness.port);
    const c2 = await openClient(harness.port);
    const c3 = await openClient(harness.port);

    // No auth simulated — counter still at 3 from the pre-auth path.
    const c4 = new WebSocketClient(`ws://127.0.0.1:${harness.port}`, {
      origin: 'http://allowed.test',
    });
    const outcome = await captureUpgradeOutcome(c4);
    expect(outcome.statusCode).toBe(429);

    await Promise.all([closeClient(c1), closeClient(c2), closeClient(c3)]);
  });
});
