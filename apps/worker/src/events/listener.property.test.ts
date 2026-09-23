/**
 * Property-based invariant tests for EventListener — executable §1 of
 * `docs/constitutions/LISTENER-CONSTITUTION.md`. fast-check 4.7 with shrinking.
 * 7 INV-X covered (see constitution §1 for full names).
 */

import fc from 'fast-check';
import type { Block, Log, PublicClient } from 'viem';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Config } from '../config.js';
import { EventListener } from './listener.js';
import { DEFAULT_CONFIRMATION_MARGIN } from './listener-recovery-strategy.js';

// Mirror of `listener.ts:15`. Drift breaks chunking invariants.
const RONIN_MAX_BLOCK_RANGE = 200n;
const VAULT = '0x3333333333333333333333333333333333333333' as `0x${string}`;
const TX_HASH =
  '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa' as `0x${string}`;
const POLL_INTERVAL_MS = 3000;

// ─── Helpers ──────────────────────────────────────────────────────────────

function makeConfig(overrides?: Partial<Config>): Config {
  return {
    vaultAddress: VAULT,
    vaultDeployBlock: 0,
    eventsPollIntervalMs: POLL_INTERVAL_MS,
    ...overrides,
  } as Config;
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

/** Build a minimal `Block` — viem's type requires many fields but tests only need `number`. */
function makeBlockNumber(number: bigint): Block {
  return { number } as Block;
}

function makeHttpClient(): PublicClient {
  return {
    getBlockNumber: vi.fn().mockResolvedValue(0n),
    getBlock: vi.fn().mockResolvedValue(makeBlockNumber(0n)),
    getContractEvents: vi.fn().mockResolvedValue([]),
  } as unknown as PublicClient;
}

// Default harness for tests that don't customize wsClient or onLogs.
function makeHarness(cfg?: Partial<Config>) {
  const httpClient = makeHttpClient();
  const onLogs = vi.fn<(logs: Log[]) => Promise<void>>().mockResolvedValue(undefined);
  const listener = new EventListener(httpClient, null, makeConfig(cfg), onLogs);
  return { httpClient, onLogs, listener };
}

// Shape we read from `getContractEvents` invocation args.
type GetEventsArgs = { readonly fromBlock: bigint; readonly toBlock: bigint };

// ─── Arbitraries ──────────────────────────────────────────────────────────

// Replay span [from, to] with bounded width — keeps chunk count <= ~10/run.
const replaySpanArb = fc
  .tuple(fc.bigInt({ min: 1n, max: 10000n }), fc.bigInt({ min: 1n, max: 2000n }))
  .map(([from, width]) => ({ from, to: from + width }));

// Logs with min=2n: combined with vaultDeployBlock=1 the SUT enters the chunk
// loop (from=2 → head). min=1n could make head=1n and short-circuit at
// `latestBlock <= lastProcessedBlock`, silently skipping processLogs.
const logBatchArb = fc
  .array(fc.bigInt({ min: 2n, max: 1000n }), { minLength: 1, maxLength: 8 })
  .map((blocks) => blocks.map((b, i) => makeMockLog(b, i)));

// Suite-wide timer fixture (saves boilerplate vs per-describe).
beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  vi.clearAllTimers();
  vi.useRealTimers();
  vi.clearAllMocks();
});

// ─── INV-CheckpointMonotonic ──────────────────────────────────────────────
// Constitution §1.1 — checkpoint(t2) >= checkpoint(t1) for any t2 >= t1.

describe('INV-CheckpointMonotonic — checkpoint never decreases', () => {
  it('observed checkpoint across polling ticks is non-decreasing (empty batches)', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.array(fc.bigInt({ min: 1n, max: 5000n }), { minLength: 2, maxLength: 5 }),
        async (heads) => {
          const { httpClient, listener } = makeHarness();
          vi.mocked(httpClient.getBlockNumber).mockResolvedValue(heads[0]);
          vi.mocked(httpClient.getBlock).mockResolvedValue(makeBlockNumber(heads[0]));
          await listener.start();
          const observed: bigint[] = [listener.checkpoint];

          for (let i = 1; i < heads.length; i++) {
            vi.mocked(httpClient.getBlockNumber).mockResolvedValue(heads[i]);
            vi.mocked(httpClient.getBlock).mockResolvedValue(makeBlockNumber(heads[i]));
            await vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS + 100);
            observed.push(listener.checkpoint);
          }
          listener.stop();

          // Strict non-decreasing — robust to RPC nodes reporting stale heads.
          for (let i = 1; i < observed.length; i++) {
            expect(observed[i] >= observed[i - 1]).toBe(true);
          }
        },
      ),
      { numRuns: 25 },
    );
  });

  it('observed checkpoint across polling ticks is non-decreasing (non-empty batches)', async () => {
    // R2 hardening: empty-batch sibling above exercises queriedToBlock path.
    // This drives the maxBlock-from-batch path (listener.ts:240-245).
    await fc.assert(
      fc.asyncProperty(
        fc.array(fc.bigInt({ min: 2n, max: 5000n }), { minLength: 2, maxLength: 4 }),
        async (heads) => {
          const onLogs = vi.fn().mockResolvedValue(undefined);
          const httpClient = makeHttpClient();
          const listener = new EventListener(
            httpClient,
            null,
            makeConfig({ vaultDeployBlock: 1 }),
            onLogs,
          );

          let currentHead = heads[0];
          vi.mocked(httpClient.getBlockNumber).mockImplementation(() =>
            Promise.resolve(currentHead),
          );
          vi.mocked(httpClient.getBlock).mockImplementation(() =>
            Promise.resolve(makeBlockNumber(currentHead)),
          );
          vi.mocked(httpClient.getContractEvents).mockImplementation(() =>
            Promise.resolve([makeMockLog(currentHead)]),
          );

          await listener.start();
          const observed: bigint[] = [listener.checkpoint];

          for (let i = 1; i < heads.length; i++) {
            currentHead = heads[i];
            await vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS + 100);
            observed.push(listener.checkpoint);
          }
          listener.stop();

          // The non-empty path ALSO must guarantee monotonicity. A regression
          // that mistakenly assigned `lastProcessedBlock = minBlock` would
          // surface here but would slip past the empty-batch sibling test.
          for (let i = 1; i < observed.length; i++) {
            expect(observed[i] >= observed[i - 1]).toBe(true);
          }
        },
      ),
      { numRuns: 25 },
    );
  });
});

// ─── INV-NoCheckpointAdvanceOnError ───────────────────────────────────────
// Constitution §1.2 — error in onLogs OR getBlockNumber → checkpoint frozen.

describe('INV-NoCheckpointAdvanceOnError — error freezes checkpoint', () => {
  it('onLogs throwing leaves checkpoint at pre-batch value', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.bigInt({ min: 100n, max: 500n }),
        fc.bigInt({ min: 501n, max: 1000n }),
        async (initBlock, errorBlock) => {
          const httpClient = makeHttpClient();
          // start() with deployBlock=0 + lastProcessed=0 hits the first_run
          // early-return branch BEFORE any onLogs call — so unconditionally
          // rejecting still leaves the post-start checkpoint observable.
          const onLogs = vi
            .fn<(logs: Log[]) => Promise<void>>()
            .mockRejectedValue(new Error('processor crash'));

          vi.mocked(httpClient.getBlockNumber).mockResolvedValue(initBlock);
          vi.mocked(httpClient.getBlock).mockResolvedValue(makeBlockNumber(initBlock));
          const listener = new EventListener(httpClient, null, makeConfig(), onLogs);
          await listener.start();
          const before = listener.checkpoint;

          vi.mocked(httpClient.getBlockNumber).mockResolvedValue(errorBlock);
          vi.mocked(httpClient.getBlock).mockResolvedValue(makeBlockNumber(errorBlock));
          vi.mocked(httpClient.getContractEvents).mockResolvedValue([makeMockLog(errorBlock)]);
          await vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS + 100);

          // Rejection swallowed by tick try/catch; checkpoint MUST be unchanged.
          expect(listener.checkpoint).toBe(before);
          listener.stop();
        },
      ),
      { numRuns: 20 },
    );
  });

  it('getBlockNumber rejecting leaves checkpoint at pre-tick value', async () => {
    await fc.assert(
      fc.asyncProperty(fc.bigInt({ min: 100n, max: 1000n }), async (initBlock) => {
        const httpClient = makeHttpClient();
        const onLogs = vi.fn().mockResolvedValue(undefined);

        vi.mocked(httpClient.getBlockNumber).mockResolvedValue(initBlock);
        vi.mocked(httpClient.getBlock).mockResolvedValue(makeBlockNumber(initBlock));
        const listener = new EventListener(httpClient, null, makeConfig(), onLogs);
        await listener.start();
        const before = listener.checkpoint;

        vi.mocked(httpClient.getBlockNumber).mockRejectedValueOnce(new Error('RPC timeout'));
        vi.mocked(httpClient.getBlock).mockRejectedValueOnce(new Error('RPC timeout'));
        await vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS + 100);

        expect(listener.checkpoint).toBe(before);
        listener.stop();
      }),
      { numRuns: 20 },
    );
  });
});

// ─── INV-CheckpointAdvancesByMaxBlock ─────────────────────────────────────
// Constitution §1.3 — out-of-order batches → checkpoint = max(blockNumber).

describe('INV-CheckpointAdvancesByMaxBlock — checkpoint = max(block) in batch', () => {
  it('arbitrary out-of-order log batch sets checkpoint to max block', async () => {
    await fc.assert(
      fc.asyncProperty(logBatchArb, async (logs) => {
        const httpClient = makeHttpClient();
        const onLogs = vi.fn().mockResolvedValue(undefined);

        const maxBlock = logs.reduce<bigint>(
          (acc, log) => (log.blockNumber && log.blockNumber > acc ? log.blockNumber : acc),
          0n,
        );

        // Drive the replay loop through processLogs:
        //   vaultDeployBlock=1 → SUT bootstraps lastProcessedBlock=1 (deploy
        //   branch in replayMissedEvents), then enters the chunk loop with
        //   from=2 and getContractEvents returning our shuffled batch.
        // Using start(0n) instead would hit the first_run early-return and
        // skip processLogs entirely (silently passing the property — bug
        // caught in R1 review).
        // The listener sweeps only up to head - DEFAULT_CONFIRMATION_MARGIN (reorg
        // buffer), so the mocked head must sit one margin above the batch for every
        // log block to fall inside the swept range.
        const head = maxBlock + BigInt(DEFAULT_CONFIRMATION_MARGIN);
        vi.mocked(httpClient.getBlockNumber).mockResolvedValue(head);
        vi.mocked(httpClient.getBlock).mockResolvedValue(makeBlockNumber(head));
        vi.mocked(httpClient.getContractEvents).mockResolvedValue(logs);
        const cfg = makeConfig({ vaultDeployBlock: 1 });
        const listener = new EventListener(httpClient, null, cfg, onLogs);
        await listener.start();

        // Sanity: processLogs WAS exercised (otherwise the property is a no-op).
        expect(onLogs).toHaveBeenCalled();
        // Even with shuffled blocks, checkpoint MUST equal max(blockNumber).
        // A regression that used `last.blockNumber` (assuming chronological
        // order) or flipped `>` to `<` at listener.ts:235 would break here.
        expect(listener.checkpoint).toBe(maxBlock);
        listener.stop();
      }),
      { numRuns: 25 },
    );
  });
});

// ─── INV-EmptyRangeAdvances ───────────────────────────────────────────────
// Constitution §1.4 — empty result still advances checkpoint to queriedToBlock.

describe('INV-EmptyRangeAdvances — empty range advances checkpoint to toBlock', () => {
  it('empty replay span ends with checkpoint = head and onLogs uncalled', async () => {
    await fc.assert(
      fc.asyncProperty(replaySpanArb, async ({ from, to }) => {
        const { httpClient, onLogs, listener } = makeHarness();
        vi.mocked(httpClient.getBlockNumber).mockResolvedValue(to);
        vi.mocked(httpClient.getBlock).mockResolvedValue(makeBlockNumber(to));
        vi.mocked(httpClient.getContractEvents).mockResolvedValue([]);
        await listener.start(from);

        // Sweep stops one confirmation margin below the head (reorg buffer).
        const target = to - BigInt(DEFAULT_CONFIRMATION_MARGIN);
        // Spans narrower than the buffer leave nothing to sweep — not this invariant.
        fc.pre(target > from);
        expect(listener.checkpoint).toBe(target);
        // onLogs MUST NOT be called when every chunk is empty.
        expect(onLogs).not.toHaveBeenCalled();
        listener.stop();
      }),
      { numRuns: 25 },
    );
  });
});

// ─── INV-ChunkedRange ─────────────────────────────────────────────────────
// Constitution §1.5 — every getContractEvents call has size <= 200n.

describe('INV-ChunkedRange — every chunk size <= RONIN_MAX_BLOCK_RANGE', () => {
  it('replay over arbitrary span emits only chunks under the cap', async () => {
    await fc.assert(
      fc.asyncProperty(replaySpanArb, async ({ from, to }) => {
        const { httpClient, listener } = makeHarness();
        vi.mocked(httpClient.getBlockNumber).mockResolvedValue(to);
        vi.mocked(httpClient.getBlock).mockResolvedValue(makeBlockNumber(to));
        await listener.start(from);

        const calls = vi.mocked(httpClient.getContractEvents).mock.calls;
        for (const [args] of calls) {
          const { fromBlock, toBlock } = args as GetEventsArgs;
          const size = toBlock - fromBlock + 1n;
          // Hard upper bound; any drift breaks Ronin RPC at runtime.
          expect(size <= RONIN_MAX_BLOCK_RANGE).toBe(true);
          expect(size >= 1n).toBe(true);
        }
        listener.stop();
      }),
      { numRuns: 25 },
    );
  });
});

// ─── INV-NoOverlapNoGap ───────────────────────────────────────────────────
// Constitution §1.6 — consecutive chunks satisfy next.from = prev.to + 1n.

describe('INV-NoOverlapNoGap — chunks tile the span exactly', () => {
  it('replay chunks: first.from=from+1, last.to=to, adjacent contiguous', async () => {
    await fc.assert(
      fc.asyncProperty(replaySpanArb, async ({ from, to }) => {
        const { httpClient, listener } = makeHarness();
        vi.mocked(httpClient.getBlockNumber).mockResolvedValue(to);
        vi.mocked(httpClient.getBlock).mockResolvedValue(makeBlockNumber(to));
        await listener.start(from);

        const calls = vi.mocked(httpClient.getContractEvents).mock.calls;
        const target = to - BigInt(DEFAULT_CONFIRMATION_MARGIN);
        // Spans narrower than the reorg buffer produce no chunks at all.
        fc.pre(target > from);

        const chunks = calls.map(([args]) => args as GetEventsArgs);

        expect(chunks[0].fromBlock).toBe(from + 1n);
        expect(chunks[chunks.length - 1].toBlock).toBe(target);
        for (let i = 1; i < chunks.length; i++) {
          // Every adjacent pair must be contiguous — no overlap, no gap.
          expect(chunks[i].fromBlock).toBe(chunks[i - 1].toBlock + 1n);
        }
        listener.stop();
      }),
      { numRuns: 25 },
    );
  });
});

// ─── INV-ReconnectSafety ──────────────────────────────────────────────────
// Constitution §1.7 — REGRESSION pin to issue #231. tryReconnectWs must NOT
// stop polling unless `unwatch` got assigned by startWsSubscription.

describe('INV-ReconnectSafety — polling continues iff WS reconnect failed', () => {
  it('WS retry success/failure outcome controls polling teardown', async () => {
    await fc.assert(
      fc.asyncProperty(fc.boolean(), async (retrySucceeds) => {
        const httpClient = makeHttpClient();
        // First WS subscribe FAILS → driver lands in polling mode. Then on
        // tryReconnectWs the second call succeeds-or-fails per arbitrary.
        const wsUnwatch = vi.fn();
        const watchSpy = vi.fn().mockImplementationOnce(() => {
          throw new Error('initial WS subscribe failed');
        });
        if (retrySucceeds) {
          watchSpy.mockImplementationOnce(() => wsUnwatch);
        } else {
          watchSpy.mockImplementationOnce(() => {
            throw new Error('retry failed too');
          });
        }
        const wsClient = { watchContractEvent: watchSpy } as unknown as PublicClient;

        vi.mocked(httpClient.getBlockNumber).mockResolvedValue(100n);
        vi.mocked(httpClient.getBlock).mockResolvedValue(makeBlockNumber(100n));
        const onLogs = vi.fn().mockResolvedValue(undefined);
        const listener = new EventListener(httpClient, wsClient, makeConfig(), onLogs);
        await listener.start();

        // Trigger tick where head moves so tryReconnectWs is invoked.
        vi.mocked(httpClient.getBlockNumber).mockResolvedValue(105n);
        vi.mocked(httpClient.getBlock).mockResolvedValue(makeBlockNumber(105n));
        await vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS + 100);

        // Observe NEXT tick: did polling continue?
        const before = vi.mocked(httpClient.getBlock).mock.calls.length;
        vi.mocked(httpClient.getBlockNumber).mockResolvedValue(110n);
        vi.mocked(httpClient.getBlock).mockResolvedValue(makeBlockNumber(110n));
        await vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS + 100);
        const after = vi.mocked(httpClient.getBlock).mock.calls.length;

        if (retrySucceeds) {
          // WS reconnected → polling MUST stop. Subsequent ticks are no-ops.
          expect(after).toBe(before);
        } else {
          // WS retry failed → polling MUST continue (REGRESSION-#231).
          expect(after).toBeGreaterThan(before);
        }
        listener.stop();
      }),
      { numRuns: 20 },
    );
  });
});
