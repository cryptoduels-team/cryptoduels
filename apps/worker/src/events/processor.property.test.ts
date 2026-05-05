/** Property-based invariants for EventProcessor — §1 of `docs/PROCESSOR-CONSTITUTION.md`. fast-check 4.7. 7 INV-X / 8 it(). */

import fc from 'fast-check';
import type { AbiEvent, AbiParameter, Log } from 'viem';
import { encodeAbiParameters, encodeEventTopics } from 'viem';
import { describe, expect, it, vi } from 'vitest';
import { DuelStateManager } from '../duels/state.js';
import type { TypedEventBus } from '../infra/event-bus.js';
import { logger } from '../logger.js';
import { MatchmakingQueue } from '../matchmaking/queue.js';
import { vaultAbi } from '../operator/abi.js';
import type { DeliveryManager } from '../ws/delivery-manager.js';
import type { SessionManager } from '../ws/sessions.js';
import { EventProcessor } from './processor.js';

// Mirror of `processor.ts:46`. Drift breaks cleanup invariant assertions.
const MAX_PROCESSED_EVENTS = 10_000;

const VAULT = '0x3333333333333333333333333333333333333333' as `0x${string}`;
const PLAYER = '0x1111111111111111111111111111111111111111' as `0x${string}`;

// ─── Helpers ──────────────────────────────────────────────────────────────

/** 32-byte hex from a numeric seed — collision-free txHash domain. */
function txHashFromSeed(n: number): `0x${string}` {
  return `0x${n.toString(16).padStart(64, '0')}` as `0x${string}`;
}

/** Decodable Deposited log (player + amount). bus.emit('BalanceChanged') is observable. */
function makeDepositedLog(txHash: `0x${string}`, logIndex: number): Log {
  const eventAbi = vaultAbi.find(
    (e) => e.type === 'event' && 'name' in e && e.name === 'Deposited',
  ) as AbiEvent | undefined;
  if (!eventAbi) throw new Error('vaultAbi missing Deposited event'); // R2 F-type-design M2
  const topics = encodeEventTopics({
    abi: vaultAbi,
    eventName: 'Deposited',
    args: { player: PLAYER },
  }) as [`0x${string}`, ...`0x${string}`[]];
  type IndexedAbiParam = AbiParameter & { indexed?: boolean };
  const nonIndexed = eventAbi.inputs.filter((i: IndexedAbiParam) => !i.indexed);
  const data =
    nonIndexed.length > 0
      ? encodeAbiParameters(
          nonIndexed as readonly AbiParameter[],
          nonIndexed.map(() => 1_000_000n),
        )
      : '0x';
  return {
    address: VAULT,
    blockHash: '0x0000000000000000000000000000000000000000000000000000000000000001',
    blockNumber: 100n,
    data,
    logIndex,
    topics,
    transactionHash: txHash,
    transactionIndex: 0,
    removed: false,
  } as Log;
}

/** Log with garbage topic — `decodeEventLog` throws → INV-DecodeFailureNoRetry path. */
function makeUndecodableLog(txHash: `0x${string}`, logIndex: number): Log {
  return {
    address: VAULT,
    blockHash: '0x0000000000000000000000000000000000000000000000000000000000000001',
    blockNumber: 100n,
    data: '0x',
    logIndex,
    topics: [
      '0xdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeef',
    ] as [`0x${string}`],
    transactionHash: txHash,
    transactionIndex: 0,
    removed: false,
  } as Log;
}

function makeSessions(): SessionManager {
  return {
    notifyPlayer: vi.fn().mockReturnValue(true),
    notifyPlayers: vi.fn(),
    get: vi.fn().mockReturnValue(undefined),
    register: vi.fn(),
    remove: vi.fn(),
    closeAll: vi.fn(),
    get onlineCount() {
      return 0;
    },
    values: vi.fn(),
    entries: vi.fn(),
  } as unknown as SessionManager;
}

function makeBus(): TypedEventBus {
  return { emit: vi.fn(), on: vi.fn(), off: vi.fn() } as unknown as TypedEventBus;
}

function makeDeliveryManager(): DeliveryManager {
  return {
    trackCritical: vi.fn(),
    acknowledge: vi.fn(),
    clear: vi.fn(),
    get pendingCount() {
      return 0;
    },
  } as unknown as DeliveryManager;
}

function makeProcessor(opts?: { bus?: TypedEventBus }) {
  const duelState = new DuelStateManager();
  const sessions = makeSessions();
  const matchmaking = new MatchmakingQueue();
  const bus = opts?.bus ?? makeBus();
  const deliveryManager = makeDeliveryManager();
  const processor = new EventProcessor(
    duelState,
    sessions,
    matchmaking,
    bus,
    undefined,
    undefined,
    deliveryManager,
  );
  return { processor, bus };
}

/** Count BalanceChanged emissions on the bus mock. */
function balanceChangedCalls(bus: TypedEventBus): unknown[][] {
  return vi.mocked(bus.emit).mock.calls.filter((c) => c[0] === 'BalanceChanged');
}

// ─── INV-DedupIdempotence — Constitution §1.1 ────────────────────────────
// Cross-coverage (R1 F3): single-log repetitions here cover the dedup HIT
// branch. A `txHash`-only regression escapes locally but is caught by
// INV-DedupKeyComposition (same tx, N distinct logIndex → N emissions).

describe('INV-DedupIdempotence — same (txHash, logIndex) handled once', () => {
  it('repeated processLogs with same log produces exactly one emission', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.integer({ min: 1, max: 1000 }),
        fc.integer({ min: 0, max: 10 }),
        fc.integer({ min: 2, max: 5 }),
        async (txSeed, logIdx, repetitions) => {
          const { processor, bus } = makeProcessor();
          const log = makeDepositedLog(txHashFromSeed(txSeed), logIdx);
          for (let i = 0; i < repetitions; i++) {
            await processor.processLogs([log]);
          }
          // Sanity: handler ran (dedup observed, not vacuously satisfied).
          expect(vi.mocked(bus.emit)).toHaveBeenCalled();
          // Invariant: exactly one BalanceChanged for the unique key.
          expect(balanceChangedCalls(bus).length).toBe(1);
        },
      ),
      { numRuns: 25 },
    );
  });
});

// ─── INV-DedupKeyComposition — Constitution §1.2 ─────────────────────────
describe('INV-DedupKeyComposition — distinct (tx, idx) keys not collapsed', () => {
  it('same txHash with N distinct logIndices produces N emissions', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.integer({ min: 1, max: 1000 }),
        fc.uniqueArray(fc.integer({ min: 0, max: 20 }), {
          minLength: 2,
          maxLength: 6,
        }),
        async (txSeed, logIndices) => {
          const { processor, bus } = makeProcessor();
          const txHash = txHashFromSeed(txSeed);
          const logs = logIndices.map((idx) => makeDepositedLog(txHash, idx));
          await processor.processLogs(logs);
          const calls = balanceChangedCalls(bus);
          // Sanity: emissions observed (handler exercised).
          expect(calls.length).toBeGreaterThanOrEqual(1);
          // Invariant: one emission per (tx, idx). `txHash`-only regression
          // compresses to 1 emit and fails strict equality.
          expect(calls.length).toBe(logIndices.length);
        },
      ),
      { numRuns: 25 },
    );
  });
});

// ─── INV-OrderingPreserved — Constitution §1.3 ───────────────────────────
describe('INV-OrderingPreserved — sequential dispatch in input order', () => {
  it('handler invocation order matches log input array order', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.uniqueArray(fc.integer({ min: 1, max: 1000 }), {
          minLength: 2,
          maxLength: 8,
        }),
        async (txSeeds) => {
          const { processor, bus } = makeProcessor();
          const logs = txSeeds.map((seed, i) =>
            makeDepositedLog(txHashFromSeed(seed), i),
          );
          await processor.processLogs(logs);
          const emittedOrder = balanceChangedCalls(bus).map(
            (c) => (c[1] as { txHash: string }).txHash,
          );
          // Sanity: every input log emitted (no swallowed handler).
          expect(emittedOrder.length).toBe(logs.length);
          // Invariant: order preserved. Promise.all regression scrambles tx.
          for (let i = 0; i < logs.length; i++) {
            expect(emittedOrder[i]).toBe(logs[i].transactionHash);
          }
        },
      ),
      { numRuns: 25 },
    );
  });
});

// ─── INV-IsolatedFailures — Constitution §1.4 ────────────────────────────
describe('INV-IsolatedFailures — per-log try/catch, peers unaffected', () => {
  it('one log throwing leaves preceding and following logs attempted', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.uniqueArray(fc.integer({ min: 1, max: 1000 }), {
          minLength: 3,
          maxLength: 6,
        }),
        fc.integer({ min: 0, max: 5 }),
        async (txSeeds, failIdxRaw) => {
          const failingIdx = failIdxRaw % txSeeds.length;
          const failingTxHash = txHashFromSeed(txSeeds[failingIdx]);
          const bus = makeBus();
          vi.mocked(bus.emit).mockImplementation((_event, payload) => {
            const tx = (payload as { txHash?: string }).txHash;
            if (tx === failingTxHash) throw new Error('handler crash');
          });
          const { processor } = makeProcessor({ bus });
          const logs = txSeeds.map((seed, i) =>
            makeDepositedLog(txHashFromSeed(seed), i),
          );
          await processor.processLogs(logs);
          const calls = balanceChangedCalls(bus);
          const emittedTxHashes = calls.map(
            (c) => (c[1] as { txHash: string }).txHash,
          );
          // Sanity (R1 F2): every log's tx in attempted set. A weak `>= 2`
          // would silently pass a fail-fast regression when failingIdx >= 1.
          for (let i = 0; i < logs.length; i++) {
            expect(emittedTxHashes).toContain(logs[i].transactionHash);
          }
          // Invariant: every emit ATTEMPTED (mock.calls records pre-throw).
          // Break-on-error regression → calls.length=failingIdx+1.
          expect(calls.length).toBe(logs.length);
        },
      ),
      { numRuns: 25 },
    );
  });
});

// ─── INV-RetryOnError — Constitution §1.5 ────────────────────────────────
describe('INV-RetryOnError — handler throw evicts key for next-tick retry', () => {
  it('after throw, second processLogs call re-invokes handler', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.integer({ min: 1, max: 1000 }),
        fc.integer({ min: 0, max: 7 }),
        async (txSeed, logIdx) => {
          const txHash = txHashFromSeed(txSeed);
          const bus = makeBus();
          let throwOnce = true;
          vi.mocked(bus.emit).mockImplementation(() => {
            if (throwOnce) {
              throwOnce = false;
              throw new Error('transient');
            }
          });
          const { processor } = makeProcessor({ bus });
          const log = makeDepositedLog(txHash, logIdx);
          await processor.processLogs([log]); // 1st: throws → key evicted
          await processor.processLogs([log]); // 2nd: must retry
          const callCount = balanceChangedCalls(bus).length;
          // Sanity: 1st call happened (handler observed).
          expect(callCount).toBeGreaterThanOrEqual(1);
          // Invariant: retry occurred. Key-not-evicted regression → count=1.
          expect(callCount).toBe(2);
        },
      ),
      { numRuns: 25 },
    );
  });
});

// ─── INV-DecodeFailureNoRetry — Constitution §1.6 ────────────────────────
describe('INV-DecodeFailureNoRetry — undecodable log warns once, key retained', () => {
  it('repeated processLogs with same undecodable log warns exactly once', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.integer({ min: 1, max: 1000 }),
        fc.integer({ min: 0, max: 7 }),
        fc.integer({ min: 2, max: 5 }),
        async (txSeed, logIdx, repetitions) => {
          const warnSpy = vi.spyOn(logger, 'warn').mockImplementation(() => {});
          try {
            const { processor } = makeProcessor();
            const log = makeUndecodableLog(txHashFromSeed(txSeed), logIdx);
            for (let i = 0; i < repetitions; i++) {
              await processor.processLogs([log]);
            }
            const decodeWarns = warnSpy.mock.calls.filter(
              (c) => c[0] === 'events:decode_failed',
            );
            // Sanity: decode-failure path exercised.
            expect(decodeWarns.length).toBeGreaterThanOrEqual(1);
            // Invariant: ONE warn after N retries. Key-evicted regression
            // would re-warn on each call.
            expect(decodeWarns.length).toBe(1);
          } finally {
            warnSpy.mockRestore();
          }
        },
      ),
      { numRuns: 20 },
    );
  });
});

// ─── INV-CleanupBound — Constitution §1.7 ────────────────────────────────
describe('INV-CleanupBound — dedup set bounded, oldest evicted on overflow', () => {
  it('below MAX: every distinct log handled exactly once (no spurious cleanup)', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.uniqueArray(
          fc.tuple(fc.integer({ min: 1, max: 100000 }), fc.integer({ min: 0, max: 50 })),
          {
            minLength: 10,
            maxLength: 50,
            selector: ([t, l]) => `${t}:${l}`,
          },
        ),
        async (txLogPairs) => {
          const { processor, bus } = makeProcessor();
          const logs = txLogPairs.map(([txSeed, logIdx]) =>
            makeDepositedLog(txHashFromSeed(txSeed), logIdx),
          );
          await processor.processLogs(logs);
          // Sanity + Invariant: with N << MAX (≤50 vs 10000), no cleanup
          // runs, so every distinct log emits exactly once.
          expect(balanceChangedCalls(bus).length).toBe(logs.length);
        },
      ),
      { numRuns: 20 },
    );
  });

  it('above MAX: cleanup evicts oldest, retains newest — re-process behavior', async () => {
    // Deterministic (numRuns=1 implicit): 10100-log shape varies cheaply.
    const warnSpy = vi.spyOn(logger, 'warn').mockImplementation(() => {});
    try {
      const { processor } = makeProcessor();
      const total = MAX_PROCESSED_EVENTS + 100;
      const logs: Log[] = [];
      for (let i = 0; i < total; i++) {
        logs.push(makeUndecodableLog(txHashFromSeed(i + 1), i % 256));
      }
      await processor.processLogs(logs);
      // First batch: each distinct log warned once.
      expect(
        warnSpy.mock.calls.filter((c) => c[0] === 'events:decode_failed').length,
      ).toBe(total);

      // Re-process FIRST log: cleanup (triggered at size > MAX, i.e. on
      // 10001st insert) evicted oldest MAX/2+1 entries. First log gone.
      warnSpy.mockClear();
      await processor.processLogs([logs[0]]);
      expect(
        warnSpy.mock.calls.filter((c) => c[0] === 'events:decode_failed').length,
      ).toBe(1);

      // Re-process the LAST log. Still in the (post-cleanup) set. Dedup skip.
      warnSpy.mockClear();
      await processor.processLogs([logs[total - 1]]);
      expect(
        warnSpy.mock.calls.filter((c) => c[0] === 'events:decode_failed').length,
      ).toBe(0);
      // R2 F-silent-failure M1: probe a middle position. After cleanup at iter
      // 10001 (size 10001 → delete 5001 oldest → size 5000), entries [5001..]
      // survived. Re-process logs[8000] (well within survivors): dedup skip.
      warnSpy.mockClear();
      await processor.processLogs([logs[8000]]);
      expect(
        warnSpy.mock.calls.filter((c) => c[0] === 'events:decode_failed').length,
      ).toBe(0);
    } finally {
      warnSpy.mockRestore();
    }
  });
});
