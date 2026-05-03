/**
 * Mutation coverage tests for EventListener.
 *
 * Targets Stryker survivors at boundary blocks, replay paths, polling
 * timer logic, fallback paths, processLogs checkpoint advance.
 */

import type { Log, PublicClient } from 'viem';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Config } from '../config.js';
import { InMemoryCheckpointStore } from '../infra/interfaces.js';
import { EventListener } from './listener.js';

vi.mock('../logger.js', () => ({
  logger: {
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  },
}));

const VAULT = '0x3333333333333333333333333333333333333333' as `0x${string}`;

function makeConfig(overrides?: Partial<Config>): Config {
  return {
    vaultAddress: VAULT,
    vaultDeployBlock: 50,
    eventsPollIntervalMs: 1000,
    ...overrides,
  } as Config;
}

function makeLog(blockNumber: bigint): Log {
  return {
    address: VAULT,
    blockHash: '0x0000000000000000000000000000000000000000000000000000000000000001',
    blockNumber,
    data: '0x',
    logIndex: 0,
    topics: ['0x01' as `0x${string}`] as [`0x${string}`],
    transactionHash: '0xaa' as `0x${string}`,
    transactionIndex: 0,
    removed: false,
  } as Log;
}

function makeHttpClient(opts: { blockNumber?: bigint; events?: Log[] | Log[][] }) {
  let callIdx = 0;
  const events = opts.events ?? [];
  return {
    getBlockNumber: vi.fn().mockResolvedValue(opts.blockNumber ?? 100n),
    getContractEvents: vi.fn().mockImplementation(() => {
      // If events is array of arrays, return per-call. Else return same array.
      if (Array.isArray(events) && Array.isArray(events[0])) {
        const arr = (events as Log[][])[callIdx++] ?? [];
        return Promise.resolve(arr);
      }
      return Promise.resolve(events);
    }),
  } as unknown as PublicClient;
}

describe('EventListener mutation coverage', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  // ─── L41: checkpoint loaded from store boundary ──────────────────────

  describe('checkpoint store load boundary (saved > 0n)', () => {
    /**
     * MK-L-1 — kill L41 EqualityOperator (`saved > 0n`).
     * Mutation `>= 0n` would treat saved=0 as "loaded" (use 0 as start).
     * Test: store returns 0n → listener should NOT use it (treat as no checkpoint).
     */
    it('checkpoint store returns 0n → listener proceeds with default (no load)', async () => {
      const store = new InMemoryCheckpointStore();
      // store.lastProcessedBlock starts at 0n by default
      const httpClient = makeHttpClient({ blockNumber: 100n });
      const onLogs = vi.fn();
      const listener = new EventListener(
        httpClient,
        null,
        makeConfig({ vaultDeployBlock: 50 }),
        onLogs,
        store,
      );

      await listener.start();
      // Since saved=0n, listener falls back to deployBlock=50 path
      const calls = vi.mocked(httpClient.getContractEvents).mock.calls;
      expect(calls[0]?.[0].fromBlock).toBe(51n); // deployBlock + 1
    });

    /**
     * MK-L-2 — checkpoint store returns positive number → use it.
     */
    it('checkpoint store returns >0 → listener uses it as start', async () => {
      const store = new InMemoryCheckpointStore();
      await store.setLastProcessedBlock(70n);

      const httpClient = makeHttpClient({ blockNumber: 100n });
      const onLogs = vi.fn();
      const listener = new EventListener(httpClient, null, makeConfig(), onLogs, store);

      await listener.start();
      const calls = vi.mocked(httpClient.getContractEvents).mock.calls;
      expect(calls[0]?.[0].fromBlock).toBe(71n); // saved + 1
    });
  });

  // ─── L93: latestBlock > lastProcessedBlock boundary ─────────────────

  describe('polling tick when latestBlock equals lastProcessedBlock', () => {
    /**
     * MK-L-3 — kill L93 EqualityOperator: `latestBlock > lastProcessedBlock`.
     * Mutation `>=` would query empty range. Test: same block → no query.
     */
    it('latestBlock equals checkpoint → no getContractEvents call', async () => {
      const httpClient = makeHttpClient({ blockNumber: 100n });
      const onLogs = vi.fn();
      const listener = new EventListener(httpClient, null, makeConfig(), onLogs);
      await listener.start(100n); // start exactly at 100n

      // Initial replay: latestBlock == lastProcessedBlock → no query
      const initialCalls = vi.mocked(httpClient.getContractEvents).mock.calls.length;

      // Advance polling tick
      await vi.advanceTimersByTimeAsync(1100);

      // Still no new query — getBlockNumber returns 100n same as checkpoint
      const newCalls = vi.mocked(httpClient.getContractEvents).mock.calls.length;
      expect(newCalls).toBe(initialCalls);

      listener.stop();
    });
  });

  // ─── L98/L200: chunk boundary at RONIN_MAX_BLOCK_RANGE (200n) ────────

  describe('chunk boundary — block range > 200', () => {
    /**
     * MK-L-4 — kill L200 EqualityOperator (`from + 200n - 1n > latestBlock`).
     * Tests replay path: 250 blocks → 2 chunks (200 + 50).
     */
    it('replay 250 blocks splits into 2 chunks (200 + 50)', async () => {
      // 50 blocks deploy → 300 latest = 250 blocks to replay
      const httpClient = makeHttpClient({ blockNumber: 300n });
      const onLogs = vi.fn();
      const listener = new EventListener(
        httpClient,
        null,
        makeConfig({ vaultDeployBlock: 50 }),
        onLogs,
      );

      await listener.start();

      const calls = vi.mocked(httpClient.getContractEvents).mock.calls;
      expect(calls.length).toBe(2);
      // Chunk 1: 51..250 (200 blocks)
      expect(calls[0][0].fromBlock).toBe(51n);
      expect(calls[0][0].toBlock).toBe(250n);
      // Chunk 2: 251..300 (50 blocks)
      expect(calls[1][0].fromBlock).toBe(251n);
      expect(calls[1][0].toBlock).toBe(300n);
    });
  });

  // ─── L189: replay early exit when latestBlock <= lastProcessedBlock ──

  describe('replay no-op when caught up', () => {
    /**
     * MK-L-5 — kill L189 EqualityOperator (`latestBlock <= lastProcessedBlock`).
     * Mutation `<` would still query if latestBlock equals checkpoint → wasted.
     * Test: start with checkpoint EQUAL to latest → no replay queries.
     */
    it('caught up checkpoint causes zero replay queries', async () => {
      const httpClient = makeHttpClient({ blockNumber: 100n });
      const onLogs = vi.fn();
      const listener = new EventListener(httpClient, null, makeConfig(), onLogs);

      await listener.start(100n);

      // Replay: latestBlock(100) == lastProcessed(100) → no query
      expect(vi.mocked(httpClient.getContractEvents)).not.toHaveBeenCalled();

      listener.stop();
    });
  });

  // ─── L231: maxBlock update in processLogs ──────────────────────────

  describe('processLogs advances checkpoint to max log blockNumber', () => {
    /**
     * MK-L-6 — kill L231 EqualityOperator on `log.blockNumber > maxBlock`.
     * Mutation `>=` would still work (since maxBlock starts at lastProcessed).
     * Mutation `<` would NOT advance.
     * Mutation `||` would treat 0 as truthy log.blockNumber.
     */
    it('advances checkpoint to max blockNumber across multiple logs', async () => {
      // Single chunk (blocks 51..100, within 200n max), 4 events at 60,75,70,80
      const events = [makeLog(60n), makeLog(75n), makeLog(70n), makeLog(80n)];
      const httpClient = makeHttpClient({ blockNumber: 100n, events });
      const onLogs = vi.fn().mockResolvedValue(undefined);
      const listener = new EventListener(
        httpClient,
        null,
        makeConfig({ vaultDeployBlock: 50 }),
        onLogs,
      );

      await listener.start();

      // When logs are present, checkpoint = max(log.blockNumber).
      // Mutation `<` would NOT advance; mutation `>=` still works at boundary.
      // The value 80n proves the iteration found and tracked the max correctly
      // (NOT the first log's 60, NOT the second log's 75).
      expect(listener.checkpoint).toBe(80n);
    });
  });

  // ─── L242: queriedToBlock advance when no events ───────────────────

  describe('processLogs advances checkpoint via queriedToBlock when no events', () => {
    /**
     * MK-L-7 — kill L242 EqualityOperator on `queriedToBlock > lastProcessedBlock`.
     * Mutation `>=` would advance even when equal (no real progress).
     * Mutation `||` would treat 0n queriedToBlock as truthy.
     * Test: replay an empty range, checkpoint advances to queriedTo.
     */
    it('empty event range still advances checkpoint to queried toBlock', async () => {
      const httpClient = makeHttpClient({ blockNumber: 200n, events: [] });
      const onLogs = vi.fn();
      const listener = new EventListener(
        httpClient,
        null,
        makeConfig({ vaultDeployBlock: 50 }),
        onLogs,
      );

      await listener.start();

      // No events but range was queried → checkpoint advances to last queried block
      expect(listener.checkpoint).toBe(200n);
      // onLogs should NOT have been called (no events)
      expect(onLogs).not.toHaveBeenCalled();
    });
  });

  // ─── L249: checkpoint persist condition ─────────────────────────────

  describe('checkpoint persistence condition', () => {
    /**
     * MK-L-8 — kill L249 EqualityOperator on `lastProcessedBlock > 0n`.
     * Mutation `>=` would call setLastProcessedBlock(0n).
     */
    it('persists checkpoint when lastProcessedBlock > 0', async () => {
      const store = new InMemoryCheckpointStore();
      const setSpy = vi.spyOn(store, 'setLastProcessedBlock');

      const httpClient = makeHttpClient({ blockNumber: 100n });
      const onLogs = vi.fn();
      const listener = new EventListener(
        httpClient,
        null,
        makeConfig({ vaultDeployBlock: 50 }),
        onLogs,
        store,
      );

      await listener.start();

      // Persisted with the actual last block (100), not 0
      expect(setSpy).toHaveBeenCalledWith(100n);
    });
  });

  // ─── WS subscription happy path + onError fallback ─────────────────

  describe('WS subscription path', () => {
    /**
     * MK-L-9 — covers L51 ConditionalExpression on `if (this.wsClient)`.
     * With wsClient provided, watchContractEvent is called.
     */
    it('with wsClient, watchContractEvent is invoked', async () => {
      const httpClient = makeHttpClient({ blockNumber: 100n });
      const watchUnsubscribe = vi.fn();
      const wsClient = {
        watchContractEvent: vi.fn().mockReturnValue(watchUnsubscribe),
      } as unknown as PublicClient;

      const onLogs = vi.fn();
      const listener = new EventListener(
        httpClient,
        wsClient,
        makeConfig({ vaultDeployBlock: 50 }),
        onLogs,
      );

      await listener.start();

      expect(wsClient.watchContractEvent).toHaveBeenCalledWith(
        expect.objectContaining({
          address: VAULT,
        }),
      );

      listener.stop();
      expect(watchUnsubscribe).toHaveBeenCalled();
    });

    /**
     * MK-L-10 — onError callback triggers polling fallback.
     */
    it('WS onError callback switches to polling fallback', async () => {
      const httpClient = makeHttpClient({ blockNumber: 100n });
      let onErrorCb: ((err: Error) => void) | undefined;
      const wsClient = {
        watchContractEvent: vi.fn().mockImplementation((opts: { onError: (err: Error) => void }) => {
          onErrorCb = opts.onError;
          return vi.fn();
        }),
      } as unknown as PublicClient;

      const onLogs = vi.fn();
      const listener = new EventListener(
        httpClient,
        wsClient,
        makeConfig({ vaultDeployBlock: 50 }),
        onLogs,
      );

      await listener.start();
      expect(onErrorCb).toBeDefined();

      // Trigger ws error
      onErrorCb?.(new Error('WS disconnected'));

      // Polling should be active. Advance time and verify getBlockNumber called more.
      const initialBlockCalls = vi.mocked(httpClient.getBlockNumber).mock.calls.length;
      await vi.advanceTimersByTimeAsync(1100);
      const newBlockCalls = vi.mocked(httpClient.getBlockNumber).mock.calls.length;
      expect(newBlockCalls).toBeGreaterThan(initialBlockCalls);

      listener.stop();
    });
  });

  // ─── stop() idempotency + checkpoint preservation ───────────────────

  describe('stop() lifecycle', () => {
    /**
     * MK-L-11 — kill L266 BlockStatement on `if (this.unwatch)` early return.
     */
    it('stop() unsubscribes WS and stops polling timer', async () => {
      const httpClient = makeHttpClient({ blockNumber: 100n });
      const unsubscribe = vi.fn();
      const wsClient = {
        watchContractEvent: vi.fn().mockReturnValue(unsubscribe),
      } as unknown as PublicClient;

      const listener = new EventListener(
        httpClient,
        wsClient,
        makeConfig({ vaultDeployBlock: 50 }),
        vi.fn(),
      );
      await listener.start();
      listener.stop();

      expect(unsubscribe).toHaveBeenCalledTimes(1);

      // Calling stop twice does NOT crash (idempotent)
      expect(() => listener.stop()).not.toThrow();
    });
  });

  // ─── ROUND 2 — focused mutation kills ────────────────────────────────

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

      await vi.advanceTimersByTimeAsync(1100);
      // Polling tick: queries 101..150, then if(this.wsClient) tryReconnectWs.
      // Mutation `if (false)` would skip → watchCalls stays at 1 (kills L114).
      expect(watchCalls).toBe(2);

      // After successful reconnect, polling should stop. Verify by advancing
      // more time and seeing no new getBlockNumber calls.
      const callsBefore = vi.mocked(httpClient.getBlockNumber).mock.calls.length;
      await vi.advanceTimersByTimeAsync(2000);
      const callsAfter = vi.mocked(httpClient.getBlockNumber).mock.calls.length;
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
      vi.mocked(httpClient.getBlockNumber).mockResolvedValue(350n);

      await vi.advanceTimersByTimeAsync(1100);

      // Mutation `+ 1n` instead of `- 1n` would shift toBlock to 302 instead of 300.
      // Mutation `<` → `>` would always pick latestBlock(350), one chunk only.
      const calls = vi.mocked(httpClient.getContractEvents).mock.calls;
      expect(calls.length).toBe(2);
      expect(calls[0][0].fromBlock).toBe(101n);
      expect(calls[0][0].toBlock).toBe(300n);
      expect(calls[1][0].fromBlock).toBe(301n);
      expect(calls[1][0].toBlock).toBe(350n);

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
    it('logs polling_error when getBlockNumber rejects, then continues to next tick', async () => {
      const httpClient = makeHttpClient({ blockNumber: 100n });
      vi.mocked(httpClient.getBlockNumber)
        // 1st call: replay during start() — must succeed (equal block, early-exits).
        .mockResolvedValueOnce(100n)
        // 2nd call: first polling tick — rejects to exercise catch body.
        .mockRejectedValueOnce(new Error('RPC down'))
        // 3rd+ calls: recover.
        .mockResolvedValue(150n);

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
      const callsAtStop = vi.mocked(httpClient.getBlockNumber).mock.calls.length;

      listener.stop();

      // Advance past the scheduled tick (1000ms interval). With L273 mutated to
      // `if (false)` or `{}`, clearTimeout is skipped → tick still fires once
      // → +1 getBlockNumber call. Original: zero new calls.
      await vi.advanceTimersByTimeAsync(5000);

      expect(vi.mocked(httpClient.getBlockNumber).mock.calls.length).toBe(callsAtStop);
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
        watchContractEvent: vi.fn().mockImplementation((opts: { onError: (err: Error) => void }) => {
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
      await vi.advanceTimersByTimeAsync(1100);
      expect(watchCalls).toBe(2); // retry attempted (and threw again)

      // After failed retry, polling MUST keep running. With the bug, the
      // listener tears down its own timer and falsely logs ws_reconnected.
      vi.mocked(httpClient.getBlockNumber).mockResolvedValue(200n);
      const callsBefore = vi.mocked(httpClient.getBlockNumber).mock.calls.length;
      await vi.advanceTimersByTimeAsync(1100);
      const callsAfter = vi.mocked(httpClient.getBlockNumber).mock.calls.length;

      expect(callsAfter).toBeGreaterThan(callsBefore);

      listener.stop();
    });
  });
});
