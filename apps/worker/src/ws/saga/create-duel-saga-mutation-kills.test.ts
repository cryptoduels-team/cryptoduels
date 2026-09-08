/**
 * Create Duel Saga — mutation kill tests (MK-1 to MK-14).
 *
 * These tests are designed to KILL specific surviving mutations identified
 * by Stryker baseline. Each test header documents the target line + mutation.
 */

import { describe, expect, it, vi } from 'vitest';
import { COIN_FLIP, PLAYER_1, PLAYER_2, TIER_1 } from '../../__tests__/factories/constants.js';
import { DuelTxHashError } from '../../duels/creator.js';
import { MatchmakingQueue } from '../../matchmaking/queue.js';
import type { HandlerDeps } from '../handlers.js';
import { createDuelSaga, resetDuelCircuitBreaker } from './create-duel-saga.js';
import { makeDeps, makeMatch } from './create-duel-saga-test-helpers.js';

describe('createDuelSaga — Mutation kills', () => {
  /**
   * MK-1 — L229 LogicalOperator (`r1.success || r2.success` -> `&&`).
   * If only one player succeeds in the requeue, the bot reschedule must
   * STILL fire so the surviving player gets matched. Mutation to `&&`
   * skips the callback when only one succeeds — money-related: a player
   * stuck in queue with no opponent.
   */
  it('MK-1 — partial requeue (only p1 succeeds) STILL triggers onCompensationRequeue', async () => {
    resetDuelCircuitBreaker();
    const queue = new MatchmakingQueue();
    const onCompensationRequeue = vi.fn();
    const deps = makeDeps({
      matchmaking: queue,
      onCompensationRequeue,
    } as unknown as Partial<HandlerDeps>);

    // Mock addPlayer to: succeed for p1, fail for p2
    const realAddPlayer = queue.addPlayer.bind(queue);
    let calls = 0;
    queue.addPlayer = vi.fn(async (addr, tier, game) => {
      calls++;
      if (calls === 1) return realAddPlayer(addr, tier, game); // p1 success
      return {
        success: false as const,
        errorCode: 'ALREADY_IN_QUEUE' as const,
        errorMessage: 'fake fail',
      };
    });

    vi.mocked(deps.duelCreator.createDuel).mockRejectedValue(new Error('boom'));

    await createDuelSaga(makeMatch(), COIN_FLIP, TIER_1, deps);

    // onCompensationRequeue MUST be called even though only p1 was requeued.
    // If the LogicalOperator mutation (|| -> &&) survived, this fails.
    expect(onCompensationRequeue).toHaveBeenCalledWith(TIER_1, COIN_FLIP);
  });

  /**
   * MK-2 — L231 OptionalChaining (`deps.onCompensationRequeue?.(...)` -> non-optional call).
   * If callback is missing, mutation crashes. Must tolerate undefined deps field.
   */
  it('MK-2 — compensation path tolerates absent onCompensationRequeue callback', async () => {
    resetDuelCircuitBreaker();
    const deps = makeDeps(); // no onCompensationRequeue
    vi.mocked(deps.duelCreator.createDuel).mockRejectedValue(new Error('boom'));

    // Must NOT throw — the optional chaining guard must hold.
    await expect(createDuelSaga(makeMatch(), COIN_FLIP, TIER_1, deps)).resolves.toBeUndefined();
  });

  /**
   * MK-3 — L257 UnaryOperator (`nonce: -1` -> `nonce: +1`).
   * The wideLogger entry uses -1 as the "nonce unknown" sentinel. Mutation
   * to +1 would produce false telemetry implying a real nonce was used.
   */
  it('MK-3 — wideLogger.operatorTx invoked with nonce: -1 sentinel exactly', async () => {
    resetDuelCircuitBreaker();
    const deps = makeDeps();
    vi.mocked(deps.duelCreator.createDuel).mockRejectedValue(new Error('boom'));

    const wideLoggerMod = await import('../../infra/wide-logger.js');
    const operatorTxSpy = vi.spyOn(wideLoggerMod.wideLogger, 'operatorTx');

    await createDuelSaga(makeMatch(), COIN_FLIP, TIER_1, deps);

    // The compensate path emits a wideLog entry with the sentinel.
    const compensateCalls = operatorTxSpy.mock.calls.filter((c) =>
      (c[0] as { txId?: string }).txId?.startsWith('saga:compensate'),
    );
    expect(compensateCalls.length).toBeGreaterThan(0);
    expect(compensateCalls[0][0]).toMatchObject({ nonce: -1, success: false });
    operatorTxSpy.mockRestore();
  });

  /**
   * MK-4 — L266 EqualityOperator (`errors.length > 0` boundary).
   * Conditional log only fires when errors accumulated. Mutation flips
   * the boundary, producing spurious logs (or missing them).
   */
  it('MK-4 — partial_failure log fires ONLY when errors array is non-empty', async () => {
    resetDuelCircuitBreaker();
    // Path A: full happy compensation — no errors pushed.
    const depsA = makeDeps();
    vi.mocked(depsA.duelCreator.createDuel).mockRejectedValue(new Error('boom'));

    const loggerMod = await import('../../logger.js');
    const errorSpy = vi.spyOn(loggerMod.logger, 'error');

    await createDuelSaga(makeMatch(), COIN_FLIP, TIER_1, depsA);

    const partialFailureCalls = errorSpy.mock.calls.filter(
      (c) => c[0] === 'saga:compensate:partial_failure',
    );
    // Happy compensation: no errors → no partial_failure log
    expect(partialFailureCalls.length).toBe(0);
    errorSpy.mockRestore();
  });

  /**
   * MK-5 — L165 OptionalChaining `resolveTimeout?.()`. Mutation removes
   * the optional check; if resolveTimeout is somehow undefined, the call
   * would throw. Verify happy path completes without error.
   */
  it('MK-5 — happy path resolves timeout cleanly (resolveTimeout invoked)', async () => {
    resetDuelCircuitBreaker();
    const deps = makeDeps();
    // Default duelCreator.createDuel resolves immediately with undefined
    // (see makeDeps). Saga reaches the success branch and calls
    // resolveTimeout?.(). Without throw, the test passes.
    await expect(createDuelSaga(makeMatch(), COIN_FLIP, TIER_1, deps)).resolves.toBeUndefined();

    // Critical observable: createDuel was actually invoked (not short-circuited)
    expect(deps.duelCreator.createDuel).toHaveBeenCalled();
  });

  /**
   * MK-6 — L215/L216 BooleanLiteral on initial r1/r2 success flags.
   * Initial values are `{ success: false }`. If addPlayer THROWS for
   * BOTH players, those defaults persist, and onCompensationRequeue
   * MUST NOT fire (since r1.success || r2.success is false).
   */
  it('MK-6 — when both addPlayer attempts throw, onCompensationRequeue is NOT called', async () => {
    resetDuelCircuitBreaker();
    const queue = new MatchmakingQueue();
    const onCompensationRequeue = vi.fn();
    const deps = makeDeps({
      matchmaking: queue,
      onCompensationRequeue,
    } as unknown as Partial<HandlerDeps>);

    // Mock addPlayer to ALWAYS throw — both r1 and r2 stay { success: false }
    queue.addPlayer = vi.fn(async () => {
      throw new Error('storage failed');
    });

    vi.mocked(deps.duelCreator.createDuel).mockRejectedValue(new Error('boom'));

    await createDuelSaga(makeMatch(), COIN_FLIP, TIER_1, deps);

    // Neither r1 nor r2 succeeded → callback must NOT fire
    expect(onCompensationRequeue).not.toHaveBeenCalled();
  });

  /**
   * MK-7 — L206/L210 BlockStatement + ConditionalExpression on the
   * `if (!p1Cleared)` guards. Each clearDuelWithRetry returning false
   * must push exactly one error entry. Mutation to `if (true)` would
   * always push, mutation to BlockStatement {} skips push.
   *
   * Test: monkey-patch the matchmaking.clearDuel to throw repeatedly,
   * exhausting retries → both p1Cleared and p2Cleared become false.
   */
  it('MK-7 — clearDuelWithRetry exhausted for both players pushes errors[]', async () => {
    resetDuelCircuitBreaker();
    const queue = new MatchmakingQueue();
    const deps = makeDeps({ matchmaking: queue });

    // Force clearDuel to throw every time → exhaust retries (3 attempts)
    queue.clearDuel = vi.fn(async () => {
      throw new Error('redis down');
    });

    vi.mocked(deps.duelCreator.createDuel).mockRejectedValue(new Error('boom'));

    const loggerMod = await import('../../logger.js');
    const errorSpy = vi.spyOn(loggerMod.logger, 'error');

    await createDuelSaga(makeMatch(), COIN_FLIP, TIER_1, deps);

    // partial_failure log MUST fire because errors[] is non-empty after
    // both clearDuelWithRetry calls returned false (and pushed errors).
    const partialFailureCalls = errorSpy.mock.calls.filter(
      (c) => c[0] === 'saga:compensate:partial_failure',
    );
    expect(partialFailureCalls.length).toBe(1);
    const payload = partialFailureCalls[0][1] as { errors?: Array<{ step: string }> } | undefined;
    // Both clearDuel:p1 and clearDuel:p2 must be in errors[]
    const steps = payload?.errors?.map((e) => e.step) ?? [];
    expect(steps).toContain('clearDuel:p1');
    expect(steps).toContain('clearDuel:p2');
    errorSpy.mockRestore();
  });

  /**
   * MK-8 — L69 ConditionalExpression on `errorMsg` instanceof Error check.
   * Verify both branches: real Error → message field; non-Error → String().
   */
  it('MK-8 — errorMsg dispatches to message vs String() based on type', async () => {
    resetDuelCircuitBreaker();
    // Path A: throw a real Error — message field used
    const depsA = makeDeps();
    vi.mocked(depsA.duelCreator.createDuel).mockRejectedValue(new Error('CONCRETE_MESSAGE'));

    const loggerMod = await import('../../logger.js');
    const errorSpy = vi.spyOn(loggerMod.logger, 'error');

    await createDuelSaga(makeMatch(), COIN_FLIP, TIER_1, depsA);

    const failureLog = errorSpy.mock.calls.find((c) => c[0] === 'saga:duel:failed');
    expect(failureLog).toBeDefined();
    expect((failureLog?.[1] as { error?: string })?.error).toBe('CONCRETE_MESSAGE');

    errorSpy.mockClear();

    // Path B: throw a string — String() coerce
    resetDuelCircuitBreaker();
    const depsB = makeDeps();
    vi.mocked(depsB.duelCreator.createDuel).mockRejectedValue('STRING_VALUE');

    await createDuelSaga(makeMatch(), COIN_FLIP, TIER_1, depsB);

    const failureLog2 = errorSpy.mock.calls.find((c) => c[0] === 'saga:duel:failed');
    expect(failureLog2).toBeDefined();
    expect((failureLog2?.[1] as { error?: string })?.error).toBe('STRING_VALUE');

    errorSpy.mockRestore();
  });

  // ─── Stryker campaign round: create-duel-saga.ts survivors (54.14% baseline) ───

  /**
   * MK-9 — L126 ConditionalExpression `ctx.txHash && deps.onReceiptSuccess`
   * → "true", and its LogicalOperator → "||". Mutants invoke the fast-path
   * callback even when no tx was submitted (call with undefined hash).
   */
  it('MK-9 — onReceiptSuccess fast path is NOT invoked when txHash is undefined', async () => {
    resetDuelCircuitBreaker();
    const onReceiptSuccess = vi.fn();
    const deps = makeDeps({ onReceiptSuccess } as unknown as Partial<HandlerDeps>);
    // createDuel resolves undefined → ctx.txHash undefined

    await createDuelSaga(makeMatch(), COIN_FLIP, TIER_1, deps);

    expect(onReceiptSuccess).not.toHaveBeenCalled();
  });

  /**
   * MK-10 — L152 ConditionalExpression `!txHash || !deps.receiptCheck`
   * → "false", LogicalOperator → "&&", and the L152:45 BooleanLiteral
   * `return false` → "true". All three mutants turn "no receipt checker
   * wired" into a trust-chain skip — compensation MUST still run.
   */
  it('MK-10 — compensation runs when txHash exists but receiptCheck is not wired', async () => {
    resetDuelCircuitBreaker();
    const deps = makeDeps(); // no receiptCheck dep
    vi.mocked(deps.duelCreator.createDuel).mockRejectedValue(
      new DuelTxHashError('0xdead', { cause: new Error('RPC timeout') }),
    );

    await createDuelSaga(makeMatch(), COIN_FLIP, TIER_1, deps);

    const cancelled = vi
      .mocked(deps.sessions.notifyPlayers)
      .mock.calls.filter((c) => (c[1] as { type?: string })?.type === 'duel:cancelled');
    expect(cancelled.length).toBe(1);
  });

  /**
   * MK-11 — L160 OptionalChaining `result?.status === 'success'` →
   * `result.status === ...`. A null receipt (checker cannot decide) must
   * fall through to compensation, not crash into the trust-chain catch.
   */
  it('MK-11 — null receipt result compensates instead of trusting the chain', async () => {
    resetDuelCircuitBreaker();
    const deps = makeDeps({
      receiptCheck: vi.fn(async () => null),
    } as unknown as Partial<HandlerDeps>);
    vi.mocked(deps.duelCreator.createDuel).mockRejectedValue(
      new DuelTxHashError('0xunknown', { cause: new Error('RPC timeout') }),
    );

    await createDuelSaga(makeMatch(), COIN_FLIP, TIER_1, deps);

    const cancelled = vi
      .mocked(deps.sessions.notifyPlayers)
      .mock.calls.filter((c) => (c[1] as { type?: string })?.type === 'duel:cancelled');
    expect(cancelled.length).toBe(1);
  });

  /**
   * MK-12 — L181 BlockStatement of the receiptCheck-failure try → "{}".
   * The trust-chain skip must still escalate for BOTH players so operators
   * can reconcile stuck duels; emptying the block silences both events.
   */
  it('MK-12 — receipt-check RPC failure escalates CompensationEscalation for both players', async () => {
    resetDuelCircuitBreaker();
    const bus = { emit: vi.fn() };
    const deps = makeDeps({
      bus,
      receiptCheck: vi.fn(async () => {
        throw new Error('RPC unreachable');
      }),
    } as unknown as Partial<HandlerDeps>);
    vi.mocked(deps.duelCreator.createDuel).mockRejectedValue(
      new DuelTxHashError('0xrpc', { cause: new Error('RPC timeout') }),
    );

    await createDuelSaga(makeMatch(), COIN_FLIP, TIER_1, deps);

    const trustChainEscalations = bus.emit.mock.calls.filter(
      (c) =>
        c[0] === 'CompensationEscalation' &&
        (c[1] as { step?: string })?.step === 'createDuel_receipt_unavailable',
    );
    expect(trustChainEscalations.length).toBe(2);
    const players = trustChainEscalations.map((c) => (c[1] as { player?: string }).player);
    expect(players).toContain(PLAYER_1);
    expect(players).toContain(PLAYER_2);
  });

  /**
   * MK-13 — L357 guard `p1Cleared && p2Cleared && !escalated && ctx.error`
   * (three ConditionalExpression → "true" variants and three
   * LogicalOperator variants). When one player's clearDuel exhausted its
   * retries, the catch-all must NOT emit the root-error escalation —
   * clearDuelWithRetry already escalated that player, and the pair failed.
   */
  it('MK-13 — catch-all escalation is suppressed when a player clear did not succeed', async () => {
    resetDuelCircuitBreaker();
    const bus = { emit: vi.fn() };
    const deps = makeDeps({ bus } as unknown as Partial<HandlerDeps>);
    vi.mocked(deps.duelCreator.createDuel).mockRejectedValue(new Error('boom'));
    vi.spyOn(deps.matchmaking, 'clearDuel').mockImplementation(async (address) => {
      if (address === PLAYER_1) throw new Error('redis down');
    });

    await createDuelSaga(makeMatch(), COIN_FLIP, TIER_1, deps);

    const steps = bus.emit.mock.calls
      .filter((c) => c[0] === 'CompensationEscalation')
      .map((c) => (c[1] as { step?: string }).step);
    expect(steps).toContain('clearDuel'); // per-player escalation fired
    expect(steps.filter((s) => s === 'createDuel_failed')).toHaveLength(0); // catch-all did not
  });

  /**
   * MK-14 — L361/L366 LogicalOperator `ctx.error ?? 'unknown'` →
   * `ctx.error && 'unknown'`. The guard proves ctx.error is set, so the
   * emitted payload must carry the ROOT error — never the 'unknown'
   * fallback. Also pins the positive branch of the L357 catch-all guard.
   */
  it('MK-14 — catch-all escalation payload carries the root error message', async () => {
    resetDuelCircuitBreaker();
    const bus = { emit: vi.fn() };
    const deps = makeDeps({ bus } as unknown as Partial<HandlerDeps>);
    vi.mocked(deps.duelCreator.createDuel).mockRejectedValue(new Error('BOOM_MSG'));

    await createDuelSaga(makeMatch(), COIN_FLIP, TIER_1, deps);

    const catchAll = bus.emit.mock.calls.filter(
      (c) =>
        c[0] === 'CompensationEscalation' &&
        (c[1] as { step?: string }).step === 'createDuel_failed',
    );
    expect(catchAll.length).toBe(2);
    for (const call of catchAll) {
      expect((call[1] as { error?: string }).error).toBe('BOOM_MSG');
    }
  });
});
