/**
 * Mutation coverage tests for EventListener — Round 2.
 *
 * Focused mutation kills for polling chunk arithmetic, reconnect paths,
 * stop() timer cleanup, WS unwatch on error, and regression #231.
 * Covers MK-L-12 through MK-L-19 and REGRESSION-#231.
 *
 * Round 1 (MK-L-1..11) lives in listener-mutation-coverage.test.ts.
 */

import type { PublicClient } from 'viem';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EventListener } from './listener.js';
import { makeConfig, makeHttpClient, makeLog } from './listener-mutation-coverage-test-helpers.js';

vi.mock('../logger.js', () => ({
  logger: {
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  },
}));

describe('EventListener mutation coverage', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  // ─── L114-117 + L145-168: polling → tryReconnectWs success path ──────

  describe('WS reconnection from polling fallback', () => {
    /**
     * MK-L-12 — covers L114 ConditionalExpression `if (this.wsClient)` and
     * the L145-168 tryReconnectWs success path (currently NoCoverage).
     *
     * Scenario: initial WS subscribe throws → polling starts. Next tick
     * sees progress → tryReconnectWs() retries → succeeds → polling stops.
     */
    it('polling progress with wsClient triggers reconnect; polling stops on success', async () => {
      let watchCalls = 0;
      const wsClient = {
        watchContractEvent: vi.fn().mockImplementation(() => {
          watchCalls++;
          // First call (initial start): throws to force polling fallback
          if (watchCalls === 1) throw new Error('initial WS unavailable');
          // Subsequent calls (reconnect): succeed
          return vi.fn(); // unsubscribe handle
        }),
      } as unknown as PublicClient;

      const httpClient = makeHttpClient({ blockNumber: 100n });
      const listener = new EventListener(httpClient, wsClient, makeConfig(), vi.fn());
      await listener.start(100n);
      // After start(): initial WS failed → polling started. watchCalls=1.
      expect(watchCalls).toBe(1);

      // Bump latestBlock so polling sees progress and triggers tryReconnectWs.
      vi.mocked(httpClient.getBlockNumber).mockResolvedValue(150n);
      vi.mocked(httpClient.getBlock).mockResolvedValue({ number: 150n } as never);

      await vi.advanceTimersByTimeAsync(1100);
      // Polling tick: queries 101..150, then if(this.wsClient) tryReconnectWs.
      // Mutation `if (false)` would skip → watchCalls stays at 1 (kills L114).
      expect(watchCalls).toBe(2);

      // After successful reconnect, polling should stop. Verify by advancing
      // more time and seeing no new getBlock calls.
      const callsBefore = vi.mocked(httpClient.getBlock).mock.calls.length;
      await vi.advanceTimersByTimeAsync(2000);
      const callsAfter = vi.mocked(httpClient.getBlock).mock.calls.length;
      expect(callsAfter).toBe(callsBefore);

      listener.stop();
    });
  });

  // ─── L96, L98, L99: polling chunk arithmetic ─────────────────────────

  describe('polling chunk boundary at RONIN_MAX_BLOCK_RANGE', () => {
    /**
     * MK-L-13 — covers L98 EqualityOperator (`< latestBlock` chunk cap),
     * L98 ArithmeticOperator (`- 1n` vs `+ 1n`), and L99 NoCoverage.
     *
     * Polling sees 250-block range → must split into 2 chunks (200 + 50).
     */
    it('polling tick chunks 250 blocks into 2 calls (200 + 50)', async () => {
      const httpClient = makeHttpClient({ blockNumber: 100n });
      const onLogs = vi.fn();
      const listener = new EventListener(httpClient, null, makeConfig(), onLogs);

      // Start exactly at 100n → replay early-exits at L189.
      await listener.start(100n);
      const baselineCalls = vi.mocked(httpClient.getContractEvents).mock.calls.length;
      expect(baselineCalls).toBe(0);

      // Bump latestBlock to 350n; polling tick will need to query 101..350.
      vi.mocked(httpClient.getBlock).mockResolvedValue({ number: 350n } as never);

      await vi.advanceTimersByTimeAsync(1100);

      // Mutation `+ 1n` instead of `- 1n` would shift toBlock to 302 instead of 300.
      // Mutation `<` → `>` would always pick latestBlock(348), one chunk only.
      const calls = vi.mocked(httpClient.getContractEvents).mock.calls;
      expect(calls.length).toBe(2);
      expect(calls[0][0].fromBlock).toBe(101n);
      expect(calls[0][0].toBlock).toBe(300n);
      expect(calls[1][0].fromBlock).toBe(301n);
      // latest(350) - 2 margin = 348
      expect(calls[1][0].toBlock).toBe(348n);

      listener.stop();
    });
  });

  // ─── L93: polling tick at equal blocks does NOT trigger reconnect ────

  describe('polling tick L93 boundary distinction', () => {
    /**
     * MK-L-14 — kills L93 EqualityOperator `>` → `>=` distinguishably.
     *
     * Existing MK-L-3 only verifies getContractEvents not called when
     * blocks are equal. But mutation `>=` lets us enter the if-block;
     * the inner while loop early-exits (from > latest) → still no
     * getContractEvents. Mutation survives.
     *
     * Distinguishable signal: with mutation `>=`, we enter the if-block
     * and reach `if (this.wsClient) tryReconnectWs()`. With wsClient set,
     * mutation triggers extra watchContractEvent calls. Original does NOT.
     */
    it('with wsClient + equal blocks: no extra watchContractEvent on tick', async () => {
      let watchCalls = 0;
      const wsClient = {
        watchContractEvent: vi.fn().mockImplementation(() => {
          watchCalls++;
          if (watchCalls === 1) throw new Error('initial WS unavailable');
          return vi.fn();
        }),
      } as unknown as PublicClient;

      const httpClient = makeHttpClient({ blockNumber: 100n });
      const listener = new EventListener(httpClient, wsClient, makeConfig(), vi.fn());
      await listener.start(100n);
      expect(watchCalls).toBe(1);

      // latestBlock stays at 100n — equal to lastProcessed.
      // Original: no enter, no reconnect attempt.
      // Mutation `>=`: enters, while skips, then tryReconnectWs → watchCalls=2.
      await vi.advanceTimersByTimeAsync(1100);
      expect(watchCalls).toBe(1);

      listener.stop();
    });
  });

  // ─── L231: max blockNumber preserved across non-monotonic logs ───────

  describe('processLogs maxBlock preservation across log order', () => {
    /**
     * MK-L-15 — kills L231 LogicalOperator `&&` → `||`.
     *
     * Original `if (log.blockNumber && log.blockNumber > maxBlock)` only
     * advances when strictly greater. Mutation `||` evaluates as truthy
     * for any non-zero blockNumber → assigns on every iteration → final
     * maxBlock equals the LAST log's blockNumber, not the maximum.
     *
     * Test: logs in non-monotonic order [60, 80, 75, 70].
     * Original → max = 80n. Mutation `||` → max = 70n (last).
     */
    it('preserves max blockNumber when logs arrive out of order', async () => {
      const events = [makeLog(60n), makeLog(80n), makeLog(75n), makeLog(70n)];
      const httpClient = makeHttpClient({ blockNumber: 100n, events });
      const onLogs = vi.fn().mockResolvedValue(undefined);
      const listener = new EventListener(
        httpClient,
        null,
        makeConfig({ vaultDeployBlock: 50 }),
        onLogs,
      );

      await listener.start();

      // 80n is the max across logs. Mutation `||` would yield 70n (last).
      expect(listener.checkpoint).toBe(80n);
    });
  });

  // ─── L189: replay caught-up emits no replay logs ─────────────────────

  describe('replay caught-up emits no replaying log', () => {
    /**
     * MK-L-16 — kills L189 EqualityOperator `<=` → `<` definitively.
     *
     * MK-L-5 only asserts no getContractEvents call. Mutation `<` lets
     * us enter the function body, but the while loop (from > latest)
     * skips chunk queries. Survives.
     *
     * Distinguishable signal: `events:replaying` and `events:replay_complete`
     * logs fire INSIDE the function body (after the early-exit). Asserting
     * they were NOT emitted kills the mutation.
     */
    it('does not log events:replaying or events:replay_complete when caught up', async () => {
      const httpClient = makeHttpClient({ blockNumber: 100n });
      const listener = new EventListener(httpClient, null, makeConfig(), vi.fn());

      const { logger } = await import('../logger.js');
      const infoSpy = vi.mocked(logger.info);
      infoSpy.mockClear();

      await listener.start(100n);

      const replayingCalls = infoSpy.mock.calls.filter(
        (c) => c[0] === 'events:replaying' || c[0] === 'events:replay_complete',
      );
      expect(replayingCalls).toHaveLength(0);
    });
  });

  // ─── L118: polling tick error catch path ─────────────────────────────

  describe('polling tick error handling', () => {
    /**
     * MK-L-17 — covers L118 BlockStatement (catch body of polling tick).
     *
     * Mutation `{}` (empty catch) would skip the error log. Asserting
     * the log was emitted ensures the catch body executed.
     *
     * Also kills L126 ConditionalExpression — mutation `if (false)` would
     * skip rescheduling, breaking the second tick.
     */
    it('logs polling_error when getBlock rejects, then continues to next tick', async () => {
      const httpClient = makeHttpClient({ blockNumber: 100n });
      // getBlockNumberSafe calls getBlock sequentially: latest first, safe second.
      // Mock sequence: (1,2) start replay ok, (3) first poll latest rejects,
      // (4+) recovery: latest+safe resolve.
      vi.mocked(httpClient.getBlock)
        // 1st+2nd calls: replay during start() — succeeds (equal block, early-exits).
        .mockResolvedValueOnce({ number: 100n } as never)
        .mockResolvedValueOnce({ number: 100n } as never)
        // 3rd call: first polling tick — latest rejects to exercise catch body.
        .mockRejectedValueOnce(new Error('RPC down'))
        // 4th+ calls: recover (latest + safe per tick).
        .mockResolvedValue({ number: 150n } as never);

      const { logger } = await import('../logger.js');
      const errorSpy = vi.mocked(logger.error);
      errorSpy.mockClear();

      const listener = new EventListener(httpClient, null, makeConfig(), vi.fn());
      await listener.start(100n);

      // First tick: rejects → catch body logs and reschedules.
      await vi.advanceTimersByTimeAsync(1100);
      expect(errorSpy).toHaveBeenCalledWith('events:polling_error', expect.any(Object));

      // Second tick: succeeds → must reach getContractEvents.
      const callsBefore = vi.mocked(httpClient.getContractEvents).mock.calls.length;
      await vi.advanceTimersByTimeAsync(1100);
      const callsAfter = vi.mocked(httpClient.getContractEvents).mock.calls.length;
      expect(callsAfter).toBeGreaterThan(callsBefore);

      listener.stop();
    });
  });

  // ─── L137: switchToPolling unwatches WS before falling back ──────────

  describe('switchToPolling explicit unwatch', () => {
    /**
     * MK-L-18 — kills L137 ConditionalExpression `if (this.unwatch)` mutation `false`.
     *
     * MK-L-10 verifies polling starts after WS error. But mutation `if (false)`
     * skips the unwatch() call — leaks the WS subscription. Polling still starts,
     * so MK-L-10 passes. Asserting unwatch() was called explicitly kills it.
     */
    it('on WS error, unwatch is called before polling starts', async () => {
      const unwatchFn = vi.fn();
      let onErrorCb: ((err: Error) => void) | undefined;
      const wsClient = {
        watchContractEvent: vi
          .fn()
          .mockImplementation((opts: { onError: (err: Error) => void }) => {
            onErrorCb = opts.onError;
            return unwatchFn;
          }),
      } as unknown as PublicClient;

      const httpClient = makeHttpClient({ blockNumber: 100n });
      const listener = new EventListener(httpClient, wsClient, makeConfig(), vi.fn());
      await listener.start(100n);
      expect(unwatchFn).not.toHaveBeenCalled();

      // Trigger WS error → switchToPolling → if(this.unwatch) → unwatch()
      onErrorCb?.(new Error('WS dropped'));

      // Mutation `if (false)` would skip the call → fails here.
      expect(unwatchFn).toHaveBeenCalledTimes(1);

      listener.stop();
    });
  });

  // ─── L273: stop() clears pollingTimer ────────────────────────────────

  describe('stop() clears polling timer', () => {
    /**
     * MK-L-19 — kills L273 ConditionalExpression `false` and BlockStatement `{}`.
     *
     * MK-L-11 verifies WS unsubscribe but NOT timer cleanup. Mutations that skip
     * clearTimeout would leak the timer; the next scheduled tick would fire even
     * after stop(). Asserting NO new getBlockNumber after stop() catches both.
     */
    it('after stop() during polling, no further ticks fire', async () => {
      const httpClient = makeHttpClient({ blockNumber: 100n });
      const listener = new EventListener(httpClient, null, makeConfig(), vi.fn());
      await listener.start(100n);
      const callsAtStop = vi.mocked(httpClient.getBlock).mock.calls.length;

      listener.stop();

      // Advance past the scheduled tick (1000ms interval). With L273 mutated to
      // `if (false)` or `{}`, clearTimeout is skipped → tick still fires once
      // → +1 getBlock call. Original: zero new calls.
      await vi.advanceTimersByTimeAsync(5000);

      expect(vi.mocked(httpClient.getBlock).mock.calls.length).toBe(callsAtStop);
    });
  });

  // ─── REGRESSION — #231: tryReconnectWs failure preserves polling ─────

  describe('tryReconnectWs failure preserves polling state', () => {
    /**
     * REGRESSION-#231 — exposes (and locks the fix for) the latent bug
     * where startWsSubscription's internal try/catch swallows errors from
     * a retry attempt, letting tryReconnectWs proceed as if the reconnect
     * had succeeded. End state: isPolling=false, pollingTimer=null,
     * unwatch=null → listener processes nothing.
     *
     * With the fix, when WS retry fails, polling MUST continue.
     */
    it('when WS retry fails, polling continues (listener not stuck)', async () => {
      let watchCalls = 0;
      const wsClient = {
        watchContractEvent: vi.fn().mockImplementation(() => {
          watchCalls++;
          // Both attempts throw — simulates persistent WS failure.
          throw new Error('WS unavailable');
        }),
      } as unknown as PublicClient;

      const httpClient = makeHttpClient({ blockNumber: 100n });
      const listener = new EventListener(httpClient, wsClient, makeConfig(), vi.fn());
      await listener.start(100n);
      expect(watchCalls).toBe(1); // initial WS attempt failed → polling started

      // First polling tick with progress → triggers tryReconnectWs.
      vi.mocked(httpClient.getBlockNumber).mockResolvedValue(150n);
      vi.mocked(httpClient.getBlock).mockResolvedValue({ number: 150n } as never);
      await vi.advanceTimersByTimeAsync(1100);
      expect(watchCalls).toBe(2); // retry attempted (and threw again)

      // After failed retry, polling MUST keep running. With the bug, the
      // listener tears down its own timer and falsely logs ws_reconnected.
      vi.mocked(httpClient.getBlockNumber).mockResolvedValue(200n);
      vi.mocked(httpClient.getBlock).mockResolvedValue({ number: 200n } as never);
      const callsBefore = vi.mocked(httpClient.getBlock).mock.calls.length;
      await vi.advanceTimersByTimeAsync(1100);
      const callsAfter = vi.mocked(httpClient.getBlock).mock.calls.length;

      expect(callsAfter).toBeGreaterThan(callsBefore);

      listener.stop();
    });
  });
});
