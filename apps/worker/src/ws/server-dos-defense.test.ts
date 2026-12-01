/**
 * DoS defense: WebSocketServer must explicitly set maxBufferedChunks and
 * maxFragments to prevent fragment-flood DoS.
 *
 * Currently (server.ts line 35-48) the constructor relies on ws library defaults
 * ("we rely on the library defaults") and passes NO DoS-hardening options.
 * Per ws-protocol SKILL.md, the options should be explicit to prevent DoS.
 *
 * We intercept WebSocketServer via vi.mock factory (hoisted to top of file)
 * and capture the options object passed to the constructor.
 */

import { createServer, type Server as HttpServer } from 'node:http';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/* ------------------------------------------------------------------ */
/* Capture WebSocketServer constructor options via hoisted mock.       */
/* vi.mock factory is hoisted BEFORE any imports, so we use vi.hoisted */
/* to define the mock class before the hoisted vi.mock references it. */
/* ------------------------------------------------------------------ */

const mockModule = vi.hoisted(() => {
  const captured: unknown[] = [];
  class MockWSS {
    constructor(...args: unknown[]) {
      captured.push(...args);
    }
    handleUpgrade(): void {}
    on(): void {}
    emit(): void {}
    close(cb?: () => void): void {
      cb?.();
    }
  }
  class MockWS {
    readyState = 1;
    bufferedAmount = 0;
    send(): void {}
    close(): void {}
    on(): void {}
  }
  return { captured, MockWSS, MockWS };
});

vi.mock('ws', () => ({
  WebSocketServer: mockModule.MockWSS,
  WebSocket: mockModule.MockWS,
}));

import { MatchmakingQueue } from '../matchmaking/queue.js';
import type { WsServerDeps } from './server.js';
/* Now we can safely import — the mock is in place */
import { WsServer } from './server.js';
import { SessionManager } from './sessions.js';

interface CapturedOptions {
  noServer?: boolean;
  maxPayload?: number;
  clientTracking?: boolean;
  perMessageDeflate?: boolean;
  maxBufferedChunks?: number;
  maxFragments?: number;
  maxPendingAutoPongs?: number;
}

/* ------------------------------------------------------------------ */

describe('WS server DoS defense options (WS.DF)', () => {
  let httpServer: HttpServer;

  beforeEach(() => {
    mockModule.captured.length = 0;
    httpServer = createServer();
  });

  afterEach(() => {
    httpServer.close();
  });

  it('DF.1 — WebSocketServer constructor receives maxBufferedChunks: 1024', () => {
    const deps: WsServerDeps = {
      config: {
        allowedOrigins: { isAllowedOrigin: () => true },
        trustProxy: true,
        trustedProxyCidrs: [] as readonly string[],
        maxConnectionsPerIp: 3,
      },
      nonceManager: {
        generate: vi.fn(() => 'test-nonce'),
        consume: vi.fn(),
      },
      sessions: new SessionManager(),
      matchmaking: new MatchmakingQueue(),
      siweVerifier: { verify: vi.fn() },
      duelCreator: {},
      duelState: {},
      publicClient: {},
    } as unknown as WsServerDeps;

    new WsServer(httpServer, deps);
    const opts = mockModule.captured[0] as CapturedOptions | undefined;
    expect(opts).toBeDefined();
    expect(opts?.maxBufferedChunks).toBe(1024);
  });

  it('DF.2 — WebSocketServer constructor receives maxFragments: 256', () => {
    const deps: WsServerDeps = {
      config: {
        allowedOrigins: { isAllowedOrigin: () => true },
        trustProxy: true,
        trustedProxyCidrs: [] as readonly string[],
        maxConnectionsPerIp: 3,
      },
      nonceManager: {
        generate: vi.fn(() => 'test-nonce'),
        consume: vi.fn(),
      },
      sessions: new SessionManager(),
      matchmaking: new MatchmakingQueue(),
      siweVerifier: { verify: vi.fn() },
      duelCreator: {},
      duelState: {},
      publicClient: {},
    } as unknown as WsServerDeps;

    new WsServer(httpServer, deps);
    const opts = mockModule.captured[0] as CapturedOptions | undefined;
    expect(opts).toBeDefined();
    expect(opts?.maxFragments).toBe(256);
  });

  it('DF.3 — Both options set together (not just one side)', () => {
    const deps: WsServerDeps = {
      config: {
        allowedOrigins: { isAllowedOrigin: () => true },
        trustProxy: true,
        trustedProxyCidrs: [] as readonly string[],
        maxConnectionsPerIp: 3,
      },
      nonceManager: {
        generate: vi.fn(() => 'test-nonce'),
        consume: vi.fn(),
      },
      sessions: new SessionManager(),
      matchmaking: new MatchmakingQueue(),
      siweVerifier: { verify: vi.fn() },
      duelCreator: {},
      duelState: {},
      publicClient: {},
    } as unknown as WsServerDeps;

    new WsServer(httpServer, deps);
    const opts = mockModule.captured[0] as CapturedOptions | undefined;
    expect(opts).toBeDefined();
    expect(opts?.maxBufferedChunks).toBe(1024);
    expect(opts?.maxFragments).toBe(256);
    // Verify other DoS-hardening options are also present
    expect(opts?.noServer).toBe(true);
    expect(opts?.maxPayload).toBe(4 * 1024);
    expect(opts?.perMessageDeflate).toBe(false);
  });

  it('DF.4 — WebSocketServer constructor receives maxPendingAutoPongs: 10 (ping-flood memory cap, ws >= 8.23.0)', () => {
    const deps: WsServerDeps = {
      config: {
        allowedOrigins: { isAllowedOrigin: () => true },
        trustProxy: true,
        trustedProxyCidrs: [] as readonly string[],
        maxConnectionsPerIp: 3,
      },
      nonceManager: {
        generate: vi.fn(() => 'test-nonce'),
        consume: vi.fn(),
      },
      sessions: new SessionManager(),
      matchmaking: new MatchmakingQueue(),
      siweVerifier: { verify: vi.fn() },
      duelCreator: {},
      duelState: {},
      publicClient: {},
    } as unknown as WsServerDeps;

    new WsServer(httpServer, deps);
    const opts = mockModule.captured[0] as CapturedOptions | undefined;
    expect(opts).toBeDefined();
    expect(opts?.maxPendingAutoPongs).toBe(10);
  });
});
