/**
 * Dedup eviction tests — the golden replay batch (989 events) never reaches
 * MAX_PROCESSED_EVENTS, so the eviction branch is dead code there (R2
 * pr-test-analyzer finding). These tests cross the threshold with synthetic
 * events and pin the eviction contract: insertion-order eviction, the set
 * halves, and evicted keys become reprocessable (the processor's
 * retry-by-design contract — evicted events may run their handlers again).
 */

import type { Log, PublicClient } from 'viem';
import { describe, expect, it, vi } from 'vitest';
import { VAULT } from '../__tests__/factories/constants.js';
import { DuelStateManager } from '../duels/state.js';
import type { TypedEventBus } from '../infra/event-bus.js';
import type { IMatchmakingQueue } from '../infra/interfaces.js';
import type { DeliveryManager } from '../ws/delivery-manager.js';
import type { SessionManager } from '../ws/sessions.js';
import { EventProcessor, MAX_PROCESSED_EVENTS } from './processor.js';

/** Minimal wiring: only the dedup set's observable behavior is under test. */
function makeProcessor(): { processor: EventProcessor } {
  const duelState = new DuelStateManager();
  const bus = { emit: vi.fn(), on: vi.fn(), off: vi.fn() } as unknown as TypedEventBus;
  const sessions = {
    notifyPlayer: vi.fn().mockReturnValue(true),
    notifyPlayers: vi.fn(),
    clearGameType: vi.fn(),
    markGameType: vi.fn(),
    get: vi.fn().mockReturnValue(undefined),
  } as unknown as SessionManager;
  const matchmaking = { clearDuel: vi.fn(async () => {}) } as unknown as IMatchmakingQueue;
  const deliveryManager = {
    trackCritical: vi.fn(),
    acknowledge: vi.fn(),
    clear: vi.fn(),
  } as unknown as DeliveryManager;
  const publicClient = {
    getTransactionReceipt: vi.fn().mockResolvedValue({ status: 'success' }),
  } as unknown as PublicClient;
  const processor = new EventProcessor(
    duelState,
    sessions,
    matchmaking,
    bus,
    publicClient,
    VAULT,
    deliveryManager,
  );
  return { processor };
}

/**
 * A log that fails decode (no topics): processLog adds its dedup key before
 * the decode attempt, so the set grows with every unique key even though the
 * event has no effects. Keys are unique per i (distinct txHash).
 */
function makeUniqueKeyedLog(i: number): Log {
  const txHash = `0x${(i + 1).toString(16).padStart(64, '0')}` as `0x${string}`;
  return {
    address: VAULT,
    blockHash: txHash,
    blockNumber: BigInt(1_000_000 + i),
    data: '0x',
    logIndex: 0,
    topics: [],
    transactionHash: txHash,
    transactionIndex: 0,
    removed: false,
  } as Log;
}

// White-box introspection matches repo test convention (bdd-helpers, handler-deps).
// If EventProcessor renames the internal field, these tests fail loudly here.
function dedupSetOf(processor: EventProcessor): Set<string> {
  const set = (processor as unknown as { processedEvents?: Set<string> }).processedEvents;
  if (!(set instanceof Set)) {
    throw new Error('EventProcessor internal shape changed — update dedupSetOf');
  }
  return set;
}

describe('EventProcessor dedup eviction', () => {
  it('crossing MAX_PROCESSED_EVENTS evicts oldest keys and keeps the set bounded', async () => {
    const { processor } = makeProcessor();
    const total = MAX_PROCESSED_EVENTS + 5;
    await processor.processLogs(Array.from({ length: total }, (_, i) => makeUniqueKeyedLog(i)));

    const setSize = dedupSetOf(processor).size;
    // After the first eviction the set halves (MAX/2); the remaining 5 adds
    // grow it back to MAX/2 + 5 — bounded either way, never back to total.
    expect(setSize).toBeLessThanOrEqual(MAX_PROCESSED_EVENTS / 2 + (total - MAX_PROCESSED_EVENTS));
    expect(setSize).toBeLessThan(total);
  });

  it('evicted keys become reprocessable — the retry-by-design contract holds', async () => {
    const { processor } = makeProcessor();
    const first = makeUniqueKeyedLog(0);
    const rest = Array.from({ length: MAX_PROCESSED_EVENTS + 5 }, (_, i) =>
      makeUniqueKeyedLog(i + 1),
    );
    await processor.processLogs([first, ...rest]);

    const set = dedupSetOf(processor);
    const firstKey = `${first.transactionHash}:0`;
    // Insertion-order eviction: the oldest key (the first event) is gone.
    expect(set.has(firstKey)).toBe(false);

    // Re-processing an evicted event re-adds its key — the event is
    // reprocessable exactly like a poll that redelivers it after a crash.
    const sizeBefore = set.size;
    await processor.processLogs([first]);
    expect(set.size).toBe(sizeBefore + 1);
  });
});
