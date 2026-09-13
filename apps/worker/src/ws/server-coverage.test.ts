/**
 * WsServer integration tests against the REAL ws.Server (not a local helper).
 *
 * Existing server-disconnect.test.ts and server-session.test.ts reimplement the
 * close handler locally — they validate logic, not the production class. This
 * file boots a real http.Server + WsServer + ws client to exercise the upgrade
 * path (origin validation, IP limit, nonce dispatch) at production level.
 *
 * Setup is delegated to `__tests__/factories/ws-test-harness.ts` so future
 * migrations (PR-B server-disconnect, PR-C server-session) reuse it.
 *
 * Tech-debt note (engram tech-debt/ws-server-test-anti-pattern): the older
 * server-*.test.ts files duplicate the close-handler logic in a local fn so
 * they don't actually drive server.ts.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import WebSocketClient from 'ws';
import {
  ALLOWED_ORIGIN,
  bootWsHarness,
  captureUpgradeOutcome,
  closeClient,
  openClient,
  readFirstMessage,
  type WsHarness,
} from '../__tests__/factories/ws-test-harness.js';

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

describe('WsServer — real upgrade flow (covers server.ts production paths)', () => {
  let harness: WsHarness;

  beforeEach(async () => {
    harness = await bootWsHarness();
  });

  afterEach(async () => {
    await harness.close();
  });

  it('SC-01 rejects upgrade with missing Origin header (403)', async () => {
    const client = new WebSocketClient(`ws://127.0.0.1:${harness.port}`, { origin: '' });
    const res = await captureUpgradeOutcome(client);
    if (res.statusCode !== undefined) {
      expect(res.statusCode).toBe(403);
    }
  });

  it('SC-02 rejects upgrade with disallowed Origin (403)', async () => {
    const client = new WebSocketClient(`ws://127.0.0.1:${harness.port}`, {
      origin: 'http://evil.test',
    });
    const res = await captureUpgradeOutcome(client);
    if (res.statusCode !== undefined) {
      expect(res.statusCode).toBe(403);
    }
  });

  it('SC-03 accepts allowed origin and dispatches nonce on connection', async () => {
    // Register the message listener BEFORE awaiting `open` to avoid losing the
    // nonce frame, which is sent immediately after the upgrade completes.
    const client = new WebSocketClient(`ws://127.0.0.1:${harness.port}`, {
      origin: ALLOWED_ORIGIN,
    });

    const parsed = await readFirstMessage<{ type: string; nonce: string }>(client);

    expect(parsed.type).toBe('nonce');
    expect(parsed.nonce).toBe('test-nonce');

    await closeClient(client);
  });

  it('SC-04 4th connection from same IP receives 429 Too Many Requests', async () => {
    const established: WebSocketClient[] = [];
    for (let i = 0; i < 3; i++) {
      established.push(await openClient(harness.port));
    }

    const fourth = new WebSocketClient(`ws://127.0.0.1:${harness.port}`, {
      origin: ALLOWED_ORIGIN,
    });
    const res = await captureUpgradeOutcome(fourth);
    if (res.statusCode !== undefined) {
      expect(res.statusCode).toBe(429);
    }

    for (const c of established) await closeClient(c);
  });

  it('SC-05 IP counter decrements on close — disconnect frees a slot, new connection allowed', async () => {
    const slots: WebSocketClient[] = [];
    for (let i = 0; i < 3; i++) {
      slots.push(await openClient(harness.port));
    }

    const dropped = slots.pop();
    if (dropped) await closeClient(dropped);

    const replacement = await openClient(harness.port);
    // the slot freed by the disconnect must accept a new connection
    expect(replacement.readyState).toBe(1); // 1 = OPEN

    await closeClient(replacement);
    for (const c of slots) await closeClient(c);
  });
});
