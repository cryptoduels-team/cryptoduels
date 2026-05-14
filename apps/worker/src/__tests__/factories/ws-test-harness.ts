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
import WebSocketClient from 'ws';
import { WsServer, type WsServerDeps } from '../../ws/server.js';

export const ALLOWED_ORIGIN = 'http://allowed.test';

/**
 * Override hook for individual deps. Each field is optional; unspecified
 * fields fall back to the default stub.
 */
export interface WsHarnessDepsOverrides {
  isAllowedOrigin?: (origin: string) => boolean;
  generateNonce?: () => string;
  sessionsGet?: (address: `0x${string}`) => unknown;
  sessionsRegister?: (...args: unknown[]) => void;
  sessionsRemove?: (address: `0x${string}`) => void;
  getPlayerQueueInfo?: (address: `0x${string}`) => Promise<{ tierId: number; gameType: number } | null>;
  removePlayer?: (address: `0x${string}`, gracePeriod: boolean) => Promise<boolean>;
}

/** Default deps for tests that only need the upgrade-handler paths. */
export function buildHarnessDeps(overrides: WsHarnessDepsOverrides = {}): WsServerDeps {
  return {
    config: {
      allowedOrigins: {
        isAllowedOrigin: overrides.isAllowedOrigin ?? ((origin) => origin === ALLOWED_ORIGIN),
      },
    },
    nonceManager: {
      generate: vi.fn(overrides.generateNonce ?? (() => 'test-nonce')),
      consume: vi.fn(),
    },
    sessions: {
      get: vi.fn(overrides.sessionsGet ?? (() => undefined)),
      register: vi.fn(overrides.sessionsRegister ?? (() => undefined)),
      remove: vi.fn(overrides.sessionsRemove ?? (() => undefined)),
    },
    matchmaking: {
      getPlayerQueueInfo: vi.fn(overrides.getPlayerQueueInfo ?? (async () => null)),
      removePlayer: vi.fn(overrides.removePlayer ?? (async () => false)),
    },
    siweVerifier: { verify: vi.fn() },
    duelCreator: {},
    duelState: {},
    publicClient: {},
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
export async function bootWsHarness(
  overrides: WsHarnessDepsOverrides = {},
): Promise<WsHarness> {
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

/** Close a client and wait for the `close` event. */
export async function closeClient(client: WebSocketClient): Promise<void> {
  if (client.readyState === WebSocketClient.CLOSED) return;
  await new Promise<void>((resolve) => {
    client.once('close', () => resolve());
    client.close();
  });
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
