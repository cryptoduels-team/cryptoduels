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

import WebSocketClient from 'ws';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { logger } from '../logger.js';
import { cancelBotMatch } from '../matchmaking/bot.js';
import {
  bootWsHarness,
  captureUpgradeOutcome,
  closeAndAwaitServerSide,
  closeClient,
  connectAndAuth,
  openClient,
  openClientWithServerSide,
  type WsHarness,
} from '../__tests__/factories/ws-test-harness.js';

vi.mock('../logger.js', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

vi.mock('../matchmaking/bot.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../matchmaking/bot.js')>();
  return { ...actual, cancelBotMatch: vi.fn() };
});

const ADDR = '0x1234567890123456789012345678901234567890' as `0x${string}`;
const ADDR2 = '0xabababababababababababababababababababab' as `0x${string}`;

/** Log spy helper for the mocked logger. */
function logCalls(event: string, level: 'info' | 'warn' | 'error' = 'info') {
  const spy = level === 'info' ? logger.info : level === 'warn' ? logger.warn : logger.error;
  return vi.mocked(spy).mock.calls.filter((c: unknown[]) => c[0] === event);
}

describe('WsServer mutation coverage', () => {
  let harness: WsHarness;

  beforeEach(async () => {
    harness = await bootWsHarness();
    vi.mocked(logger.info).mockClear();
    vi.mocked(logger.warn).mockClear();
    vi.mocked(logger.error).mockClear();
    vi.mocked(cancelBotMatch).mockClear();
  });

  afterEach(async () => {
    await harness.close();
    vi.useRealTimers();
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

  // ─── Stryker campaign round: server.ts survivors (59.86% baseline) ────

  describe('connection lifecycle: pong, auth timeout, message routing', () => {
    /**
     * MK-W-6 — L172 BlockStatement / L173 BooleanLiteral on the pong handler:
     * a pong frame must revive isAlive.
     */
    it('pong event marks the socket alive again', async () => {
      const { client, serverSide } = await openClientWithServerSide(harness);
      serverSide.isAlive = false;
      serverSide.emit('pong');
      expect(serverSide.isAlive).toBe(true);
      await closeAndAwaitServerSide(client, serverSide);
    });

    /**
     * MK-W-22 — L173/L175: the connection error listener must log the socket
     * error with the authenticated address (never crash the server).
     */
    it('socket error events are logged with the bound address, not thrown', async () => {
      const { client, serverSide } = await connectAndAuth(harness, ADDR);
      expect(() => serverSide.emit('error', new Error('socket x'))).not.toThrow();
      const errs = logCalls('ws:socket_error', 'error');
      expect(errs).toHaveLength(1);
      expect(errs[0][1]).toEqual(
        expect.objectContaining({ address: ADDR, error: 'socket x' }),
      );
      await closeAndAwaitServerSide(client, serverSide);
    });

    /**
     * MK-W-7 — L177-L180: the 10s auth timeout must close an unauthenticated
     * socket with AUTH_FAILED and log the kick. (Kills the callback block,
     * the !authenticated guard shapes, the warn and the close call.)
     */
    it('unauthenticated socket is closed by the auth timeout', async () => {
      vi.useFakeTimers({ toFake: ['setTimeout'] });
      const { client, serverSide } = await openClientWithServerSide(harness);
      const closeSpy = vi.spyOn(serverSide, 'close');

      await vi.advanceTimersByTimeAsync(10_001);

      expect(closeSpy).toHaveBeenCalledWith(4001, 'Auth timeout');
      expect(logCalls('ws:auth_timeout', 'warn')).toHaveLength(1);
      closeSpy.mockRestore();
      serverSide.terminate();
      await closeClient(client);
    });

    /**
     * MK-W-8 — L178 guard flipped shapes: an authenticated socket must
     * survive the timeout firing (timer still armed, flag stamped).
     */
    it('authenticated socket survives the auth timeout firing', async () => {
      vi.useFakeTimers({ toFake: ['setTimeout'] });
      const { client, serverSide } = await openClientWithServerSide(harness);
      serverSide.authenticated = true;
      const closeSpy = vi.spyOn(serverSide, 'close');

      await vi.advanceTimersByTimeAsync(10_001);

      expect(closeSpy).not.toHaveBeenCalled();
      expect(logCalls('ws:auth_timeout', 'warn')).toHaveLength(0);
      closeSpy.mockRestore();
      serverSide.terminate();
      await closeClient(client);
    });

    /**
     * MK-W-9 — L189 registration + L190 guard: unauthenticated garbage on
     * the wire must run handleAuthMessage, which closes with AUTH_FAILED.
     * (Kills: listener not registered, guard →true/→false/no-!, handler
     * block removed — all end up "no 4001 close".)
     */
    it('unauthenticated garbage message closes the socket via handleAuthMessage', async () => {
      const { client, serverSide } = await openClientWithServerSide(harness);
      const closeSpy = vi.spyOn(serverSide, 'close');
      client.send('not-json-at-all');
      await vi.waitFor(() => expect(closeSpy).toHaveBeenCalledWith(4001, 'Authentication failed'));
      await closeAndAwaitServerSide(client, serverSide);
    });

    /**
     * MK-W-10 — L190 → "true": an authenticated client's valid ping must NOT
     * be routed into the auth handler (which would close it).
     */
    it('authenticated ping is routed to handleMessage, not the auth path', async () => {
      const { client, serverSide } = await connectAndAuth(harness, ADDR);
      const closeSpy = vi.spyOn(serverSide, 'close');
      const received: string[] = [];
      client.on('message', (data: Buffer) => received.push(data.toString()));
      client.send(JSON.stringify({ type: 'ping' }));
      // Wire contract: handleMessage routes ping → pong (removing the
      // handleMessage call or its .catch chain yields no pong / a closed sock).
      await vi.waitFor(() =>
        expect(received.some((m) => m.includes('"pong"'))).toBe(true),
      );
      expect(closeSpy).not.toHaveBeenCalled();
      await closeAndAwaitServerSide(client, serverSide);
    });
  });

  describe('close-handler cleanup chain', () => {
    /**
     * MK-W-11 — L210-L215: close must cancel an armed reauth interval and a
     * still-pending auth timeout, clearing both fields (kills →false/Block/
     * call-removal shapes; the unset-timer enter variants are documented
     * equivalents).
     */
    it('close cancels armed reauth and auth timers', async () => {
      const { client, serverSide } = await connectAndAuth(harness, ADDR);
      // Re-arm the auth timeout (connectAndAuth cleared it) and set a reauth tick.
      serverSide.authTimeout = setTimeout(() => undefined, 10_000);
      const authTimer = serverSide.authTimeout;
      serverSide.reauthTimer = setInterval(() => undefined, 60_000);
      const reauthTimer = serverSide.reauthTimer;
      const clearT = vi.spyOn(globalThis, 'clearTimeout');
      const clearI = vi.spyOn(globalThis, 'clearInterval');

      await closeAndAwaitServerSide(client, serverSide);

      expect(clearT).toHaveBeenCalledWith(authTimer);
      expect(clearI).toHaveBeenCalledWith(reauthTimer);
      expect(serverSide.authTimeout).toBeUndefined();
      expect(serverSide.reauthTimer).toBeUndefined();
      clearT.mockRestore();
      clearI.mockRestore();
    });

    /**
     * MK-W-12 — L248/L251/L252: a disconnect while queued must cancel the
     * pending bot match for that exact tier+game (kills the if-block and the
     * removed||queueInfo shapes that skip the call).
     */
    it('disconnect while queued cancels the bot match for the queue tier+game', async () => {
      const { client, serverSide } = await connectAndAuth(harness, ADDR);
      await harness.deps.matchmaking.addPlayer(ADDR, 1, 0);

      await closeAndAwaitServerSide(client, serverSide);

      expect(cancelBotMatch).toHaveBeenCalledWith(1, 0);
      expect(logCalls('ws:close_cancel_bot_error', 'error')).toHaveLength(0);
    });

    /**
     * MK-W-13 — L248 → "true": disconnect while NOT queued must not touch the
     * bot matcher nor fabricate an error log from a null queueInfo.
     */
    it('disconnect without a queue entry never calls the bot matcher', async () => {
      const { client, serverSide } = await connectAndAuth(harness, ADDR2);
      await closeAndAwaitServerSide(client, serverSide);
      expect(cancelBotMatch).not.toHaveBeenCalled();
      expect(logCalls('ws:close_cancel_bot_error', 'error')).toHaveLength(0);
    });

    /**
     * MK-W-14 — L248 LogicalOperator → "||": with removePlayer true but a
     * null queueInfo the real && guard skips cancelBotMatch; the mutant
     * enters and crashes into the error log.
     */
    it('queued-true with null queue info still skips the bot cancel', async () => {
      Object.assign(harness.deps, {
        matchmaking: {
          getPlayerQueueInfo: async () => null,
          removePlayer: async () => true,
          addPlayer: async () => ({ success: true, position: 1 }),
        },
      });
      const { client, serverSide } = await connectAndAuth(harness, ADDR);
      await closeAndAwaitServerSide(client, serverSide);
      expect(cancelBotMatch).not.toHaveBeenCalled();
      expect(logCalls('ws:close_cancel_bot_error', 'error')).toHaveLength(0);
    });

    /**
     * MK-W-15 — L252: a throwing cancelBotMatch must be caught and logged,
     * never crash the close chain.
     */
    it('a throwing bot cancel is caught and logged', async () => {
      vi.mocked(cancelBotMatch).mockImplementationOnce(() => {
        throw new Error('bot boom');
      });
      const { client, serverSide } = await connectAndAuth(harness, ADDR);
      await harness.deps.matchmaking.addPlayer(ADDR, 1, 0);
      await closeAndAwaitServerSide(client, serverSide);
      expect(logCalls('ws:close_cancel_bot_error', 'error')).toHaveLength(1);
    });

    /**
     * MK-W-16 — L259-L267: rejection of removePlayer and of
     * getPlayerQueueInfo must each land in their own error log.
     */
    it('queue cleanup rejections are individually logged', async () => {
      Object.assign(harness.deps, {
        matchmaking: {
          getPlayerQueueInfo: async () => {
            throw new Error('info boom');
          },
          removePlayer: async () => {
            throw new Error('remove boom');
          },
        },
      });
      const { client, serverSide } = await connectAndAuth(harness, ADDR);
      await closeAndAwaitServerSide(client, serverSide);
      expect(logCalls('ws:close_queue_info_error', 'error')).toHaveLength(1);
    });

    it('removePlayer rejection logs the remove error', async () => {
      Object.assign(harness.deps, {
        matchmaking: {
          getPlayerQueueInfo: async () => ({ tierId: 1, gameType: 0 }),
          removePlayer: async () => {
            throw new Error('remove boom');
          },
        },
      });
      const { client, serverSide } = await connectAndAuth(harness, ADDR);
      await closeAndAwaitServerSide(client, serverSide);
      expect(logCalls('ws:close_remove_player_error', 'error')).toHaveLength(1);
    });

    /**
     * MK-W-17 — L270 optional chain + L274 serializer: with no playerMutex
     * the close chain must proceed to the serializer disconnect; with one,
     * cleanup runs; a rejecting cleanup is caught + logged without eating
     * the serializer cleanup.
     */
    it('mutex is optional and never blocks serializer cleanup', async () => {
      const disconnectSpy = vi.fn();
      Object.assign(harness.deps, { messageSerializer: { disconnect: disconnectSpy } });
      const a = await connectAndAuth(harness, ADDR);
      await closeAndAwaitServerSide(a.client, a.serverSide);
      expect(disconnectSpy).toHaveBeenCalledWith(ADDR);

      // No mutex AND no serializer: every optional chain must skip silently
      // (kills the messageSerializer?.disconnect chain-removal crash shapes).
      const bare = await bootWsHarness();
      try {
        const b = await connectAndAuth(bare, ADDR);
        await expect(closeAndAwaitServerSide(b.client, b.serverSide)).resolves.not.toThrow();
      } finally {
        await bare.close();
      }

      const cleanupSpy = vi.fn(); // returns undefined: the ?. before .catch must tolerate it
      const h2 = await bootWsHarness();
      try {
        const mutexSerializer = vi.fn();
        Object.assign(h2.deps, {
          playerMutex: { cleanup: cleanupSpy },
          messageSerializer: { disconnect: mutexSerializer },
        });
        const b = await connectAndAuth(h2, ADDR);
        await closeAndAwaitServerSide(b.client, b.serverSide);
        expect(cleanupSpy).toHaveBeenCalled();
        // A crash between cleanup and serializer dispatch (removing the ?.
        // before .catch on a non-Promise cleanup) would skip serializer cleanup.
        expect(mutexSerializer).toHaveBeenCalled();
      } finally {
        await h2.close();
      }

      const h3 = await bootWsHarness();
      try {
        const serializer = vi.fn();
        Object.assign(h3.deps, {
          playerMutex: {
            cleanup: async () => {
              throw new Error('mutex boom');
            },
          },
          messageSerializer: { disconnect: serializer },
        });
        const c = await connectAndAuth(h3, ADDR);
        await closeAndAwaitServerSide(c.client, c.serverSide);
        expect(logCalls('ws:close_mutex_cleanup_error', 'error')).toHaveLength(1);
        expect(serializer).toHaveBeenCalled();
      } finally {
        await h3.close();
      }
    });
  });

  describe('ip-cap slot release/idempotency guards', () => {
    /**
     * MK-W-20 — L131 releaseIpCapSlot guard → "false": release must be
     * one-shot — a second call must NOT decrement again (the counter would
     * silently under-serve the shared-IP budget).
     */
    it('releaseIpCapSlot is idempotent (second call does not decrement)', async () => {
      const { client: c1, serverSide } = await openClientWithServerSide(harness); // count 1
      const c2 = await openClient(harness.port); // 2
      const c3 = await openClient(harness.port); // 3

      // Call through a SAVED reference: the one-shot guard lives INSIDE the
      // closure, so a property re-read would bypass it trivially.
      const release = serverSide.releaseIpCapSlot;
      if (!release) throw new Error('release slot closure missing');
      release(); // 3 → 2
      release(); // guarded no-op (mutant →false: 2 → 1)
      await new Promise((r) => setImmediate(r));

      const c4 = await openClient(harness.port); // real: 2 → 3 (mutant: 1 → 2)
      const prospect = new WebSocketClient(`ws://127.0.0.1:${harness.port}`, {
        origin: 'http://allowed.test',
      });
      const outcome = await captureUpgradeOutcome(prospect);
      expect(outcome.statusCode).toBe(429); // mutant frees a phantom slot → no 429
      await closeClient(c1);
      await closeClient(c2);
      await closeClient(c3);
      await closeClient(c4);
      serverSide.terminate();
    });

    /**
     * MK-W-21 — L145 close guard → "false": after auth success already
     * released the slot, close must not decrement a second time. Also pins
     * the close-release log payload counter (a ?? reader, never undefined).
     */
    it('close after a manual release does not double-decrement', async () => {
      const c1 = await connectAndAuth(harness, ADDR);
      const c2 = await openClient(harness.port);
      const c3 = await openClient(harness.port);
      c1.serverSide.releaseIpCapSlot?.(); // count 3 → 2
      await closeAndAwaitServerSide(c1.client, c1.serverSide); // guard: no 2nd decrement

      const d1 = await openClient(harness.port); // 3
      const prospect = new WebSocketClient(`ws://127.0.0.1:${harness.port}`, {
        origin: 'http://allowed.test',
      });
      const outcome = await captureUpgradeOutcome(prospect);
      expect(outcome.statusCode).toBe(429); // mutant: count 1 → d2 accepted → no 429 here
      await closeClient(c2);
      await closeClient(c3);
      await closeClient(d1);
      // The last of the three closes deletes the counter, so a released log
      // is guaranteed whose payload reads `get(ip) ?? 0` after deletion:
      // real emits 0 (number), the `&& 0` payload mutant emits undefined.
      await vi.waitFor(() => {
        const logs = logCalls('ws:ip_slot_released_close');
        expect(logs.length).toBeGreaterThanOrEqual(3);
        for (const entry of logs) {
          expect((entry[1] as { count?: number }).count).toBeTypeOf('number');
        }
      });
    });
  });

  describe('upgrade guard behavior', () => {
    /**
     * MK-W-18 — disallowed origin must receive an explicit HTTP 403 response
     * (kills L95 socket.write removal: a bare destroy yields no status).
     */
    it('disallowed origin gets a 403 status on the upgrade', async () => {
      const client = new WebSocketClient(`ws://127.0.0.1:${harness.port}`, {
        origin: 'http://evil.test',
      });
      const outcome = await captureUpgradeOutcome(client);
      expect(outcome.statusCode).toBe(403);
    });

    /**
     * MK-W-19 — L118 decrementSlot → "true": with three live same-IP
     * connections, one close must decrement 3→2 (keeping the bucket), not
     * delete it — the fourth slot is still consumed and the fifth rejected.
     */
    it('close with multiple same-IP connections keeps the remaining count', async () => {
      const c1 = await openClient(harness.port);
      const c2 = await openClient(harness.port);
      const c3 = await openClient(harness.port);
      await closeClient(c1);
      await new Promise((r) => setImmediate(r));

      const c4 = await openClient(harness.port); // allowed: count 2 → 3
      const prospect = new WebSocketClient(`ws://127.0.0.1:${harness.port}`, {
        origin: 'http://allowed.test',
      });
      const outcome = await captureUpgradeOutcome(prospect);
      expect(outcome.statusCode).toBe(429); // count 3 — mutant deletes the key and lets it pass
      await closeClient(c2);
      await closeClient(c3);
      await closeClient(c4);
    });
  });
});
