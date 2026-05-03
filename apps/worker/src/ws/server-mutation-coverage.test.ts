/**
 * Mutation coverage tests for WsServer config + lifecycle.
 *
 * Targets Stryker survivors at WebSocketServer config (maxPayload,
 * clientTracking, perMessageDeflate) and the close() lifecycle.
 *
 * NOTE: setupUpgradeHandler and setupConnectionHandler involve real HTTP
 * upgrade events that require integration tests with a real http.Server.
 * Those paths are covered by server-session.test.ts and server-disconnect.test.ts
 * via the 25 existing tests. This file targets the mutations those tests
 * leave alive (mostly config + close).
 */

import { createServer, type Server } from 'node:http';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WsServer, type WsServerDeps } from './server.js';

vi.mock('../logger.js', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

function makeMinimalDeps(): WsServerDeps {
  return {
    sessions: {} as never,
    matchmaking: {} as never,
    duelCreator: {} as never,
    siweVerifier: {} as never,
    duelState: {} as never,
    config: {
      allowedOrigins: { isAllowedOrigin: vi.fn().mockReturnValue(true) },
    } as never,
    publicClient: {} as never,
    nonceManager: {
      generate: vi.fn().mockReturnValue('test-nonce'),
    } as never,
  } as WsServerDeps;
}

describe('WsServer mutation coverage', () => {
  let httpServer: Server;
  let deps: WsServerDeps;

  beforeEach(() => {
    httpServer = createServer();
    deps = makeMinimalDeps();
  });

  afterEach(() => {
    httpServer.close();
  });

  describe('WebSocketServer config (kills L37, L38, L39)', () => {
    /**
     * MK-W-1 — kill L37 ArithmeticOperator on `4 * 1024` maxPayload.
     * Mutation `/` would yield maxPayload = 4/1024 ≈ 0.004 (effectively 0).
     */
    it('maxPayload set to 4096 (4 KB)', () => {
      const ws = new WsServer(httpServer, deps);
      // Internal options (not officially typed but structurally accessible)
      const opts = (ws.wss as unknown as { options: { maxPayload?: number } }).options;
      expect(opts.maxPayload).toBe(4 * 1024);
      expect(opts.maxPayload).toBeGreaterThan(0);
      ws.close();
    });

    /**
     * MK-W-2 — kill L38 BooleanLiteral on clientTracking: false.
     * We manage sessions ourselves; mutation true would let ws library
     * accumulate clients in wss.clients (memory leak in long-running server).
     */
    it('clientTracking is false (we manage sessions ourselves)', () => {
      const ws = new WsServer(httpServer, deps);
      const opts = (ws.wss as unknown as { options: { clientTracking?: boolean } }).options;
      expect(opts.clientTracking).toBe(false);
      ws.close();
    });

    /**
     * MK-W-3 — kill L39 BooleanLiteral on perMessageDeflate: false.
     * Security: CRIME compression attack prevention. Mutation true
     * would expose to compression-based side channel attacks.
     */
    it('perMessageDeflate is false (CRIME attack prevention)', () => {
      const ws = new WsServer(httpServer, deps);
      const opts = (ws.wss as unknown as { options: { perMessageDeflate?: boolean | object } }).options;
      expect(opts.perMessageDeflate).toBe(false);
      ws.close();
    });
  });

  describe('close() lifecycle (kills L195)', () => {
    /**
     * MK-W-4 — kill L195 BlockStatement on `this.wss.close()`.
     * Mutation `{}` would skip the close, leaving the underlying
     * server socket open (resource leak).
     */
    it('close() invokes wss.close()', () => {
      const ws = new WsServer(httpServer, deps);
      const closeSpy = vi.spyOn(ws.wss, 'close');
      ws.close();
      expect(closeSpy).toHaveBeenCalledTimes(1);
    });

    /**
     * MK-W-5 — close() is safe to call when no connections established.
     */
    it('close() is safe before any connection', () => {
      const ws = new WsServer(httpServer, deps);
      expect(() => ws.close()).not.toThrow();
    });
  });
});
