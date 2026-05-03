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
});
