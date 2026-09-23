/**
 * EventListener tests — TDD for polling loop, checkpoint logic, replay.
 *
 * Mocks httpClient (PublicClient) and onLogs callback.
 * Tests checkpoint advancement, polling behavior, and replay.
 */

import type { Block, Log, PublicClient } from 'viem';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Config } from '../config.js';
import { InMemoryCheckpointStore } from '../infra/interfaces.js';
import { getListenerCircuitState } from './effect-listener-resilience.js';
import { EventListener } from './listener.js';

// ── Constants ──────────────────────────────────────────────────────────

const VAULT = '0x3333333333333333333333333333333333333333' as `0x${string}`;
const DEPLOY_BLOCK = 50;
const TX_HASH =
  '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa' as `0x${string}`;

// ── Helpers ───────────────────────────────────────────────────────────

function makeConfig(overrides?: Partial<Config>): Config {
  return {
    vaultAddress: VAULT,
    vaultDeployBlock: DEPLOY_BLOCK,
    eventsPollIntervalMs: 3000,
    ...overrides,
  } as Config;
}

/** Minimal `Block` for tests — viem requires many fields but tests only need `number`. */
function makeBlockNumber(number: bigint): Block {
  return { number } as Block;
}

function makeMockLog(blockNumber: bigint, logIndex = 0): Log {
  return {
    address: VAULT,
    blockHash: '0x0000000000000000000000000000000000000000000000000000000000000001',
    blockNumber,
    data: '0x',
    logIndex,
    topics: ['0x0000000000000000000000000000000000000000000000000000000000000001'] as [
      `0x${string}`,
    ],
    transactionHash: TX_HASH,
    transactionIndex: 0,
    removed: false,
  } as Log;
}

function makeHttpClient(opts: { blockNumber?: bigint; events?: Log[] }): PublicClient {
  return {
    getBlockNumber: vi.fn().mockResolvedValue(opts.blockNumber ?? 100n),
    getBlock: vi.fn().mockResolvedValue(makeBlockNumber(opts.blockNumber ?? 100n)),
    getContractEvents: vi.fn().mockResolvedValue(opts.events ?? []),
  } as unknown as PublicClient;
}

// ── Tests ─────────────────────────────────────────────────────────────

describe('EventListener', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe('Checkpoint', () => {
    it('L.1 — first run with lastProcessedBlock=0 and VAULT_DEPLOY_BLOCK set → starts from deploy block', async () => {
      const onLogs = vi.fn().mockResolvedValue(undefined);
      const httpClient = makeHttpClient({ blockNumber: 100n, events: [] });
      const cfg = makeConfig({ vaultDeployBlock: 50 });

      const listener = new EventListener(httpClient, null, cfg, onLogs);
      await listener.start();

      // After start, checkpoint should be at latestBlock - margin (replay found no events,
      // advanced via empty range advancement). getBlockNumberSafe uses latest - 2.
      expect(listener.checkpoint).toBe(98n);

      // getContractEvents was called starting from deploy block + 1
      const calls = vi.mocked(httpClient.getContractEvents).mock.calls;
      expect(calls.length).toBeGreaterThan(0);
      expect(calls[0][0].fromBlock).toBe(51n); // deployBlock + 1

      listener.stop();
    });

    it('L.2 — first run with lastProcessedBlock=0 and no deploy block → starts from current head', async () => {
      const onLogs = vi.fn().mockResolvedValue(undefined);
      const httpClient = makeHttpClient({ blockNumber: 200n });
      const cfg = makeConfig({ vaultDeployBlock: 0 });

      const listener = new EventListener(httpClient, null, cfg, onLogs);
      await listener.start();

      // Should start from current block minus margin (200 - 2 = 198) — no replay needed
      expect(listener.checkpoint).toBe(198n);

      listener.stop();
    });

    it('L.3 — processLogs with events → advances checkpoint to max block in batch', async () => {
      const log1 = makeMockLog(60n, 0);
      const log2 = makeMockLog(65n, 0);
      const onLogs = vi.fn().mockResolvedValue(undefined);
      const httpClient = makeHttpClient({
        blockNumber: 65n,
        events: [log1, log2],
      });
      const cfg = makeConfig({ vaultDeployBlock: 50 });

      const listener = new EventListener(httpClient, null, cfg, onLogs);
      await listener.start();

      // Checkpoint should be at max block from events
      expect(listener.checkpoint).toBe(65n);

      listener.stop();
    });

    it('L.4 — processLogs with NO events → advances checkpoint to queriedToBlock', async () => {
      const onLogs = vi.fn().mockResolvedValue(undefined);
      const httpClient = makeHttpClient({ blockNumber: 300n, events: [] });
      const cfg = makeConfig({ vaultDeployBlock: 50 });

      const listener = new EventListener(httpClient, null, cfg, onLogs);
      await listener.start();

      // Even with no events, checkpoint advances to latestBlock - margin (300 - 2 = 298)
      expect(listener.checkpoint).toBe(298n);

      listener.stop();
    });
  });

  describe('Polling', () => {
    it('L.5 — poll tick queries fromBlock=lastProcessedBlock+1 to latestBlock', async () => {
      const onLogs = vi.fn().mockResolvedValue(undefined);
      // First call returns 100n (for start/replay), subsequent calls return 105n
      const httpClient = makeHttpClient({ blockNumber: 100n, events: [] });
      const cfg = makeConfig({ vaultDeployBlock: 0 });

      const listener = new EventListener(httpClient, null, cfg, onLogs);
      await listener.start(); // starts from current head = 100n

      // Now simulate block advancement
      vi.mocked(httpClient.getBlockNumber).mockResolvedValue(105n);
      vi.mocked(httpClient.getBlock).mockResolvedValue(makeBlockNumber(105n));

      // Advance timer past the 3000ms test poll interval to trigger one tick.
      await vi.advanceTimersByTimeAsync(3100);

      const calls = vi.mocked(httpClient.getContractEvents).mock.calls;
      // With margin, start=98n, so fromBlock=99n (lastProcessedBlock + 1)
      const pollCall = calls.find((c) => (c[0] as Record<string, unknown>)?.fromBlock === 99n);
      expect(pollCall).toBeDefined();
      const firstArg = pollCall![0] as { toBlock: bigint };
      expect(firstArg.toBlock).toBeLessThanOrEqual(105n);

      listener.stop();
    });

    it('L.6 — poll tick with no new blocks → skip', async () => {
      const onLogs = vi.fn().mockResolvedValue(undefined);
      const httpClient = makeHttpClient({ blockNumber: 100n, events: [] });
      const cfg = makeConfig({ vaultDeployBlock: 0 });

      const listener = new EventListener(httpClient, null, cfg, onLogs);
      await listener.start(); // checkpoint = 100n

      // Block number stays at 100n
      const callsBefore = vi.mocked(httpClient.getContractEvents).mock.calls.length;

      await vi.advanceTimersByTimeAsync(3100);

      const callsAfter = vi.mocked(httpClient.getContractEvents).mock.calls.length;

      // No new getContractEvents calls (latestBlock <= lastProcessedBlock)
      expect(callsAfter).toBe(callsBefore);

      listener.stop();
    });

    it('L.7 — poll tick with events → calls onLogs with the events', async () => {
      const onLogs = vi.fn().mockResolvedValue(undefined);
      const httpClient = makeHttpClient({ blockNumber: 100n, events: [] });
      const cfg = makeConfig({ vaultDeployBlock: 0 });

      const listener = new EventListener(httpClient, null, cfg, onLogs);
      await listener.start();

      // Simulate new blocks with events
      const newLog = makeMockLog(102n);
      vi.mocked(httpClient.getBlockNumber).mockResolvedValue(105n);
      vi.mocked(httpClient.getBlock).mockResolvedValue(makeBlockNumber(105n));
      vi.mocked(httpClient.getContractEvents).mockResolvedValue([newLog]);

      await vi.advanceTimersByTimeAsync(3100);

      // onLogs should have been called with the new events
      expect(onLogs).toHaveBeenCalledWith(expect.arrayContaining([newLog]));

      listener.stop();
    });

    it('L.8 — poll tick with error → logs error, checkpoint not advanced, retries next tick', async () => {
      const onLogs = vi.fn().mockResolvedValue(undefined);
      const httpClient = makeHttpClient({ blockNumber: 100n, events: [] });
      const cfg = makeConfig({ vaultDeployBlock: 0 });

      const listener = new EventListener(httpClient, null, cfg, onLogs);
      await listener.start(); // checkpoint = 98n (100 - 2 margin)

      // Make next poll fail
      vi.mocked(httpClient.getBlockNumber).mockRejectedValueOnce(new Error('RPC timeout'));
      vi.mocked(httpClient.getBlock).mockRejectedValueOnce(new Error('RPC timeout'));

      await vi.advanceTimersByTimeAsync(3100);

      // Checkpoint should NOT advance on error
      expect(listener.checkpoint).toBe(98n);

      // Next tick should work normally
      vi.mocked(httpClient.getBlockNumber).mockResolvedValue(105n);
      vi.mocked(httpClient.getBlock).mockResolvedValue(makeBlockNumber(105n));
      vi.mocked(httpClient.getContractEvents).mockResolvedValue([]);

      await vi.advanceTimersByTimeAsync(3100);

      // Now checkpoint should advance (105 - 2 margin = 103)
      expect(listener.checkpoint).toBe(103n);

      listener.stop();
    });
  });

  describe('Replay', () => {
    it('L.9 — replayMissedEvents scans from lastCheckpoint to currentHead in chunks', async () => {
      const onLogs = vi.fn().mockResolvedValue(undefined);
      // Set current head far ahead to force multiple chunks (max 200 blocks per chunk)
      const httpClient = makeHttpClient({ blockNumber: 500n, events: [] });
      const cfg = makeConfig({ vaultDeployBlock: 50 });

      const listener = new EventListener(httpClient, null, cfg, onLogs);
      await listener.start();

      // Should have made multiple getContractEvents calls to cover 51..500
      // 450 blocks / 200 per chunk = 3 chunks minimum
      const calls = vi.mocked(httpClient.getContractEvents).mock.calls;
      expect(calls.length).toBeGreaterThanOrEqual(3);

      // Verify the first chunk starts from deploy block + 1
      expect(calls[0][0].fromBlock).toBe(51n);

      // Verify last chunk ends at or before 500n
      const lastCall = calls[calls.length - 1];
      expect(lastCall[0].toBlock).toBeLessThanOrEqual(500n);

      // Checkpoint should be at 500 - 2 margin = 498 after full replay
      expect(listener.checkpoint).toBe(498n);

      listener.stop();
    });
  });

  describe('Checkpoint persistence', () => {
    it('persists checkpoint to store after processing', async () => {
      const store = new InMemoryCheckpointStore();
      const onLogs = vi.fn().mockResolvedValue(undefined);
      const log1 = makeMockLog(75n);
      const httpClient = makeHttpClient({ blockNumber: 75n, events: [log1] });
      const cfg = makeConfig({ vaultDeployBlock: 50 });

      const listener = new EventListener(httpClient, null, cfg, onLogs, store);
      await listener.start();

      // Store should have the latest checkpoint
      const saved = await store.getLastProcessedBlock();
      expect(saved).toBe(75n);

      listener.stop();
    });

    it('loads checkpoint from store on startup', async () => {
      const store = new InMemoryCheckpointStore();
      await store.setLastProcessedBlock(80n);

      const onLogs = vi.fn().mockResolvedValue(undefined);
      const httpClient = makeHttpClient({ blockNumber: 80n, events: [] });
      const cfg = makeConfig({ vaultDeployBlock: 50 });

      const listener = new EventListener(httpClient, null, cfg, onLogs, store);
      await listener.start();

      // Should start from stored checkpoint, not deploy block
      expect(listener.checkpoint).toBe(80n);

      listener.stop();
    });
  });

  describe('Circuit breaker feeding', () => {
    it('repeated polling failures open the CB — next tick skips sweep', async () => {
      const onLogs = vi.fn().mockResolvedValue(undefined);
      const httpClient = makeHttpClient({ blockNumber: 100n, events: [] });
      const cfg = makeConfig({ vaultDeployBlock: 0 });

      const listener = new EventListener(httpClient, null, cfg, onLogs);
      await listener.start(); // starts polling from head=100n

      // Initial state: CLOSED
      const cbRef = (
        listener as unknown as {
          cbRef: ReturnType<typeof import('./effect-listener-resilience.js').getListenerCBState>;
        }
      ).cbRef;
      expect(getListenerCircuitState(cbRef).state).toBe('CLOSED');

      // Make all future RPC calls fail (triggers recordListenerFailure each tick)
      vi.mocked(httpClient.getBlockNumber).mockRejectedValue(new Error('RPC down'));
      vi.mocked(httpClient.getBlock).mockRejectedValue(new Error('RPC down'));

      // Advance past several poll intervals (failureThreshold=3, interval=3000ms)
      await vi.advanceTimersByTimeAsync(3100 * 4);

      // After 3+ failures, CB should no longer be CLOSED
      const state = getListenerCircuitState(cbRef);
      expect(state.state).not.toBe('CLOSED');

      listener.stop();
    });
  });
});
