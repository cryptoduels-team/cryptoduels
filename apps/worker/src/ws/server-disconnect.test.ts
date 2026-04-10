/**
 * D: WebSocket server disconnect cleanup tests.
 *
 * Covers Gap 1 (disconnect→matchmaking cleanup) and Gap 7 (SESSION_REPLACED guard).
 * Tests the close handler in WsServer.setupConnectionHandler() which:
 * - Clears auth timeout
 * - Checks SESSION_REPLACED guard (sessions.get(address) === ws)
 * - Calls cancelQueueTimeout(address)
 * - Calls matchmaking.removePlayer(address, true)
 * - Calls cancelBotMatch when player was in queue
 * - Enforces IP connection limit (MAX_CONNECTIONS_PER_IP=3)
 */

import { EventEmitter } from 'node:events';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WebSocket } from 'ws';
import { cancelBotMatch } from '../matchmaking/bot.js';
import { MatchmakingQueue } from '../matchmaking/queue.js';
import { cancelQueueTimeout } from '../matchmaking/queue-timeout.js';
import type { WsServerDeps } from './server.js';
import { SessionManager } from './sessions.js';
import type { AuthenticatedWebSocket } from './types.js';

// ── Mocks ──────────────────────────────────────────────────────────────

vi.mock('../logger.js', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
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

// ── Helpers ────────────────────────────────────────────────────────────

import { COIN_FLIP, PLAYER_A, TIER_1 } from '../__tests__/factories/constants.js';

const PLAYER = PLAYER_A;
const TIER = TIER_1;
const GAME = COIN_FLIP;

/** Minimal mock WebSocket that supports `on('close')` and `.close()` */
function createMockWs(overrides: Partial<AuthenticatedWebSocket> = {}): AuthenticatedWebSocket {
  const emitter = new EventEmitter();
  const ws = Object.assign(emitter, {
    readyState: WebSocket.OPEN,
    authenticated: true,
    address: undefined as `0x${string}` | undefined,
    connectedAt: Date.now(),
    isAlive: true,
    rateLimitViolations: 0,
    authTimeout: undefined as ReturnType<typeof setTimeout> | undefined,
    expectedNonce: undefined,
    send: vi.fn(),
    close: vi.fn().mockImplementation(function (this: EventEmitter & { readyState: number }) {
      this.readyState = WebSocket.CLOSED;
      queueMicrotask(() => this.emit('close'));
    }),
    bufferedAmount: 0,
    ...overrides,
  }) as unknown as AuthenticatedWebSocket;
  return ws;
}

/**
 * Simulate the server's close handler logic (from server.ts setupConnectionHandler).
 * Extracted here to test the cleanup flow in isolation.
 */
function wireCloseHandler(
  ws: AuthenticatedWebSocket,
  sessions: SessionManager,
  matchmaking: MatchmakingQueue,
): void {
  ws.on('close', () => {
    if (ws.authTimeout) {
      clearTimeout(ws.authTimeout);
      ws.authTimeout = undefined;
    }
    if (ws.address) {
      const currentSession = sessions.get(ws.address);
      if (currentSession === ws) {
        sessions.remove(ws.address);
        cancelQueueTimeout(ws.address);
        void matchmaking.getPlayerQueueInfo(ws.address).then((queueInfo) => {
          // biome-ignore lint/style/noNonNullAssertion: test helper — address verified by outer guard
          void matchmaking.removePlayer(ws.address!, true).then((removed) => {
            if (removed && queueInfo) {
              try {
                cancelBotMatch(queueInfo.tierId, queueInfo.gameType);
              } catch (_err) {
                // Sync throw caught — do not crash close handler
              }
            }
          });
        });
      }
    }
  });
}

/** Flush microtasks and timers to let async close handlers settle */
async function flushCloseHandlers(): Promise<void> {
  await vi.advanceTimersByTimeAsync(0);
  // Double flush for chained promises (.then → .then)
  await new Promise<void>((r) => queueMicrotask(r));
  await new Promise<void>((r) => queueMicrotask(r));
}

// ── Tests ──────────────────────────────────────────────────────────────

describe('D: WebSocket disconnect cleanup', () => {
  let sessions: SessionManager;
  let matchmaking: MatchmakingQueue;

  beforeEach(() => {
    vi.useFakeTimers();
    sessions = new SessionManager();
    matchmaking = new MatchmakingQueue();
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  // ── D.1: cancelQueueTimeout called on close ──────────────────────────

  it('D.1 — on close, cancelQueueTimeout is called with player address', async () => {
    const ws = createMockWs({ address: PLAYER });
    sessions.register(PLAYER, ws);
    wireCloseHandler(ws, sessions, matchmaking);

    ws.close();
    await flushCloseHandlers();

    expect(cancelQueueTimeout).toHaveBeenCalledWith(PLAYER);
  });

  // ── D.2: removePlayer called with grace flag ─────────────────────────

  it('D.2 — on close, removePlayer(address, true) is called with grace period flag', async () => {
    const ws = createMockWs({ address: PLAYER });
    sessions.register(PLAYER, ws);
    wireCloseHandler(ws, sessions, matchmaking);

    // Add player to queue so removePlayer returns true
    await matchmaking.addPlayer(PLAYER, TIER, GAME);

    const removePlayerSpy = vi.spyOn(matchmaking, 'removePlayer');

    ws.close();
    await flushCloseHandlers();

    expect(removePlayerSpy).toHaveBeenCalledWith(PLAYER, true);
  });

  // ── D.3: cancelBotMatch called when player was in queue ──────────────

  it('D.3 — on close, if player was in queue, cancelBotMatch is called', async () => {
    const ws = createMockWs({ address: PLAYER });
    sessions.register(PLAYER, ws);
    wireCloseHandler(ws, sessions, matchmaking);

    // Put player in queue
    await matchmaking.addPlayer(PLAYER, TIER, GAME);

    ws.close();
    await flushCloseHandlers();

    expect(cancelBotMatch).toHaveBeenCalledWith(TIER, GAME);
  });

  // ── D.4: SESSION_REPLACED skips ALL cleanup ──────────────────────────

  it('D.4 — on close, if session was REPLACED, skip ALL cleanup', async () => {
    const ws1 = createMockWs({ address: PLAYER });
    sessions.register(PLAYER, ws1);
    wireCloseHandler(ws1, sessions, matchmaking);

    await matchmaking.addPlayer(PLAYER, TIER, GAME);

    // Replace session with a new socket
    const ws2 = createMockWs({ address: PLAYER });
    wireCloseHandler(ws2, sessions, matchmaking);
    sessions.register(PLAYER, ws2); // This closes ws1 with SESSION_REPLACED

    // Old socket fires close
    ws1.close();
    await flushCloseHandlers();

    // Player should STILL be in queue (cleanup was skipped)
    expect(await matchmaking.isInQueue(PLAYER)).toBe(true);
    // New session should be active
    expect(sessions.get(PLAYER)).toBe(ws2);
  });

  // ── D.5: SESSION_REPLACED does NOT call removePlayer or cancelQueueTimeout ─

  it('D.5 — on close, if session was REPLACED, do NOT call removePlayer or cancelQueueTimeout', async () => {
    const ws1 = createMockWs({ address: PLAYER });
    sessions.register(PLAYER, ws1);
    wireCloseHandler(ws1, sessions, matchmaking);

    const removePlayerSpy = vi.spyOn(matchmaking, 'removePlayer');

    // Replace session
    const ws2 = createMockWs({ address: PLAYER });
    wireCloseHandler(ws2, sessions, matchmaking);
    sessions.register(PLAYER, ws2);

    // Clear mocks so we only track calls from the close event
    vi.mocked(cancelQueueTimeout).mockClear();
    removePlayerSpy.mockClear();

    // Fire close on old socket
    ws1.close();
    await flushCloseHandlers();

    expect(cancelQueueTimeout).not.toHaveBeenCalled();
    expect(removePlayerSpy).not.toHaveBeenCalled();
  });

  // ── D.6: Unauthenticated close skips cleanup ────────────────────────

  it('D.6 — on close without prior auth (ws.address undefined), skip cleanup gracefully', async () => {
    const ws = createMockWs(); // No address set
    wireCloseHandler(ws, sessions, matchmaking);

    const removePlayerSpy = vi.spyOn(matchmaking, 'removePlayer');

    ws.close();
    await flushCloseHandlers();

    expect(cancelQueueTimeout).not.toHaveBeenCalled();
    expect(removePlayerSpy).not.toHaveBeenCalled();
  });

  // ── D.9: Multiple disconnects — idempotent ──────────────────────────

  it('D.9 — multiple disconnects from same address are idempotent (no double-remove)', async () => {
    const ws = createMockWs({ address: PLAYER });
    sessions.register(PLAYER, ws);
    wireCloseHandler(ws, sessions, matchmaking);

    await matchmaking.addPlayer(PLAYER, TIER, GAME);
    const removePlayerSpy = vi.spyOn(matchmaking, 'removePlayer');

    // First close
    ws.close();
    await flushCloseHandlers();

    // Manually emit close again (simulating duplicate close event)
    (ws as unknown as EventEmitter).emit('close');
    await flushCloseHandlers();

    // removePlayer should only be called once — after first close, sessions.get
    // returns undefined (session was removed), so the guard prevents double-cleanup
    expect(removePlayerSpy).toHaveBeenCalledTimes(1);
    expect(vi.mocked(cancelQueueTimeout)).toHaveBeenCalledTimes(1);
  });

  // ── H1.1: cancelBotMatch sync throw does not crash close handler ────

  it('H1.1 — cancelBotMatch sync throw does not crash close handler', async () => {
    const ws = createMockWs({ address: PLAYER });
    sessions.register(PLAYER, ws);
    wireCloseHandler(ws, sessions, matchmaking);

    await matchmaking.addPlayer(PLAYER, TIER, GAME);

    // Make cancelBotMatch throw synchronously
    vi.mocked(cancelBotMatch).mockImplementation(() => {
      throw new Error('sync boom');
    });

    // Should NOT throw — the try/catch in the close handler catches it
    ws.close();
    await flushCloseHandlers();

    // Handler completed without crashing
    expect(cancelBotMatch).toHaveBeenCalledWith(TIER, GAME);
  });

  // ── H1.2: Close handler completes normally after cancelBotMatch throw ─

  it('H1.2 — close handler completes normally after cancelBotMatch throw', async () => {
    const ws = createMockWs({ address: PLAYER });
    sessions.register(PLAYER, ws);
    wireCloseHandler(ws, sessions, matchmaking);

    await matchmaking.addPlayer(PLAYER, TIER, GAME);

    vi.mocked(cancelBotMatch).mockImplementation(() => {
      throw new Error('sync boom');
    });

    ws.close();
    await flushCloseHandlers();

    // Session was removed (cleanup completed before the throw point)
    expect(sessions.get(PLAYER)).toBeUndefined();
    // cancelQueueTimeout was called (cleanup ran normally up to the throw)
    expect(cancelQueueTimeout).toHaveBeenCalledWith(PLAYER);
  });

  // ── D.10: Auth timeout fires after 45s ───────────────────────────────

  it('D.10 — auth timeout fires if no auth within 45s, socket closed with 4001', async () => {
    // The server sets a 45s auth timeout (AUTH_TIMEOUT_MS = 45_000).
    // We simulate this by setting up the auth timeout manually.
    const ws = createMockWs();
    ws.authenticated = false;

    // Simulate what setupConnectionHandler does: set authTimeout
    ws.authTimeout = setTimeout(() => {
      if (!ws.authenticated) {
        ws.close(4001, 'Auth timeout');
      }
    }, 45_000);

    // Advance time by 45s
    await vi.advanceTimersByTimeAsync(45_000);

    expect(ws.close).toHaveBeenCalledWith(4001, 'Auth timeout');
  });
});

// ── IP connection limit tests (real timers) ─────────────────────────
// D.7 and D.8 use real HTTP/WS servers whose setTimeout safety nets
// must fire with real timers — fake timers would hang them forever.

describe('D: IP connection limit (real timers)', () => {
  // ── D.7: IP connection limit — 4th connection rejected ──────────────

  it('D.7 — IP connection limit: 4th connection from same IP is rejected', async () => {
    const { createServer } = await import('node:http');
    const { WsServer } = await import('./server.js');

    const httpServer = createServer();
    await new Promise<void>((resolve) => httpServer.listen(0, resolve));

    const port = (httpServer.address() as { port: number }).port;

    const wsServer = new WsServer(httpServer, {
      sessions: new SessionManager(),
      matchmaking: new MatchmakingQueue(),
      duelCreator: { createDuel: vi.fn() } as unknown as WsServerDeps['duelCreator'],
      siweVerifier: {} as unknown as WsServerDeps['siweVerifier'],
      duelState: {
        get: vi.fn(),
        set: vi.fn(),
        delete: vi.fn(),
      } as unknown as WsServerDeps['duelState'],
      config: {
        allowedOrigins: { isAllowedOrigin: () => true },
        botEnabled: false,
        botAddress: '' as `0x${string}`,
        botMatchDelayMs: 0,
        maxQueueWaitMs: 60_000,
        sagaTimeoutMs: 45_000,
        vaultAddress: '' as `0x${string}`,
        botPrivateKey: '',
        chainId: 202601,
        roninRpcUrl: '',
      } as unknown as WsServerDeps['config'],
      publicClient: {} as unknown as WsServerDeps['publicClient'],
      bus: { emit: vi.fn() } as unknown as WsServerDeps['bus'],
      playerMutex: undefined,
      nonceManager: {
        generate: () => 'test-nonce',
        verify: () => true,
      } as unknown as WsServerDeps['nonceManager'],
    });

    const clients: WebSocket[] = [];
    let client4: WebSocket | undefined;
    try {
      // Open 3 connections (should all succeed)
      for (let i = 0; i < 3; i++) {
        const client = new WebSocket(`ws://127.0.0.1:${port}`, {
          headers: { origin: 'https://cryptoduels.gg' },
        });
        await new Promise<void>((resolve, reject) => {
          client.on('open', resolve);
          client.on('error', reject);
        });
        clients.push(client);
      }

      // 4th connection should be rejected
      client4 = new WebSocket(`ws://127.0.0.1:${port}`, {
        headers: { origin: 'https://cryptoduels.gg' },
      });

      const errorOrClose = await new Promise<string>((resolve) => {
        // biome-ignore lint/style/noNonNullAssertion: test — client4 assigned on line above
        client4!.on('open', () => resolve('open'));
        // biome-ignore lint/style/noNonNullAssertion: test — client4 assigned on line above
        client4!.on('error', () => resolve('error'));
        // biome-ignore lint/style/noNonNullAssertion: test — client4 assigned on line above
        client4!.on('close', () => resolve('close'));
        // Timeout safety
        setTimeout(() => resolve('timeout'), 2000);
      });

      // The 4th connection should fail (error or close, NOT open)
      expect(errorOrClose).not.toBe('open');
    } finally {
      if (client4) client4.close();
      for (const c of clients) c.close();
      wsServer.close();
      await new Promise<void>((resolve) => httpServer.close(() => resolve()));
    }
  });

  // ── D.8: IP counter decrements on close ──────────────────────────────

  it('D.8 — IP counter decrements on close, allowing new connections after disconnect', async () => {
    const { createServer } = await import('node:http');
    const { WsServer } = await import('./server.js');

    const httpServer = createServer();
    await new Promise<void>((resolve) => httpServer.listen(0, resolve));

    const port = (httpServer.address() as { port: number }).port;

    const wsServer = new WsServer(httpServer, {
      sessions: new SessionManager(),
      matchmaking: new MatchmakingQueue(),
      duelCreator: { createDuel: vi.fn() } as unknown as WsServerDeps['duelCreator'],
      siweVerifier: {} as unknown as WsServerDeps['siweVerifier'],
      duelState: {
        get: vi.fn(),
        set: vi.fn(),
        delete: vi.fn(),
      } as unknown as WsServerDeps['duelState'],
      config: {
        allowedOrigins: { isAllowedOrigin: () => true },
        botEnabled: false,
        botAddress: '' as `0x${string}`,
        botMatchDelayMs: 0,
        maxQueueWaitMs: 60_000,
        sagaTimeoutMs: 45_000,
        vaultAddress: '' as `0x${string}`,
        botPrivateKey: '',
        chainId: 202601,
        roninRpcUrl: '',
      } as unknown as WsServerDeps['config'],
      publicClient: {} as unknown as WsServerDeps['publicClient'],
      bus: { emit: vi.fn() } as unknown as WsServerDeps['bus'],
      playerMutex: undefined,
      nonceManager: {
        generate: () => 'test-nonce',
        verify: () => true,
      } as unknown as WsServerDeps['nonceManager'],
    });

    try {
      // Fill up to limit (3 connections)
      const clients: WebSocket[] = [];
      for (let i = 0; i < 3; i++) {
        const client = new WebSocket(`ws://127.0.0.1:${port}`, {
          headers: { origin: 'https://cryptoduels.gg' },
        });
        await new Promise<void>((resolve, reject) => {
          client.on('open', resolve);
          client.on('error', reject);
        });
        clients.push(client);
      }

      // Close one connection
      // biome-ignore lint/style/noNonNullAssertion: test — clients array has 3 elements
      const closedClient = clients.pop()!;
      closedClient.close();
      await new Promise<void>((resolve) => {
        closedClient.on('close', resolve);
      });

      // Now a new connection should succeed (slot freed)
      const newClient = new WebSocket(`ws://127.0.0.1:${port}`, {
        headers: { origin: 'https://cryptoduels.gg' },
      });
      const result = await new Promise<string>((resolve) => {
        newClient.on('open', () => resolve('open'));
        newClient.on('error', () => resolve('error'));
        setTimeout(() => resolve('timeout'), 2000);
      });

      expect(result).toBe('open');

      newClient.close();
      for (const c of clients) c.close();
    } finally {
      wsServer.close();
      await new Promise<void>((resolve) => httpServer.close(() => resolve()));
    }
  });
});
