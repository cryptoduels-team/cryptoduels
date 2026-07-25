/**
 * Mutation coverage tests for WsServer config + lifecycle.
 *
 * Targets Stryker survivors at WebSocketServer config (maxPayload,
 * clientTracking, perMessageDeflate) and the close() lifecycle.
 *
 * Uses the canonical ws-test-harness (bootWsHarness) instead of manual
 * http.createServer() — see vitest-worker-testing SKILL.md §4.
 *
 * NOTE: setupUpgradeHandler and setupConnectionHandler involve real HTTP
 * upgrade events that require integration tests with a real http.Server.
 * Those paths are covered by server-session.test.ts and server-disconnect.test.ts
 * via the 25 existing tests. This file targets the mutations those tests
 * leave alive (mostly config + close).
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { bootWsHarness, type WsHarness } from '../__tests__/factories/ws-test-harness.js';

vi.mock('../logger.js', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

describe('WsServer mutation coverage', () => {
  let harness: WsHarness;

  beforeEach(async () => {
    harness = await bootWsHarness();
  });

  afterEach(async () => {
    await harness.close();
  });

  describe('WebSocketServer config (kills L37, L38, L39)', () => {
    /**
     * MK-W-1 — kill L37 ArithmeticOperator on `4 * 1024` maxPayload.
     * Mutation `/` would yield maxPayload = 4/1024 ≈ 0.004 (effectively 0).
     */
    it('maxPayload set to 4096 (4 KB)', () => {
      const opts = (harness.wsServer.wss as unknown as { options: { maxPayload?: number } })
        .options;
      expect(opts.maxPayload).toBe(4 * 1024);
      expect(opts.maxPayload).toBeGreaterThan(0);
    });

    /**
     * MK-W-2 — kill L38 BooleanLiteral on clientTracking: false.
     * We manage sessions ourselves; mutation true would let ws library
     * accumulate clients in wss.clients (memory leak in long-running server).
     */
    it('clientTracking is false (we manage sessions ourselves)', () => {
      const opts = (harness.wsServer.wss as unknown as { options: { clientTracking?: boolean } })
        .options;
      expect(opts.clientTracking).toBe(false);
    });

    /**
     * MK-W-3 — kill L39 BooleanLiteral on perMessageDeflate: false.
     * Security: CRIME compression attack prevention. Mutation true
     * would expose to compression-based side channel attacks.
     */
    it('perMessageDeflate is false (CRIME attack prevention)', () => {
      const opts = (
        harness.wsServer.wss as unknown as { options: { perMessageDeflate?: boolean | object } }
      ).options;
      expect(opts.perMessageDeflate).toBe(false);
    });
  });

  describe('close() lifecycle (kills L195)', () => {
    /**
     * MK-W-4 — kill L195 BlockStatement on `this.wss.close()`.
     * Mutation `{}` would skip the close, leaving the underlying
     * server socket open (resource leak).
     */
    it('close() invokes wss.close()', async () => {
      const closeSpy = vi.spyOn(harness.wsServer.wss, 'close');
      await harness.close();
      expect(closeSpy).toHaveBeenCalledTimes(1);
    });

    /**
     * MK-W-5 — close() is safe to call when no connections established.
     */
    it('close() is safe before any connection', async () => {
      await expect(harness.close()).resolves.not.toThrow();
    });
  });
});
