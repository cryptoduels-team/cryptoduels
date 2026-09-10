/**
 * Mutation coverage tests for EventListener — Round 3 (Stryker campaign).
 *
 * Targets the survivors/no-coverage entries of the per-file mutation campaign
 * (66.67% baseline): checkpoint-load telemetry boundary, WS subscribe/error
 * paths, replay logs and failure handling, replay-timeout timer cleanup,
 * RPC error behavior (always/countdown), dedup filtering, reorg checkpoint
 * guard, checkpoint-persist failure warn, getLogsCallCount counter, and the
 * stop()/re-start lifecycle.
 *
 * MK-L-20 .. MK-L-33.
 */

import type { Log, PublicClient } from 'viem';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { logger } from '../logger.js';
import { EventListener } from './listener.js';
import {
  makeConfig,
  makeHttpClient,
  makeLog,
  VAULT,
} from './listener-mutation-coverage-test-helpers.js';

vi.mock('../logger.js', () => ({
  logger: {
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  },
}));

vi.mock('./reorg-handler.js', () => ({
  handleReorg: vi.fn(),
}));

/** Log spy helper: calls of logger.info/warn/error whose first arg matches. */
function logCalls(event: string, level: 'info' | 'warn' | 'error' = 'info') {
  return vi.mocked(logger[level]).mock.calls.filter((c) => c[0] === event);
}

function makeWsClient(subscribeThrows = false, unwatchValue: (() => void) | null = vi.fn()) {
  const captured: { onLogs?: (logs: Log[]) => void; onError?: (e: Error) => void } = {};
  const client = {
    watchContractEvent: vi.fn(
      (opts: { onLogs: (l: Log[]) => void; onError: (e: Error) => void }) => {
        if (subscribeThrows) throw new Error('subscribe boom');
        captured.onLogs = opts.onLogs;
        captured.onError = opts.onError;
        return unwatchValue;
      },
    ),
  };
  return { client: client as unknown as PublicClient, captured };
}

describe('EventListener mutation coverage round 3', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.mocked(logger.info).mockClear();
    vi.mocked(logger.warn).mockClear();
    vi.mocked(logger.error).mockClear();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  // ─── Checkpoint load boundary telemetry (L72-L78) ────────────────────

  describe('checkpoint_loaded log discipline (L75, L77)', () => {
    /**
     * MK-L-20 — L75 ConditionalExpression → "true" / EqualityOperator → ">=0n"
     * and L77 CallExpression (checkpoint_loaded info) → ";".
     * saved=0n must NOT count as a loaded checkpoint (and must not claim
     * one in the log); saved>0n must load and log exactly once.
     */
    it('logs checkpoint_loaded only for a genuinely loaded (saved > 0) checkpoint', async () => {
      const zeroStore = {
        getLastProcessedBlock: vi.fn(async () => 0n),
        setLastProcessedBlock: vi.fn(async () => undefined),
      };
      const http1 = makeHttpClient({ blockNumber: 100n });
      const l1 = new EventListener(
        http1,
        null,
        makeConfig({ vaultDeployBlock: 50 }),
        vi.fn(),
        zeroStore,
      );
      await l1.start();
      expect(logCalls('events:checkpoint_loaded')).toHaveLength(0);

      const loadedStore = {
        getLastProcessedBlock: vi.fn(async () => 70n),
        setLastProcessedBlock: vi.fn(async () => undefined),
      };
      const http2 = makeHttpClient({ blockNumber: 100n });
      const l2 = new EventListener(http2, null, makeConfig(), vi.fn(), loadedStore);
      await l2.start();
      const loaded = logCalls('events:checkpoint_loaded');
      expect(loaded).toHaveLength(1);
      expect((loaded[0][1] as { block?: string }).block).toBe('70');
    });
  });

  // ─── WS subscription telemetry (L100-L122) ──────────────────────────

  describe('WS subscribe/onError/polling telemetry', () => {
    /**
     * MK-L-21 — L108 CallExpression (ws_subscribed) and L122 (polling_started)
     * removal, plus the WS onLogs callback block (L100:27 NoCoverage → covered).
     */
    it('subscribed + polling_started are logged once on the happy paths; ws onLogs forwards', async () => {
      const ws = makeWsClient();
      const http = makeHttpClient({ blockNumber: 100n, events: [makeLog(90n)] });
      const onLogs = vi.fn();
      const settlePersist = vi.fn(async () => undefined);
      const listener = new EventListener(
        http,
        ws.client,
        makeConfig({ vaultDeployBlock: 50 }),
        onLogs,
        {
          getLastProcessedBlock: vi.fn(async () => 0n),
          setLastProcessedBlock: settlePersist,
        },
      );
      await listener.start();

      expect(logCalls('events:ws_subscribed')).toHaveLength(1);
      expect(logCalls('events:polling_started')).toHaveLength(0);

      // WS event callback forwards into the pipeline: persist for the batch
      // proves the callback ran end-to-end (start's replay persisted once).
      ws.captured.onLogs?.([makeLog(99n)] as unknown as Log[]);
      await vi.waitFor(() => expect(settlePersist).toHaveBeenCalledTimes(2));
      expect(onLogs).toHaveBeenCalled();

      // Polling fallback starts only after a WS error.
      ws.captured.onError?.(new Error('socket dropped'));
      expect(logCalls('events:polling_started')).toHaveLength(1);
      expect(logCalls('events:ws_error', 'error')).toHaveLength(1);
    });

    /**
     * MK-L-22 — L104 CallExpression (ws_error) and L110 (ws_subscribe_failed
     * error log) removal; the failed-subscribe path must fall back to polling.
     */
    it('subscribe throw logs ws_subscribe_failed and starts polling', async () => {
      const ws = makeWsClient(true);
      const http = makeHttpClient({ blockNumber: 100n });
      const listener = new EventListener(http, ws.client, makeConfig(), vi.fn());
      await listener.start();

      expect(logCalls('events:ws_subscribe_failed', 'error')).toHaveLength(1);
      expect(logCalls('events:polling_started')).toHaveLength(1);
    });
  });

  // ─── Replay paths (L190-L247) ────────────────────────────────────────

  describe('replay logging and failure handling', () => {
    /**
     * MK-L-23 — L216 (first_run_from_deploy) and L231 (replaying) /
     * L245 (replay_complete) log removals.
     */
    it('deploy-block replay emits first_run_from_deploy, replaying and replay_complete', async () => {
      const http = makeHttpClient({ blockNumber: 100n });
      const listener = new EventListener(http, null, makeConfig({ vaultDeployBlock: 50 }), vi.fn());
      await listener.start();

      expect(logCalls('events:first_run_from_deploy')).toHaveLength(1);
      expect(logCalls('events:replaying')).toHaveLength(1);
      expect(logCalls('events:replay_complete')).toHaveLength(1);
    });

    /**
     * MK-L-24 — L221 first_run log: with no deploy block configured the
     * listener anchors to the current head instead of replaying.
     */
    it('no deploy block configured anchors to head and logs first_run', async () => {
      const http = makeHttpClient({ blockNumber: 123n });
      const listener = new EventListener(
        http,
        null,
        makeConfig({ vaultDeployBlock: undefined }),
        vi.fn(),
      );
      await listener.start();

      expect(logCalls('events:first_run')).toHaveLength(1);
      // getBlockNumberSafe returns 123 - 2 margin = 121
      expect((logCalls('events:first_run')[0][1] as { startBlock?: string }).startBlock).toBe(
        '121',
      );
      expect(logCalls('events:replaying')).toHaveLength(0);
      expect(listener.checkpoint).toBe(121n);
    });

    /**
     * MK-L-25 — L200:19 BlockStatement (replay catch) and L201 replay_failed
     * log: a failing replay must be caught, logged, and never abort start().
     */
    it('replay failure is logged and start() continues into polling', async () => {
      const http = makeHttpClient({ blockNumber: 100n });
      vi.mocked(http.getBlock).mockRejectedValue(new Error('rpc down'));
      const listener = new EventListener(http, null, makeConfig({ vaultDeployBlock: 50 }), vi.fn());
      await listener.start();

      expect(logCalls('events:replay_failed_continue_polling', 'error')).toHaveLength(1);
      expect(logCalls('events:polling_started')).toHaveLength(1);
    });
  });

  // ─── Replay-timeout timer lifecycle (L191-L207) ─────────────────────

  describe('replay timeout timer cleanup (L204-L206)', () => {
    /**
     * MK-L-26 — L204:15 finally-BlockStatement → "{}" and L205
     * clearTimeout removal: a completed replay must leave no armed 120s
     * hard-exit timer behind — only the 1s polling tick may remain.
     */
    it('a completed replay leaves exactly the polling timer armed', async () => {
      const http = makeHttpClient({ blockNumber: 100n });
      const listener = new EventListener(http, null, makeConfig({ vaultDeployBlock: 50 }), vi.fn());
      await listener.start();

      expect(vi.getTimerCount()).toBe(1);
      listener.stop();
      expect(vi.getTimerCount()).toBe(0);
    });
  });

  // ─── Polling tick + RPC error behaviors (L124-L155, L264-L280) ──────

  describe('polling tick RPC error behaviors', () => {
    /**
     * MK-L-27 — L132 isPolling arg true→false, L267 ConditionalExpression
     * (true/false/Block) and L270:11 guard + throw removal: 'always' must
     * make every polling fetch fail (checkpoint must not advance), while the
     * tick itself keeps running.
     */
    it("behavior 'always' keeps the checkpoint frozen across ticks", async () => {
      const http = makeHttpClient({ blockNumber: 100n });
      const listener = new EventListener(http, null, makeConfig({ vaultDeployBlock: 50 }), vi.fn());
      await listener.start(); // replay advances checkpoint to 100n
      const afterReplay = listener.checkpoint;

      listener.setRPCErrorBehavior('always');
      // Move past the head so a tick would try to fetch more.
      vi.mocked(http.getBlock).mockResolvedValue({ number: 110n } as never);
      await vi.advanceTimersByTimeAsync(1_000);

      expect(listener.checkpoint).toBe(afterReplay);
      expect(logCalls('events:polling_error', 'error')).toHaveLength(1);
      // fetchAndProcess counts the call even though it then throws.
      expect(listener.getLogsCallCount).toBeGreaterThanOrEqual(1);
    });

    /**
     * MK-L-28 — L241 isPolling arg false→true and L267 → "true": the RPC
     * error behavior must NOT apply during replay — a configured 'always'
     * still lets the initial replay advance the checkpoint to head.
     */
    it('replay ignores the RPC error behavior and advances to head', async () => {
      const http = makeHttpClient({ blockNumber: 100n });
      const listener = new EventListener(http, null, makeConfig({ vaultDeployBlock: 50 }), vi.fn());
      listener.setRPCErrorBehavior('always');

      await listener.start();

      // getBlockNumberSafe returns 100 - 2 margin = 98
      expect(listener.checkpoint).toBe(98n);
      expect(logCalls('events:replay_failed_continue_polling', 'error')).toHaveLength(0);
    });

    /**
     * MK-L-29 — countdown trio: L273 guard + L274 `?? 0`, L275 comparison +
     * L276 decrement + L277 throw, and the setter arm (L374 → "false").
     * 'countdown' must fail exactly the first fetch and recover on the next.
     */
    it("behavior 'countdown' fails the first fetch then recovers", async () => {
      const http = makeHttpClient({ blockNumber: 100n });
      const listener = new EventListener(http, null, makeConfig({ vaultDeployBlock: 50 }), vi.fn());
      await listener.start(); // checkpoint at 98n (100 - 2 margin)

      listener.setRPCErrorBehavior('countdown');
      vi.mocked(http.getBlock).mockResolvedValue({ number: 110n } as never);

      await vi.advanceTimersByTimeAsync(1_000); // first tick: must throw
      expect(logCalls('events:polling_error', 'error')).toHaveLength(1);
      // getBlockNumberSafe returns 110 - 2 = 108, but error prevents advance
      expect(listener.checkpoint).toBe(98n);

      await vi.advanceTimersByTimeAsync(1_000); // second tick: must succeed
      // getBlockNumberSafe returns 110 - 2 = 108
      expect(listener.checkpoint).toBe(108n);
      expect(logCalls('events:polling_error', 'error')).toHaveLength(1);
    });
  });

  // ─── getLogsCallCount tracking (L265, L362-L363) ─────────────────────

  describe('getLogsCallCount accumulation', () => {
    /**
     * MK-L-30 — L265:40 ArithmeticOperator → "- 1" and L265:41
     * LogicalOperator (`?? 0` → `&& 0`), plus the getter body/`?? 0` mutants:
     * the counter must equal the number of chunked fetches across replay.
     */
    it('counts every chunked getContractEvents call across a multi-chunk replay', async () => {
      const http = makeHttpClient({ blockNumber: 300n });
      const listener = new EventListener(http, null, makeConfig({ vaultDeployBlock: 50 }), vi.fn());
      await listener.start();

      // 51..250 and 251..300 → exactly 2 chunk fetches.
      expect(listener.getLogsCallCount).toBe(2);
    });
  });

  // ─── processLogs dedup + reorg guards (L315-L339) ─────────────────────

  describe('processLogs dedup and reorg guards', () => {
    /**
     * MK-L-31 — L328 MethodExpression (drops the dedup `.filter`) and
     * L332 pair (`unique.length > 0`): duplicates are filtered out of the
     * forwarded batch, and a fully-duplicated batch forwards nothing.
     *
     * Fixtures are structural (viem Log shape with placeholder hashes) —
     * tests exercise dedup logic, not chain data.
     */
    it('forwards only first-seen events and nothing when all are duplicates', async () => {
      const http = makeHttpClient({ blockNumber: 100n });
      const onLogs = vi.fn();
      const settlePersist = vi.fn(async () => undefined);
      const ws = makeWsClient();
      const listener = new EventListener(
        http,
        ws.client,
        makeConfig({ vaultDeployBlock: 50 }),
        onLogs,
        {
          getLastProcessedBlock: vi.fn(async () => 0n),
          setLastProcessedBlock: settlePersist,
        },
      );
      await listener.start(); // subscribes; replay yields no events
      vi.mocked(onLogs).mockClear();

      const dupA = { ...makeLog(90n), logIndex: 41, transactionHash: '0xdup' as `0x${string}` };
      const dupB = { ...dupA };

      // Same (txHash, logIndex) pair: only the first occurrence forwards.
      ws.captured.onLogs?.([dupA, dupB] as unknown as Log[]);
      await vi.waitFor(() => expect(onLogs).toHaveBeenCalledTimes(1));
      expect(onLogs.mock.calls[0][0]).toHaveLength(1);

      // Fully-duplicate second batch: nothing new forwards, but the batch
      // still runs end-to-end (third persist: replay + batch1 + batch2).
      vi.mocked(onLogs).mockClear();
      ws.captured.onLogs?.([dupA] as unknown as Log[]);
      await vi.waitFor(() => expect(settlePersist).toHaveBeenCalledTimes(3));
      expect(onLogs).not.toHaveBeenCalled();
    });

    /**
     * MK-L-32 — L315 ConditionalExpression → "true": the reorg guard must
     * only REWIND the checkpoint (handler reports a lower block); a handler
     * result ahead of the current checkpoint must be ignored, and a genuine
     * lower value must rewind. (The <= sibling is the disabled equivalent.)
     *
     * Log fixtures are structural (placeholder hashes) — tests exercise
     * checkpoint rewind logic, not chain event data.
     */
    it('reorg checkpoint only rewinds, never jumps forward', async () => {
      const { handleReorg } = await import('./reorg-handler.js');
      vi.mocked(handleReorg).mockResolvedValue(140n);
      const http = makeHttpClient({ blockNumber: 100n });
      const listener = new EventListener(http, null, makeConfig({ vaultDeployBlock: 50 }), vi.fn());
      await listener.start(); // checkpoint 98n (100 - 2 margin)

      const forward = {
        ...makeLog(80n),
        removed: true,
        logIndex: 55,
        transactionHash: '0xrem',
      };
      await (listener as unknown as { processLogs: (logs: Log[]) => Promise<void> }).processLogs([
        forward as unknown as Log,
      ]);
      expect(handleReorg).toHaveBeenCalled();
      // Forward result (140) > checkpoint (98) → no rewind
      expect(listener.checkpoint).toBe(98n);

      vi.mocked(handleReorg).mockResolvedValue(60n);
      const back = {
        ...makeLog(80n),
        removed: true,
        logIndex: 56,
        transactionHash: '0xrem2',
      };
      await (listener as unknown as { processLogs: (logs: Log[]) => Promise<void> }).processLogs([
        back as unknown as Log,
      ]);
      expect(listener.checkpoint).toBe(60n);
    });

    /**
     * MK-L-33 — L341 pair (`lastProcessedBlock > 0n`): a zero checkpoint must
     * never hit the store, and a persist rejection must be caught + warned
     * without crashing the pipeline (L342:90 Block / L343 warn removal).
     */
    it('never persists a zero checkpoint and survives persist rejections', async () => {
      const http = makeHttpClient({ blockNumber: 100n });
      const store = {
        getLastProcessedBlock: vi.fn(async () => 0n),
        setLastProcessedBlock: vi.fn(async () => undefined),
      };
      const listener = new EventListener(http, null, makeConfig(), vi.fn(), store);
      // Zero-checkpoint batch with no queried toBlock: nothing to persist.
      await (listener as unknown as { processLogs: (logs: Log[]) => Promise<void> }).processLogs(
        [],
      );
      expect(store.setLastProcessedBlock).not.toHaveBeenCalled();

      // Persist rejection must be caught and logged, never crash.
      const badStore = {
        getLastProcessedBlock: vi.fn(async () => 70n),
        setLastProcessedBlock: vi.fn(async () => {
          throw new Error('redis down');
        }),
      };
      const l2 = new EventListener(http, null, makeConfig(), vi.fn(), badStore);
      await l2.start();
      await vi.waitFor(() =>
        expect(logCalls('events:checkpoint_persist_failed', 'warn').length).toBeGreaterThan(0),
      );
    });
  });

  // ─── stop() lifecycle (L380-L390) ─────────────────────────────────────

  describe('stop() completes the polling lifecycle', () => {
    /**
     * MK-L-34 — L385 BooleanLiteral (`isPolling = false` → true), L390
     * (stopped info log) removal, and L119 ConditionalExpression → "false"
     * double-start: after stop() the tick chain is dead and polling can be
     * restarted exactly once via a new WS error.
     */
    it('stop halts the tick chain, logs, and allows a clean restart', async () => {
      const ws = makeWsClient();
      const http = makeHttpClient({ blockNumber: 100n });
      const listener = new EventListener(
        http,
        ws.client,
        makeConfig({ vaultDeployBlock: 50 }),
        vi.fn(),
      );
      await listener.start();

      // Force WS → polling so a tick timer exists.
      ws.captured.onError?.(new Error('drop'));
      vi.mocked(http.getBlock).mockResolvedValue({ number: 105n } as never);
      await vi.advanceTimersByTimeAsync(1_000);
      const callsAtFirstTick = listener.getLogsCallCount;
      expect(callsAtFirstTick).toBeGreaterThanOrEqual(1);

      listener.stop();
      expect(logCalls('events:stopped')).toHaveLength(1);

      // No further ticks after stop.
      await vi.advanceTimersByTimeAsync(5_000);
      expect(listener.getLogsCallCount).toBe(callsAtFirstTick);

      // Restart: a fresh WS error re-enters polling (isPolling was cleared)
      // and the next higher head makes the restarted tick fetch again.
      vi.mocked(http.getBlock).mockResolvedValue({ number: 110n } as never);
      ws.captured.onError?.(new Error('drop again'));
      await vi.advanceTimersByTimeAsync(1_000);
      expect(listener.getLogsCallCount).toBeGreaterThan(callsAtFirstTick);
    });

    /**
     * MK-L-35 — switchToPolling/startPolling double-failure: L159
     * ConditionalExpression → "true" must crash on the second onError (unwatch
     * already nulled) — real code tolerates repeated errors thanks to the
     * guard. L119 → "false" removes the already-polling guard, so two errors
     * arm two tick chains: one interval then fetches twice, not once.
     */
    it('survives repeated WS onError calls without double-arming the tick chain', async () => {
      // unwatch null: reconnect attempts keep polling (no state surprises).
      const ws = makeWsClient(false, null);
      const http = makeHttpClient({ blockNumber: 100n });
      const listener = new EventListener(http, ws.client, makeConfig(), vi.fn());
      await listener.start();
      vi.mocked(http.getBlock).mockResolvedValue({ number: 105n } as never);

      const before = listener.getLogsCallCount;
      ws.captured.onError?.(new Error('first drop'));
      expect(() => ws.captured.onError?.(new Error('second drop'))).not.toThrow();

      // A double-armed start would log polling_started twice (second chain).
      expect(logCalls('events:polling_started')).toHaveLength(1);

      await vi.advanceTimersByTimeAsync(1_000);
      expect(listener.getLogsCallCount - before).toBe(1);
    });

    /**
     * MK-L-36 — reconnect telemetry and lifecycle: failed reconnect logs
     * ws_reconnect_failed_keep_polling (L174 warn removal) and keeps the tick
     * chain; a successful reconnect logs ws_reconnected and must CANCEL the
     * polling timer (L180 → "false"/Block/L181 clearTimeout removal leave the
     * timer running — detectable as further getContractEvents calls).
     */
    it('reconnect failure warns and keeps polling; success stops the tick chain', async () => {
      // watchContractEvent: 1st call (start) succeeds, 2nd (reconnect attempt 1) returns null,
      // 3rd (reconnect attempt 2 after backoff delay) succeeds.
      let calls = 0;
      const captured: { onError?: (e: Error) => void } = {};
      const watchFn = vi.fn((opts?: { onError?: (e: Error) => void }) => {
        calls++;
        captured.onError = opts?.onError;
        return calls === 2 ? null : vi.fn();
      });
      const wsClient = { watchContractEvent: watchFn } as unknown as PublicClient;

      const http = makeHttpClient({ blockNumber: 100n });
      const listener = new EventListener(
        http,
        wsClient,
        makeConfig({ vaultDeployBlock: 50 }),
        vi.fn(),
      );
      await listener.start(); // WS subscribed (call 1)
      expect(watchFn).toHaveBeenCalledTimes(1);

      // Drop to polling.
      captured.onError?.(new Error('socket lost'));

      // Tick 1: fetch + reconnect attempt → call 2 returns null, retry scheduled with backoff.
      vi.mocked(http.getBlock).mockResolvedValue({ number: 101n } as never);
      await vi.advanceTimersByTimeAsync(1_000);
      expect(calls).toBe(2); // 1 (start) + 1 (reconnect attempt 1)

      // Advance past the backoff delay (~750ms) so the retry fires.
      // Retry: call 3 succeeds → ws_reconnected logged, polling timer cancelled.
      await vi.advanceTimersByTimeAsync(2_000);
      expect(calls).toBe(3); // 1 (start) + 1 (failed) + 1 (retry succeeds)
      expect(logCalls('events:ws_reconnected')).toHaveLength(1);
      const callsAfterReconnect = listener.getLogsCallCount;

      // With the timer cancelled, no further fetches may happen — even when
      // the head moves ahead (a leaked timer would fire and fetch again).
      vi.mocked(http.getBlock).mockResolvedValue({ number: 103n } as never);
      await vi.advanceTimersByTimeAsync(5_000);
      expect(listener.getLogsCallCount).toBe(callsAfterReconnect);
    });

    /**
     * MK-L-37 — L294 CallExpression `this._dryRun.summary()` → ";": a
     * dry-run batch must emit its per-batch summary (and the dry-run event
     * log) while never touching the real onLogs pipeline.
     */
    it('dry-run replay emits the event and summary logs without forwarding', async () => {
      const ws = makeWsClient();
      const http = makeHttpClient({ blockNumber: 100n });
      const onLogs = vi.fn();
      const listener = new EventListener(
        http,
        ws.client,
        makeConfig({ vaultDeployBlock: 50 }),
        onLogs,
      );
      listener.setDryRun(true);
      await listener.start();
      vi.mocked(logger.info).mockClear();

      ws.captured.onLogs?.([makeLog(95n)] as unknown as Log[]);
      await vi.waitFor(() => expect(logCalls('events:replay-summary')).toHaveLength(1));
      expect(logCalls('events:dry-run-replay')).toHaveLength(1);
      expect(onLogs).not.toHaveBeenCalled();
    });
  });
});
