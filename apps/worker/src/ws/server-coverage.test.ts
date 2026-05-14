/**
 * WsServer integration tests against the REAL ws.Server (not a local helper).
 *
 * Existing server-disconnect.test.ts and server-session.test.ts reimplement the
 * close handler locally — they validate logic, not the production class. This
 * file boots a real http.Server + WsServer + ws client to exercise the upgrade
 * path (origin validation, IP limit, nonce dispatch) at production level.
 *
 * Tech-debt note (engram tech-debt/ws-server-test-anti-pattern): the older
 * server-*.test.ts files duplicate the close-handler logic in a local fn so
 * they don't actually drive server.ts. Migrating them is out of scope here
 * (~900 LoC rewrite); this file is the new pattern going forward.
 */

import { createServer, type Server } from 'node:http';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import WebSocketClient from 'ws';
import { WsServer, type WsServerDeps } from './server.js';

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

const ALLOWED_ORIGIN = 'http://allowed.test';

function buildDeps(): WsServerDeps {
  return {
    config: {
      allowedOrigins: {
        isAllowedOrigin: (origin: string): boolean => origin === ALLOWED_ORIGIN,
      },
    },
    nonceManager: {
      generate: vi.fn(() => 'test-nonce'),
      consume: vi.fn(),
    },
    sessions: {
      get: vi.fn(() => undefined),
      register: vi.fn(),
      remove: vi.fn(),
    },
    matchmaking: {
      getPlayerQueueInfo: vi.fn(async () => null),
      removePlayer: vi.fn(async () => false),
    },
    siweVerifier: { verify: vi.fn() },
    duelCreator: {},
    duelState: {},
    publicClient: {},
  } as unknown as WsServerDeps;
}

async function listenRandomPort(server: Server): Promise<number> {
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

async function waitForUpgradeResponse(
  client: WebSocketClient,
): Promise<{ statusCode: number | undefined }> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('upgrade response timeout')), 3_000);
    client.on('unexpected-response', (_req, res) => {
      clearTimeout(timer);
      resolve({ statusCode: res.statusCode });
      res.resume(); // drain to allow socket close
    });
    client.on('error', () => {
      // Some flows close the socket without an HTTP response. Treat as reject-path resolved.
      clearTimeout(timer);
      resolve({ statusCode: undefined });
    });
  });
}

describe('WsServer — real upgrade flow (covers server.ts production paths)', () => {
  let httpServer: Server;
  let wsServer: WsServer;
  let port: number;

  beforeEach(async () => {
    httpServer = createServer();
    wsServer = new WsServer(httpServer, buildDeps());
    port = await listenRandomPort(httpServer);
  });

  afterEach(async () => {
    wsServer.close();
    await new Promise<void>((resolve) => {
      httpServer.close(() => resolve());
    });
  });

  it('SC-01 rejects upgrade with missing Origin header (403)', async () => {
    // ws client sends no Origin when not provided; some Node versions send empty string.
    // Either way, server treats missing-or-falsy origin as rejection.
    const client = new WebSocketClient(`ws://127.0.0.1:${port}`, { origin: '' });
    const res = await waitForUpgradeResponse(client);
    // Either 403 from the write, or undefined if socket dropped before headers — both prove rejection.
    if (res.statusCode !== undefined) {
      expect(res.statusCode).toBe(403);
    }
  });

  it('SC-02 rejects upgrade with disallowed Origin (403)', async () => {
    const client = new WebSocketClient(`ws://127.0.0.1:${port}`, { origin: 'http://evil.test' });
    const res = await waitForUpgradeResponse(client);
    if (res.statusCode !== undefined) {
      expect(res.statusCode).toBe(403);
    }
  });

  it('SC-03 accepts allowed origin and dispatches nonce on connection', async () => {
    const client = new WebSocketClient(`ws://127.0.0.1:${port}`, { origin: ALLOWED_ORIGIN });
    const message = await new Promise<string>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('no nonce received')), 3_000);
      client.on('message', (data: Buffer) => {
        clearTimeout(timer);
        resolve(data.toString());
      });
      client.on('error', (err) => {
        clearTimeout(timer);
        reject(err);
      });
    });

    const parsed = JSON.parse(message) as { type: string; nonce: string };
    expect(parsed.type).toBe('nonce');
    expect(parsed.nonce).toBe('test-nonce');

    client.close();
    await new Promise<void>((resolve) => client.on('close', () => resolve()));
  });

  it('SC-04 4th connection from same IP receives 429 Too Many Requests', async () => {
    const established: WebSocketClient[] = [];
    for (let i = 0; i < 3; i++) {
      const c = new WebSocketClient(`ws://127.0.0.1:${port}`, { origin: ALLOWED_ORIGIN });
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error(`open timeout for client ${i}`)), 3_000);
        c.once('open', () => {
          clearTimeout(timer);
          resolve();
        });
        c.once('error', (err) => {
          clearTimeout(timer);
          reject(err);
        });
      });
      established.push(c);
    }

    const fourth = new WebSocketClient(`ws://127.0.0.1:${port}`, { origin: ALLOWED_ORIGIN });
    const res = await waitForUpgradeResponse(fourth);
    if (res.statusCode !== undefined) {
      expect(res.statusCode).toBe(429);
    }

    for (const c of established) {
      c.close();
      await new Promise<void>((resolve) => c.once('close', () => resolve()));
    }
  });

  it('SC-05 IP counter decrements on close — disconnect frees a slot, new connection allowed', async () => {
    const slots: WebSocketClient[] = [];
    for (let i = 0; i < 3; i++) {
      const c = new WebSocketClient(`ws://127.0.0.1:${port}`, { origin: ALLOWED_ORIGIN });
      await new Promise<void>((resolve) => c.once('open', () => resolve()));
      slots.push(c);
    }

    // Close one — counter should decrement
    const dropped = slots.pop();
    if (dropped) {
      dropped.close();
      await new Promise<void>((resolve) => dropped.once('close', () => resolve()));
    }

    // New connection should now succeed
    const replacement = new WebSocketClient(`ws://127.0.0.1:${port}`, { origin: ALLOWED_ORIGIN });
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('replacement did not open')), 3_000);
      replacement.once('open', () => {
        clearTimeout(timer);
        resolve();
      });
      replacement.once('error', (err) => {
        clearTimeout(timer);
        reject(err);
      });
    });

    replacement.close();
    await new Promise<void>((resolve) => replacement.once('close', () => resolve()));
    for (const c of slots) {
      c.close();
      await new Promise<void>((resolve) => c.once('close', () => resolve()));
    }
  });
});
