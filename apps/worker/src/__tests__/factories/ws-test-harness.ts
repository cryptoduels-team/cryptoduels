/**
 * WebSocket test harness — boots a real http.Server + WsServer for tests.
 *
 * Replaces the local helper anti-pattern (`wireCloseHandler` /
 * `simulateCloseHandler`) documented in engram #1368. Tests that re-implement
 * the production close handler validate only the helper — coverage of the
 * real `WsServer` stays low and prod-side drift goes unnoticed.
 *
 * Use this harness when a test needs to exercise:
 *   - The upgrade handler (origin, IP limit, nonce dispatch).
 *   - The connection handler (auth timeout, message routing).
 *   - The close handler (session cleanup, queue cleanup, IP counter decrement).
 *
 * Companion to `vitest-worker-testing/SKILL.md §4` (real ws.Server pattern).
 */

import { createServer, type Server as HttpServer } from 'node:http';
import { vi } from 'vitest';
import WebSocketClient, { type WebSocket as WebSocketServerInstance } from 'ws';
import { MatchmakingQueue } from '../../matchmaking/queue.js';
import { WsServer, type WsServerDeps } from '../../ws/server.js';
import { SessionManager } from '../../ws/sessions.js';
import type { AuthenticatedWebSocket } from '../../ws/types.js';

export const ALLOWED_ORIGIN = 'http://allowed.test';

/**
 * Override hook for individual deps. Each field is optional; unspecified
 * fields fall back to the default stub.
 *
 * For tests that exercise the close handler's session/queue cleanup paths,
 * pass `sessions` and `matchmaking` as real instances (SessionManager,
 * MatchmakingQueue) — the close handler does `sessions.get(addr) === ws`
 * identity checks and `matchmaking.getPlayerQueueInfo()` lookups that a
 * naive stub can't model faithfully.
 */
export interface WsHarnessDepsOverrides {
  isAllowedOrigin?: (origin: string) => boolean;
  generateNonce?: () => string;
  sessions?: SessionManager;
  matchmaking?: MatchmakingQueue;
  /**
   * Optional PongGameManager stub — tests that exercise the Pong disconnect
   * path (forfeit timer + session-replaced guard) inject a spy here. When
   * omitted, the harness leaves the dep undefined (matches the chess-only
   * production shape before the Pong wiring lands).
   */
  pongManager?: unknown;
  /**
   * Optional Redis stub. Left undefined by default on purpose: wiring it turns
   * the mm:cooldown anti-spam gate on, and most harness tests join twice.
   */
  redis?: unknown;
}

/** Default deps for tests that only need the upgrade-handler paths. */
export function buildHarnessDeps(overrides: WsHarnessDepsOverrides = {}): WsServerDeps {
  const sessions = overrides.sessions ?? new SessionManager();
  const matchmaking = overrides.matchmaking ?? new MatchmakingQueue();

  return {
    config: {
      allowedOrigins: {
        isAllowedOrigin: overrides.isAllowedOrigin ?? ((origin) => origin === ALLOWED_ORIGIN),
      },
      // Prevent WsServer's startup-time deployment-marker WARN from firing in
      // tests where CI happens to set VERCEL/RAILWAY/etc. — see server.ts.
      trustProxy: true,
      // The TCP peer in this harness is 127.0.0.1, so loopback must be trusted
      // for XFF parsing to even run when a test wants to exercise it. Tests
      // that don't supply XFF receive the loopback fallback unchanged.
      trustedProxyCidrs: ['127.0.0.1/32', '::1/128'] as readonly string[],
      maxConnectionsPerIp: 3,
    },
    nonceManager: {
      generate: vi.fn(overrides.generateNonce ?? (() => 'test-nonce')),
      consume: vi.fn(),
    },
    sessions,
    matchmaking,
    redis: overrides.redis as WsServerDeps['redis'],
    siweVerifier: { verify: vi.fn() },
    duelCreator: {},
    duelState: {},
    publicClient: {},
    pongManager: overrides.pongManager,
  } as unknown as WsServerDeps;
}

/** Bound state for a single live harness. */
export interface WsHarness {
  readonly httpServer: HttpServer;
  readonly wsServer: WsServer;
  readonly port: number;
  readonly deps: WsServerDeps;
  /** Tear down both servers; safe to call multiple times. */
  close(): Promise<void>;
}

async function listenRandomPort(server: HttpServer): Promise<number> {
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      if (addr === null || typeof addr === 'string') {
        reject(new Error('failed to bind port'));
        return;
      }
      resolve(addr.port);
    });
  });
}

/**
 * Boot a real http.Server + WsServer on a random localhost port.
 *
 * Caller MUST invoke `harness.close()` in `afterEach` / `afterAll` to release
 * the port. Vitest's `pool: 'forks'` isolates per-file but cleanup inside a
 * file still matters.
 */
export async function bootWsHarness(overrides: WsHarnessDepsOverrides = {}): Promise<WsHarness> {
  const httpServer = createServer();
  const deps = buildHarnessDeps(overrides);
  const wsServer = new WsServer(httpServer, deps);
  const port = await listenRandomPort(httpServer);

  let closed = false;
  const close = async (): Promise<void> => {
    if (closed) return;
    closed = true;
    wsServer.close();
    await new Promise<void>((resolve) => {
      httpServer.close(() => resolve());
    });
  };

  return { httpServer, wsServer, port, deps, close };
}

/**
 * Promise that resolves with the upgrade HTTP response status, or undefined
 * if the socket dropped before headers arrived (also a valid rejection
 * signal). Caller decides which to assert.
 */
export async function captureUpgradeOutcome(
  client: WebSocketClient,
  timeoutMs = 3_000,
): Promise<{ statusCode: number | undefined }> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('upgrade outcome timeout')), timeoutMs);
    client.on('unexpected-response', (_req, res) => {
      clearTimeout(timer);
      resolve({ statusCode: res.statusCode });
      res.resume(); // drain so the socket can close cleanly
    });
    client.on('error', () => {
      clearTimeout(timer);
      resolve({ statusCode: undefined });
    });
  });
}

/**
 * Open a ws client and wait for it to reach the `open` state. Throws if the
 * upgrade is rejected or times out.
 */
export async function openClient(
  port: number,
  origin: string = ALLOWED_ORIGIN,
  timeoutMs = 3_000,
): Promise<WebSocketClient> {
  const client = new WebSocketClient(`ws://127.0.0.1:${port}`, { origin });
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('client open timeout')), timeoutMs);
    client.once('open', () => {
      clearTimeout(timer);
      resolve();
    });
    client.once('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
  });
  return client;
}

/**
 * Open a client AND capture the server-side `WebSocket` instance that
 * represents it. The server-side instance is required for tests that need
 * to drive the close handler (`server.ts`) directly — its `'close'` listener
 * is what runs the cleanup path.
 *
 * `WsServer` is built with `clientTracking: false`, so `wss.clients` stays
 * empty. We capture the server-side `ws` via a one-shot `'connection'`
 * listener registered BEFORE the client opens.
 */
export async function openClientWithServerSide(
  harness: WsHarness,
  origin: string = ALLOWED_ORIGIN,
  timeoutMs = 3_000,
): Promise<{ client: WebSocketClient; serverSide: AuthenticatedWebSocket }> {
  const serverSidePromise = new Promise<WebSocketServerInstance>((resolve) => {
    harness.wsServer.wss.once('connection', (ws) => resolve(ws));
  });

  const client = new WebSocketClient(`ws://127.0.0.1:${harness.port}`, { origin });
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('client open timeout')), timeoutMs);
    client.once('open', () => {
      clearTimeout(timer);
      resolve();
    });
    client.once('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
  });

  const serverSide = (await serverSidePromise) as AuthenticatedWebSocket;
  return { client, serverSide };
}

/**
 * Open a client, capture its server-side `WebSocket`, and bypass SIWE auth
 * by stamping the server-side instance directly: set `address`, mark
 * `authenticated`, clear the auth timeout, and register the session.
 *
 * This lets tests drive the close handler (which gates on `ws.address` and
 * `sessions.get(addr) === ws`) without simulating the full SIWE flow.
 *
 * The default `harness.deps.sessions` is a real `SessionManager` so this
 * registration is observable by the production close handler.
 */
export async function connectAndAuth(
  harness: WsHarness,
  address: `0x${string}`,
  origin: string = ALLOWED_ORIGIN,
): Promise<{ client: WebSocketClient; serverSide: AuthenticatedWebSocket }> {
  const { client, serverSide } = await openClientWithServerSide(harness, origin);

  serverSide.address = address;
  serverSide.authenticated = true;
  if (serverSide.authTimeout) {
    clearTimeout(serverSide.authTimeout);
    serverSide.authTimeout = undefined;
  }

  const sessions = harness.deps.sessions as unknown as SessionManager;
  sessions.register(address, serverSide);

  return { client, serverSide };
}

/** Close a client and wait for the `close` event. */
export async function closeClient(client: WebSocketClient): Promise<void> {
  if (client.readyState === WebSocketClient.CLOSED) return;
  await new Promise<void>((resolve) => {
    client.once('close', () => resolve());
    client.close();
  });
}

/**
 * Close the client AND wait until the server-side close handler has finished
 * its async cleanup chain. Required for any test that asserts cleanup
 * side-effects (cancelQueueTimeout, removePlayer, cancelBotMatch), because
 * the `server.ts` close listener resolves them through a chain of `.then(...)`
 * callbacks that need extra microtask ticks after the WS 'close' event.
 */
export async function closeAndAwaitServerSide(
  client: WebSocketClient,
  serverSide: AuthenticatedWebSocket,
): Promise<void> {
  const serverClosed = new Promise<void>((resolve) => {
    type ClosableState = { readyState: number };
    const STATE_CLOSED = 3; // WebSocket.CLOSED — avoids importing the static
    if ((serverSide as unknown as ClosableState).readyState === STATE_CLOSED) {
      resolve();
      return;
    }
    serverSide.once('close', () => resolve());
  });
  await closeClient(client);
  await serverClosed;
  // Flush the close-handler's nested .then chains
  await new Promise<void>((r) => setImmediate(r));
  await new Promise<void>((r) => setImmediate(r));
}

/**
 * Read the first JSON message from a client (e.g. the initial nonce dispatch).
 * Rejects on error or timeout.
 */
export async function readFirstMessage<T = unknown>(
  client: WebSocketClient,
  timeoutMs = 3_000,
): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('no message received')), timeoutMs);
    client.once('message', (data: Buffer) => {
      clearTimeout(timer);
      try {
        resolve(JSON.parse(data.toString()) as T);
      } catch (err) {
        reject(err);
      }
    });
    client.once('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
  });
}
