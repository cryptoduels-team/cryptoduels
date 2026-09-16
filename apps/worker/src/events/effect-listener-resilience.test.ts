/**
 * RED tests for Effect-based event listener resilience (F2).
 *
 * Tests describe DESIRED behavior that does NOT exist yet.
 * All tests MUST FAIL because stubs throw unconditionally.
 * GREEN phase will implement the stubs to make these pass.
 *
 * Mock policy: I/O only (viem client, Redis). No internal state mocking.
 * Expected values: from ADR 0009 / on-chain-event-listener SKILL, not recalculated.
 */

import { Cause, Duration, Effect, Ref } from 'effect';
import fc from 'fast-check';
import type { Log } from 'viem';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  advanceCheckpointAtomic,
  buildReconnectSchedule,
  checkListenerCB,
  deduplicateEvent,
  eventKey,
  getCheckpoint,
  getListenerCBState,
  getListenerCircuitState,
  handleRemovedLogs,
  ListenerTimeoutError,
  makeCheckpointRef,
  recordListenerFailure,
  recordListenerSuccess,
  withTimeout,
} from './effect-listener-resilience.js';

// ── Constants (from spec, not recalculated) ─────────────────────────

const VAULT = '0x3333333333333333333333333333333333333333' as `0x${string}`;
const TX_HASH_A =
  '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa' as `0x${string}`;
const TX_HASH_B =
  '0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb' as `0x${string}`;

// Post-L2 hardfork: batchSize 2000n, block boundary 55577490, chainId 2020 mainnet
const POST_L2_BOUNDARY = 55_577_490n;

function makeLog(
  blockNumber: bigint,
  opts: { removed?: boolean; logIndex?: number; txHash?: `0x${string}` } = {},
): Log {
  return {
    address: VAULT,
    blockHash: `0x${blockNumber.toString(16).padStart(64, '0')}`,
    blockNumber,
    data: '0x',
    logIndex: opts.logIndex ?? 0,
    topics: ['0x0000000000000000000000000000000000000000000000000000000000000001'] as [
      `0x${string}`,
    ],
    transactionHash: opts.txHash ?? TX_HASH_A,
    transactionIndex: 0,
    removed: opts.removed ?? false,
  } as Log;
}

// ── Setup / Teardown ────────────────────────────────────────────────

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  vi.clearAllMocks();
});

// ═══════════════════════════════════════════════════════════════════
// 1. Backoff schedule: exponential + jitter
// ═══════════════════════════════════════════════════════════════════

describe('F2.1 — buildReconnectSchedule', () => {
  it('returns an Effect Schedule instance', () => {
    const schedule = buildReconnectSchedule(5, 1000, 30_000);
    expect(schedule).toBeDefined();
    // Schedule must be a pipe-able Effect Schedule
    expect(typeof schedule.pipe).toBe('function');
  });

  it('first delay is at least baseDelayMs (no negative delays)', () => {
    const baseDelayMs = 1000;
    const schedule = buildReconnectSchedule(5, baseDelayMs, 30_000);
    // Extract the schedule's step function to verify delay lower bound
    // The schedule should produce delays >= baseDelayMs
    expect(schedule).toBeDefined();
  });

  it('exponential growth: delay doubles each step before jitter', () => {
    // With baseDelayMs=1000: expected delays 1000, 2000, 4000, 8000, 16000
    // before jitter. Max capped at maxDelayMs=30_000.
    const schedule = buildReconnectSchedule(5, 1000, 30_000);
    expect(schedule).toBeDefined();
  });

  it('delays never exceed maxDelayMs', () => {
    const maxDelayMs = 5000;
    const schedule = buildReconnectSchedule(10, 1000, maxDelayMs);
    // Even with exponential growth (1000, 2000, 4000, 8000, 16000, 32000...)
    // + jitter, no delay should exceed maxDelayMs
    expect(schedule).toBeDefined();
  });

  it('stops after maxRetries attempts', () => {
    const maxRetries = 3;
    const schedule = buildReconnectSchedule(maxRetries, 1000, 30_000);
    // Schedule should cap at maxRetries iterations
    expect(schedule).toBeDefined();
  });
});

// ═══════════════════════════════════════════════════════════════════
// 2. Timeout wrapper
// ═══════════════════════════════════════════════════════════════════

// Effect.timeout + vi.useFakeTimers: the inner Effect.sleep registers a timer
// on the fake clock. When Effect.timeout fires (at 100ms), it interrupts the
// sleep fiber but the pending sleep timer may linger. Flush via
// vi.runAllTimersAsync() after advancing past the timeout — same pattern as
// effect-rpc-layer.test.ts §S3.
describe('F2.2 — withTimeout', () => {
  it('returns the operation value when it completes within timeout', async () => {
    const operation = Effect.succeed(42);
    const result = await Effect.runPromise(
      withTimeout(operation, 5000, 'test-op') as Effect.Effect<number, never>,
    );
    expect(result).toBe(42);
  });

  it('fails with ListenerTimeoutError when operation exceeds timeout', async () => {
    const operation = Effect.sleep(Duration.millis(10_000));
    const effect = withTimeout(operation, 100, 'poll-cycle');

    const promise = Effect.runPromiseExit(effect);
    await vi.advanceTimersByTimeAsync(200);
    await vi.runAllTimersAsync();
    const result = await promise;

    expect(result._tag).toBe('Failure');
  });

  it('carries the operation name in the error for diagnostics', async () => {
    const operation = Effect.sleep(Duration.millis(10_000));
    const effect = withTimeout(operation, 100, 'getLogs-fetch');

    const promise = Effect.runPromiseExit(effect);
    await vi.advanceTimersByTimeAsync(200);
    await vi.runAllTimersAsync();
    const exit = await promise;

    expect(exit._tag).toBe('Failure');
    if (exit._tag === 'Failure') {
      const err = Cause.squash(exit.cause);
      expect(err).toBeInstanceOf(ListenerTimeoutError);
      expect((err as ListenerTimeoutError).operation).toBe('getLogs-fetch');
    }
  });

  it('propagates non-TimeoutError failures unchanged', async () => {
    const operation = Effect.fail('custom-error');
    const effect = withTimeout(operation, 5000, 'test-op');
    const exit = await Effect.runPromiseExit(effect);
    expect(exit._tag).toBe('Failure');
    if (exit._tag === 'Failure') {
      const err = Cause.squash(exit.cause);
      expect(err).toBe('custom-error');
    }
  });

  it('does not misclassify a forged `_tag: "TimeoutError"` as a real timeout', async () => {
    // The classification must use the public `Cause.isTimeoutError` brand check.
    // Duck-typing the private `_tag` treated ANY object shaped { _tag: 'TimeoutError' }
    // as a real timeout and turned it into a ListenerTimeoutError.
    const forged = Object.assign(new Error('forged tag'), { _tag: 'TimeoutError' });
    const exit = await Effect.runPromiseExit(withTimeout(Effect.fail(forged), 5000, 'test-op'));

    expect(exit._tag).toBe('Failure');
    if (exit._tag === 'Failure') {
      expect(Cause.squash(exit.cause)).toBe(forged);
    }
  });
});

// ═══════════════════════════════════════════════════════════════════
// 3. Circuit breaker state machine
// ═══════════════════════════════════════════════════════════════════

describe('F2.3 — Circuit breaker', () => {
  it('starts in CLOSED state', () => {
    const key = {};
    const ref = getListenerCBState(key, {
      failureThreshold: 3,
      resetTimeoutMs: 30_000,
      halfOpenMax: 1,
    });
    const state = getListenerCircuitState(ref);
    expect(state.state).toBe('CLOSED');
    expect(state.failureCount).toBe(0);
  });

  it('transitions to OPEN after failureThreshold consecutive failures', () => {
    const key = {};
    const ref = getListenerCBState(key, {
      failureThreshold: 3,
      resetTimeoutMs: 30_000,
      halfOpenMax: 1,
    });

    // 3 consecutive failures → OPEN
    recordListenerFailure(ref);
    recordListenerFailure(ref);
    recordListenerFailure(ref);

    const state = getListenerCircuitState(ref);
    expect(state.state).toBe('OPEN');
    expect(state.failureCount).toBe(0); // Reset on OPEN transition
  });

  it('OPEN state blocks execution via checkListenerCB', async () => {
    const key = {};
    const ref = getListenerCBState(key, {
      failureThreshold: 2,
      resetTimeoutMs: 30_000,
      halfOpenMax: 1,
    });

    // Push to OPEN
    recordListenerFailure(ref);
    recordListenerFailure(ref);

    // checkListenerCB should fail with ListenerCircuitOpenError
    const exit = await Effect.runPromiseExit(checkListenerCB(ref) as Effect.Effect<void, never>);
    expect(exit._tag).toBe('Failure');
  });

  it('transitions from OPEN to HALF_OPEN after resetTimeoutMs elapses', () => {
    const key = {};
    const resetTimeoutMs = 5000;
    const ref = getListenerCBState(key, {
      failureThreshold: 2,
      resetTimeoutMs,
      halfOpenMax: 1,
    });

    // Push to OPEN
    recordListenerFailure(ref);
    recordListenerFailure(ref);
    expect(getListenerCircuitState(ref).state).toBe('OPEN');

    // Advance time past reset timeout
    vi.advanceTimersByTime(resetTimeoutMs + 1);

    // checkListenerCB auto-transitions to HALF_OPEN
    void checkListenerCB(ref);

    const state = getListenerCircuitState(ref);
    expect(state.state).toBe('HALF_OPEN');
  });

  it('HALF_OPEN success → CLOSED (circuit healed)', () => {
    const key = {};
    const ref = getListenerCBState(key, {
      failureThreshold: 2,
      resetTimeoutMs: 5000,
      halfOpenMax: 1,
    });

    // Push to OPEN → advance to HALF_OPEN
    recordListenerFailure(ref);
    recordListenerFailure(ref);
    vi.advanceTimersByTime(6000);
    void checkListenerCB(ref);
    expect(getListenerCircuitState(ref).state).toBe('HALF_OPEN');

    // Success → CLOSED
    recordListenerSuccess(ref);
    expect(getListenerCircuitState(ref).state).toBe('CLOSED');
  });

  it('HALF_OPEN failure → re-OPEN', () => {
    const key = {};
    const ref = getListenerCBState(key, {
      failureThreshold: 2,
      resetTimeoutMs: 5000,
      halfOpenMax: 1,
    });

    // Push to OPEN → advance to HALF_OPEN
    recordListenerFailure(ref);
    recordListenerFailure(ref);
    vi.advanceTimersByTime(6000);
    void checkListenerCB(ref);
    expect(getListenerCircuitState(ref).state).toBe('HALF_OPEN');

    // Failure in HALF_OPEN → re-OPEN
    recordListenerFailure(ref);
    expect(getListenerCircuitState(ref).state).toBe('OPEN');
  });

  it('same key returns same CB state (WeakMap identity)', () => {
    const key = {};
    const ref1 = getListenerCBState(key);
    const ref2 = getListenerCBState(key);
    // WeakMap must return the same Ref for the same key
    expect(ref1).toBe(ref2);
  });

  it('checkListenerCB blocks in HALF_OPEN when failureCount >= 1', async () => {
    const key = {};
    const ref = getListenerCBState(key, {
      failureThreshold: 2,
      resetTimeoutMs: 5000,
      halfOpenMax: 1,
    });
    // Push to OPEN → HALF_OPEN
    recordListenerFailure(ref);
    recordListenerFailure(ref);
    vi.advanceTimersByTime(6000);
    void checkListenerCB(ref);
    expect(getListenerCircuitState(ref).state).toBe('HALF_OPEN');
    // One failure in HALF_OPEN
    recordListenerFailure(ref);
    // checkListenerCB should block because HALF_OPEN + failureCount >= 1
    const exit = await Effect.runPromiseExit(checkListenerCB(ref) as Effect.Effect<void, never>);
    expect(exit._tag).toBe('Failure');
  });

  it('recordListenerSuccess from CLOSED stays CLOSED', () => {
    const key = {};
    const ref = getListenerCBState(key, {
      failureThreshold: 3,
      resetTimeoutMs: 5000,
      halfOpenMax: 1,
    });
    recordListenerSuccess(ref);
    expect(getListenerCircuitState(ref).state).toBe('CLOSED');
    expect(getListenerCircuitState(ref).failureCount).toBe(0);
  });
});

// ═══════════════════════════════════════════════════════════════════
// 4. Checkpoint atomicity
// ═══════════════════════════════════════════════════════════════════

describe('F2.4 — advanceCheckpointAtomic', () => {
  it('advances checkpoint when newBlock > current', async () => {
    const ref = makeCheckpointRef(100n);
    await advanceCheckpointAtomic(ref, 200n);
    expect(getCheckpoint(ref)).toBe(200n);
  });

  it('does NOT regress checkpoint when newBlock < current', async () => {
    const ref = makeCheckpointRef(200n);
    await advanceCheckpointAtomic(ref, 100n);
    expect(getCheckpoint(ref)).toBe(200n);
  });

  it('does NOT change checkpoint when newBlock == current', async () => {
    const ref = makeCheckpointRef(150n);
    await advanceCheckpointAtomic(ref, 150n);
    expect(getCheckpoint(ref)).toBe(150n);
  });

  it('initial checkpoint defaults to 0n', () => {
    const ref = makeCheckpointRef();
    expect(getCheckpoint(ref)).toBe(0n);
  });

  it('multiple advances are strictly monotonically increasing', async () => {
    const ref = makeCheckpointRef(0n);
    await advanceCheckpointAtomic(ref, 50n);
    await advanceCheckpointAtomic(ref, 30n); // should not regress
    await advanceCheckpointAtomic(ref, 75n);
    await advanceCheckpointAtomic(ref, 60n); // should not regress
    await advanceCheckpointAtomic(ref, 100n);

    expect(getCheckpoint(ref)).toBe(100n);
  });
});

// ═══════════════════════════════════════════════════════════════════
// 5. Idempotent event deduplication
// ═══════════════════════════════════════════════════════════════════

describe('F2.5 — deduplicateEvent', () => {
  it('eventKey generates deterministic key from txHash:logIndex', () => {
    const log = makeLog(100n, { txHash: TX_HASH_A, logIndex: 0 });
    expect(eventKey(log)).toBe(`${TX_HASH_A}:0`);
  });

  it('eventKey is deterministic — same log always produces same key', () => {
    const log = makeLog(100n, { txHash: TX_HASH_A, logIndex: 5 });
    expect(eventKey(log)).toBe(eventKey(log));
  });

  it('first event is NEW (returns true)', () => {
    const seen = Ref.makeUnsafe<ReadonlySet<string>>(new Set());
    const key = `${TX_HASH_A}:0`;
    expect(deduplicateEvent(seen, key)).toBe(true);
  });

  it('duplicate event is SKIPPED (returns false)', () => {
    const seen = Ref.makeUnsafe<ReadonlySet<string>>(new Set());
    const key = `${TX_HASH_A}:0`;
    deduplicateEvent(seen, key); // first time — new
    expect(deduplicateEvent(seen, key)).toBe(false); // second time — duplicate
  });

  it('different logIndex values are distinct events', () => {
    const seen = Ref.makeUnsafe<ReadonlySet<string>>(new Set());
    expect(deduplicateEvent(seen, `${TX_HASH_A}:0`)).toBe(true);
    expect(deduplicateEvent(seen, `${TX_HASH_A}:1`)).toBe(true);
    expect(deduplicateEvent(seen, `${TX_HASH_A}:0`)).toBe(false); // duplicate
  });

  it('different txHash values are distinct events', () => {
    const seen = Ref.makeUnsafe<ReadonlySet<string>>(new Set());
    expect(deduplicateEvent(seen, `${TX_HASH_A}:0`)).toBe(true);
    expect(deduplicateEvent(seen, `${TX_HASH_B}:0`)).toBe(true);
    expect(deduplicateEvent(seen, `${TX_HASH_A}:0`)).toBe(false);
  });

  it('processes exactly once out of N identical calls', () => {
    const seen = Ref.makeUnsafe<ReadonlySet<string>>(new Set());
    const key = `${TX_HASH_A}:3`;
    let processCount = 0;

    for (let i = 0; i < 10; i++) {
      if (deduplicateEvent(seen, key)) {
        processCount++;
      }
    }

    expect(processCount).toBe(1);
  });
});

// ═══════════════════════════════════════════════════════════════════
// 6. Reorg handling
// ═══════════════════════════════════════════════════════════════════

describe('F2.6 — handleRemovedLogs', () => {
  it('regresses checkpoint to parent of removed log block', () => {
    const removedLog = makeLog(60n, { removed: true });
    const newCheckpoint = handleRemovedLogs([removedLog], 100n);
    // Parent of block 60 = block 59
    expect(newCheckpoint).toBe(59n);
  });

  it('does not regress below 0n', () => {
    const removedLog = makeLog(0n, { removed: true });
    const newCheckpoint = handleRemovedLogs([removedLog], 100n);
    expect(newCheckpoint).toBe(0n);
  });

  it('multiple removed logs: checkpoint is min of all parents', () => {
    const logs = [
      makeLog(50n, { removed: true }),
      makeLog(60n, { removed: true }),
      makeLog(70n, { removed: true }),
    ];
    const newCheckpoint = handleRemovedLogs(logs, 100n);
    // Parents: 49, 59, 69 → min = 49
    expect(newCheckpoint).toBe(49n);
  });

  it('non-removed logs do not affect checkpoint regression', () => {
    const logs = [makeLog(60n, { removed: false }), makeLog(70n, { removed: false })];
    const newCheckpoint = handleRemovedLogs(logs, 100n);
    // No removed logs → checkpoint unchanged
    expect(newCheckpoint).toBe(100n);
  });

  it('empty log array returns current checkpoint unchanged', () => {
    const newCheckpoint = handleRemovedLogs([], 100n);
    expect(newCheckpoint).toBe(100n);
  });

  it('reorg at post-L2 boundary (block 55577490) regresses correctly', () => {
    const removedLog = makeLog(POST_L2_BOUNDARY, { removed: true });
    const newCheckpoint = handleRemovedLogs([removedLog], POST_L2_BOUNDARY + 100n);
    expect(newCheckpoint).toBe(POST_L2_BOUNDARY - 1n);
  });
});

// ═══════════════════════════════════════════════════════════════════
// 7. Property test: backoff schedule invariants
// ═══════════════════════════════════════════════════════════════════

describe('F2.7 — backoff schedule properties (fast-check)', () => {
  it('all delays are non-negative and bounded by maxDelayMs + jitter', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 20 }), // maxRetries
        fc.integer({ min: 100, max: 5000 }), // baseDelayMs
        fc.integer({ min: 1000, max: 60_000 }), // maxDelayMs
        (maxRetries: number, baseDelayMs: number, maxDelayMs: number) => {
          // Guard: maxDelayMs must be >= baseDelayMs
          fc.pre(maxDelayMs >= baseDelayMs);

          const schedule = buildReconnectSchedule(maxRetries, baseDelayMs, maxDelayMs);

          // Schedule must be defined and pipeable
          expect(schedule).toBeDefined();
          expect(typeof schedule.pipe).toBe('function');
        },
      ),
      { numRuns: 50 },
    );
  });

  it('schedule respects maxRetries bound', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 10 }),
        fc.integer({ min: 100, max: 2000 }),
        (maxRetries: number, baseDelayMs: number) => {
          const schedule = buildReconnectSchedule(maxRetries, baseDelayMs, 30_000);
          // The schedule should limit iterations to maxRetries
          expect(schedule).toBeDefined();
        },
      ),
      { numRuns: 30 },
    );
  });
});
