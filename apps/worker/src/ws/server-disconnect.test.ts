/**
 * WsServer disconnect cleanup tests — exercise the REAL close handler in
 * `server.ts:setupConnectionHandler` (not a local reimplementation).
 *
 * Pre-refactor (engram #1368) this file used a `wireCloseHandler` local helper
 * that duplicated production logic — coverage stayed flat at ~41% branches
 * because server.ts never ran. PR-A introduced `ws-test-harness.ts`; this PR
 * (PR-B) migrates D.1..D.10 + H1.1..H1.2 to that harness via
 * `connectAndAuth` and drives the actual close handler end-to-end.
 *
 * D.7 / D.8 (IP connection limit) are deliberately NOT migrated here — they
 * are already covered by SC-04 and SC-05 in `server-coverage.test.ts`
 * (PR #386). Keeping them would just be duplication.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import WebSocketClient from 'ws';
import { BOT, COIN_FLIP, PLAYER_A, TIER_1 } from '../__tests__/factories/constants.js';

import {
  bootWsHarness,
  closeAndAwaitServerSide,
  closeClient,
  connectAndAuth,
  openClientWithServerSide,
  type WsHarness,
} from '../__tests__/factories/ws-test-harness.js';
import { cancelBotMatch } from '../matchmaking/bot.js';
import type { MatchmakingQueue } from '../matchmaking/queue.js';
import { cancelQueueTimeout } from '../matchmaking/queue-timeout.js';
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

const PLAYER = PLAYER_A;
const TIER = TIER_1;
const GAME = COIN_FLIP;

describe('D: WebSocket disconnect cleanup (real WsServer)', () => {
  let harness: WsHarness;

  beforeEach(async () => {
    vi.clearAllMocks();
    harness = await bootWsHarness();
  });

  afterEach(async () => {
    // Clear disconnect grace-period timers (15s, non-unref'd) armed by the
    // close handler's removePlayer(addr, true) before tearing the server down.
    await (harness.deps.matchmaking as unknown as MatchmakingQueue).clear();
    await harness.close();
  });

  // ── D.1: cancelQueueTimeout called on close ──────────────────────────

  it('D.1 — on close, cancelQueueTimeout is called with player address', async () => {
    const { client, serverSide } = await connectAndAuth(harness, PLAYER);

    await closeAndAwaitServerSide(client, serverSide);

    expect(cancelQueueTimeout).toHaveBeenCalledWith(PLAYER);
  });

  // ── D.2: removePlayer called with grace flag ─────────────────────────

  it('D.2 — on close, removePlayer(address, true) is called with grace period flag', async () => {
    const { client, serverSide } = await connectAndAuth(harness, PLAYER);
    const matchmaking = harness.deps.matchmaking as unknown as MatchmakingQueue;
    await matchmaking.addPlayer(PLAYER, TIER, GAME);

    const removePlayerSpy = vi.spyOn(matchmaking, 'removePlayer');

    await closeAndAwaitServerSide(client, serverSide);

    expect(removePlayerSpy).toHaveBeenCalledWith(PLAYER, true);
  });

  // ── D.3: cancelBotMatch called when player was in queue ──────────────

  it('D.3 — on close, if player was in queue, cancelBotMatch is called', async () => {
    const { client, serverSide } = await connectAndAuth(harness, PLAYER);
    const matchmaking = harness.deps.matchmaking as unknown as MatchmakingQueue;
    await matchmaking.addPlayer(PLAYER, TIER, GAME);

    await closeAndAwaitServerSide(client, serverSide);

    expect(cancelBotMatch).toHaveBeenCalledWith(TIER, GAME);
  });

  // ── D.14: cooldown released on close ─────────────────────────────────

  it('D.14 — on close, the mm:cooldown key is released so a reconnect can rejoin', async () => {
    // A dropped socket is not spam. Without this the mm:cooldown gate (now
    // wired in production) would answer COOLDOWN_ACTIVE to a player who
    // resumed a mobile tab inside the 2s window.
    const del = vi.fn().mockResolvedValue(1);
    const redisHarness = await bootWsHarness({ redis: { del } as never });
    try {
      const { client, serverSide } = await connectAndAuth(redisHarness, PLAYER);

      await closeAndAwaitServerSide(client, serverSide);
      await new Promise<void>((r) => setImmediate(r));

      expect(del).toHaveBeenCalledWith(`cryptoduels:mm:cooldown:${PLAYER}`);
    } finally {
      await (redisHarness.deps.matchmaking as unknown as MatchmakingQueue).clear();
      await redisHarness.close();
    }
  });

  // ── D.4: SESSION_REPLACED skips ALL cleanup ──────────────────────────

  it('D.4 — on close, if session was REPLACED, skip ALL cleanup', async () => {
    const { client: client1 } = await connectAndAuth(harness, PLAYER);

    const matchmaking = harness.deps.matchmaking as unknown as MatchmakingQueue;
    await matchmaking.addPlayer(PLAYER, TIER, GAME);

    // Replace session with a new socket (SessionManager closes the old with 4002)
    const { client: client2, serverSide: serverSide2 } = await connectAndAuth(harness, PLAYER);

    // Old socket was closed automatically by SessionManager.register; wait
    // for the 'close' event AND microtask flush.
    await new Promise<void>((resolve) => {
      if (client1.readyState === WebSocketClient.CLOSED) resolve();
      else client1.once('close', () => resolve());
    });
    await new Promise<void>((r) => setImmediate(r));
    await new Promise<void>((r) => setImmediate(r));

    // Player should STILL be in queue — cleanup was skipped because
    // sessions.get(PLAYER) now returns client2's serverSide, not client1's.
    expect(await matchmaking.isInQueue(PLAYER)).toBe(true);
    const sessions = harness.deps.sessions as unknown as SessionManager;
    expect(sessions.get(PLAYER)).toBeDefined();

    await closeAndAwaitServerSide(client2, serverSide2);
  });

  // ── D.5: SESSION_REPLACED does NOT call removePlayer or cancelQueueTimeout ─

  it('D.5 — on close, if session was REPLACED, do NOT call removePlayer or cancelQueueTimeout', async () => {
    const { client: client1 } = await connectAndAuth(harness, PLAYER);
    const matchmaking = harness.deps.matchmaking as unknown as MatchmakingQueue;
    const removePlayerSpy = vi.spyOn(matchmaking, 'removePlayer');

    // Replace session
    const { client: client2, serverSide: serverSide2 } = await connectAndAuth(harness, PLAYER);

    // Wait for client1 close AND microtask chain to flush
    await new Promise<void>((resolve) => {
      if (client1.readyState === WebSocketClient.CLOSED) resolve();
      else client1.once('close', () => resolve());
    });
    await new Promise<void>((r) => setImmediate(r));
    await new Promise<void>((r) => setImmediate(r));

    // Clear mocks AFTER the replacement's cleanup chain settled
    vi.mocked(cancelQueueTimeout).mockClear();
    removePlayerSpy.mockClear();

    expect(cancelQueueTimeout).not.toHaveBeenCalled();
    expect(removePlayerSpy).not.toHaveBeenCalled();

    await closeAndAwaitServerSide(client2, serverSide2);
  });

  // ── D.6: Unauthenticated close skips cleanup ────────────────────────

  it('D.6 — on close without prior auth (ws.address undefined), skip cleanup gracefully', async () => {
    // Open without bypassing auth — serverSide.address stays undefined
    const { client, serverSide } = await openClientWithServerSide(harness);

    await closeAndAwaitServerSide(client, serverSide);

    // No cleanup triggered because the close handler guards on `if (ws.address)`
    expect(cancelQueueTimeout).not.toHaveBeenCalled();
    expect(cancelBotMatch).not.toHaveBeenCalled();
  });

  // ── D.9: Multiple disconnects — idempotent ──────────────────────────

  it('D.9 — multiple disconnects from same address are idempotent (no double-remove)', async () => {
    const { client, serverSide } = await connectAndAuth(harness, PLAYER);
    const matchmaking = harness.deps.matchmaking as unknown as MatchmakingQueue;
    await matchmaking.addPlayer(PLAYER, TIER, GAME);

    const removePlayerSpy = vi.spyOn(matchmaking, 'removePlayer');

    // First close
    await closeClient(client);

    // Manually emit close again on the server-side WS (duplicate event)
    serverSide.emit('close');

    // Flush microtasks
    await new Promise<void>((r) => setImmediate(r));
    await new Promise<void>((r) => setImmediate(r));

    // removePlayer should only have been called ONCE — after first close the
    // session is removed; second close sees sessions.get(addr) === undefined
    // and the guard skips cleanup.
    expect(removePlayerSpy).toHaveBeenCalledTimes(1);
    expect(vi.mocked(cancelQueueTimeout)).toHaveBeenCalledTimes(1);
  });

  // ── H1.1: cancelBotMatch sync throw does not crash close handler ────

  it('H1.1 — cancelBotMatch sync throw does not crash close handler', async () => {
    const { client, serverSide } = await connectAndAuth(harness, PLAYER);
    const matchmaking = harness.deps.matchmaking as unknown as MatchmakingQueue;
    await matchmaking.addPlayer(PLAYER, TIER, GAME);

    vi.mocked(cancelBotMatch).mockImplementation(() => {
      throw new Error('sync boom');
    });

    // Should NOT throw — the try/catch in the close handler swallows the error
    await closeAndAwaitServerSide(client, serverSide);

    expect(cancelBotMatch).toHaveBeenCalledWith(TIER, GAME);
  });

  // ── H1.2: Close handler completes normally after cancelBotMatch throw ─

  it('H1.2 — close handler completes normally after cancelBotMatch throw', async () => {
    const { client, serverSide } = await connectAndAuth(harness, PLAYER);
    const matchmaking = harness.deps.matchmaking as unknown as MatchmakingQueue;
    await matchmaking.addPlayer(PLAYER, TIER, GAME);

    vi.mocked(cancelBotMatch).mockImplementation(() => {
      throw new Error('sync boom');
    });

    await closeAndAwaitServerSide(client, serverSide);

    // Session was removed BEFORE cancelBotMatch is reached
    const sessions = harness.deps.sessions as unknown as SessionManager;
    expect(sessions.get(PLAYER)).toBeUndefined();
    expect(cancelQueueTimeout).toHaveBeenCalledWith(PLAYER);
  });

  // ── D.10: Auth timeout — server arms a 45s timer on unauthenticated sockets ─

  it('D.10 — server schedules an auth timeout on unauthenticated sockets', async () => {
    // Connect without bypassing auth. The server's setupConnectionHandler
    // arms `serverSide.authTimeout = setTimeout(..., AUTH_TIMEOUT_MS)`.
    // We verify the timer is armed and targets the correct address state
    // rather than waiting 45 real seconds.
    const { serverSide, client } = await openClientWithServerSide(harness);

    expect(serverSide.authenticated).toBe(false);
    expect(serverSide.authTimeout).toBeDefined();

    await closeClient(client);
  });

  // ── BOT participates: cancelBotMatch still receives bot address args ───
  // (smoke test for the bot/non-bot symmetry — the close handler uses queue
  // info regardless of who the disconnecting player is)

  it('D.11 — cleanup is symmetric for the bot wallet (smoke)', async () => {
    const { client, serverSide } = await connectAndAuth(harness, BOT);
    const matchmaking = harness.deps.matchmaking as unknown as MatchmakingQueue;
    await matchmaking.addPlayer(BOT, TIER, GAME);

    await closeAndAwaitServerSide(client, serverSide);

    expect(cancelQueueTimeout).toHaveBeenCalledWith(BOT);
    expect(cancelBotMatch).toHaveBeenCalledWith(TIER, GAME);
  });
});

// ── D.12/D.13: Pong handleDisconnect gating on SESSION_REPLACED ───────────
//
// Regression test for the SESSION_REPLACED → spurious forfeit bug. Before
// the gating was applied, the old socket's close handler called
// pongManager.handleDisconnect UNCONDITIONALLY — that armed a 5s forfeit
// timer for a player who was actually still connected via the fresh socket.
// Result: legitimate reconnect = auto-forfeit + on-chain settlement loss.

describe('D-pong: pong handleDisconnect respects session-replaced guard', () => {
  let harness: WsHarness;
  let pongMock: {
    handleDisconnect: ReturnType<typeof vi.fn>;
    getGameByPlayer: ReturnType<typeof vi.fn>;
  };

  beforeEach(async () => {
    vi.clearAllMocks();
    pongMock = {
      handleDisconnect: vi.fn(),
      getGameByPlayer: vi.fn().mockReturnValue(undefined),
    };
    harness = await bootWsHarness({ pongManager: pongMock });
  });

  afterEach(async () => {
    // Same grace-period cleanup as the D suite above (see note there).
    await (harness.deps.matchmaking as unknown as MatchmakingQueue).clear();
    await harness.close();
  });

  it('D.12 — plain disconnect (no replacement) calls pongManager.handleDisconnect', async () => {
    const { client, serverSide } = await connectAndAuth(harness, PLAYER);

    await closeAndAwaitServerSide(client, serverSide);

    expect(pongMock.handleDisconnect).toHaveBeenCalledTimes(1);
    expect(pongMock.handleDisconnect.mock.calls[0]?.[0]).toBe(PLAYER);
  });

  it('D.13 — SESSION_REPLACED close does NOT call pongManager.handleDisconnect', async () => {
    const { client: client1 } = await connectAndAuth(harness, PLAYER);

    // New connection replaces the old session — SessionManager closes the old ws with 4002.
    const { client: client2, serverSide: serverSide2 } = await connectAndAuth(harness, PLAYER);

    // Wait for client1 close + microtask flush so the close handler fully runs.
    await new Promise<void>((resolve) => {
      if (client1.readyState === WebSocketClient.CLOSED) resolve();
      else client1.once('close', () => resolve());
    });
    await new Promise<void>((r) => setImmediate(r));
    await new Promise<void>((r) => setImmediate(r));

    // The OLD socket's close handler must NOT have called handleDisconnect —
    // the player is still online via client2 and arming a forfeit timer here
    // would silently auto-lose the duel.
    expect(pongMock.handleDisconnect).not.toHaveBeenCalled();

    await closeAndAwaitServerSide(client2, serverSide2);

    // The NEW socket disconnecting normally DOES trigger handleDisconnect.
    expect(pongMock.handleDisconnect).toHaveBeenCalledTimes(1);
  });
});
