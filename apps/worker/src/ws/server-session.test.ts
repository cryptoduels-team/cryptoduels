/**
 * Session replacement scenarios — exercises the REAL `WsServer` via the
 * `ws-test-harness`. This file is the final step of the 3-PR anti-pattern
 * removal (engram #1368): PR-A introduced the harness, PR-B migrated
 * server-disconnect.test.ts, and this PR-C drops the last two local
 * close-handler reimplementations (`simulateCloseHandler` and
 * `simulateBuggyCloseHandler`).
 *
 * Most of the original S5/L5 tests were already redundant after PR-B:
 *   - L5.1 / L5.2 (origin rejection) are covered by SC-01 / SC-02 in
 *     server-coverage.test.ts.
 *   - S5.1 (replace, player stays in queue) is covered by D.4 in
 *     server-disconnect.test.ts.
 *   - S5.2 (clean disconnect, player removed) is covered by D.2.
 *   - S5.4 (buggy handler removes player) was a regression check against a
 *     local buggy reimplementation — with the real WsServer there is no
 *     "buggy variant" to assert against, so it would be tautological.
 *
 * S5.3 remains because it is the only scenario asserting that *duel state*
 * (`matchmaking.isInDuel`) is preserved across a session replacement —
 * orthogonal to the queue-membership assertion in D.4.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import WebSocketClient from 'ws';
import { COIN_FLIP, PLAYER_A, PLAYER_B, TIER_1 } from '../__tests__/factories/constants.js';
import {
  bootWsHarness,
  closeClient,
  connectAndAuth,
  type WsHarness,
} from '../__tests__/factories/ws-test-harness.js';
import type { MatchmakingQueue } from '../matchmaking/queue.js';
import type { SessionManager } from './sessions.js';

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

describe('S5: Session replacement preserves duel state (real WsServer)', () => {
  let harness: WsHarness;

  beforeEach(async () => {
    vi.clearAllMocks();
    harness = await bootWsHarness();
  });

  afterEach(async () => {
    await harness.close();
  });

  it('S5.3 — session replace during active duel: duel state preserved', async () => {
    // 1. Auth PLAYER_A and queue them for a match
    const { client: client1 } = await connectAndAuth(harness, PLAYER_A);
    const matchmaking = harness.deps.matchmaking as unknown as MatchmakingQueue;
    await matchmaking.addPlayer(PLAYER_A, TIER_1, COIN_FLIP);

    // 2. Auth a second player (PLAYER_B) so tryMatch can pair them
    const { client: client2, serverSide: serverSide2 } = await connectAndAuth(
      harness,
      PLAYER_B,
    );
    await matchmaking.addPlayer(PLAYER_B, TIER_1, COIN_FLIP);

    // 3. Match the two players — both now flagged inDuel
    const match = await matchmaking.tryMatch(TIER_1, COIN_FLIP);
    expect(match).not.toBeNull();
    expect(await matchmaking.isInDuel(PLAYER_A)).toBe(true);

    // 4. PLAYER_A reconnects from a fresh socket — SessionManager closes
    //    the old socket with SESSION_REPLACED, fires its close handler
    const { client: client3 } = await connectAndAuth(harness, PLAYER_A);

    // Wait for client1 to receive the SESSION_REPLACED close + microtask flush
    await new Promise<void>((resolve) => {
      if (client1.readyState === WebSocketClient.CLOSED) resolve();
      else client1.once('close', () => resolve());
    });
    await new Promise<void>((r) => setImmediate(r));
    await new Promise<void>((r) => setImmediate(r));

    // 5. Duel state must survive the replacement — close handler's guard
    //    (`sessions.get(addr) === ws`) skipped cleanup because sessions
    //    already pointed at the new socket.
    expect(await matchmaking.isInDuel(PLAYER_A)).toBe(true);

    // 6. The active session for PLAYER_A is the new socket
    const sessions = harness.deps.sessions as unknown as SessionManager;
    expect(sessions.get(PLAYER_A)).toBeDefined();

    // Suppress unused-import lint on serverSide2 — it's the server-side of
    // PLAYER_B's connection, retained for documentation of the topology.
    void serverSide2;

    // Teardown: harness.close() in afterEach will tear down remaining sockets
    await closeClient(client3);
    await closeClient(client2);
  });
});
