/**
 * Mutation kills for createDuelSaga — ADR-0036 notification flow.
 *
 * The saga no longer submits an on-chain transaction: it notifies both players
 * to send `createDuelFromQueue` themselves (ADR-0036). The mutations that mattered
 * in the submit path (txHash, receipt check, circuit breaker) are gone with the
 * step, and their tests went with it. What remains and can still silently break
 * is the compensation machinery: who gets requeued, what gets logged, what gets
 * escalated, and with which payload.
 *
 * The only failure source in the saga is the pre-flight inDuel check: returning
 * true raises PlayerAlreadyInDuelError, which is what drives every compensation
 * scenario here.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { COIN_FLIP, PLAYER_1, PLAYER_2, TIER_1 } from '../../__tests__/factories/constants.js';
import { MatchmakingQueue } from '../../matchmaking/queue.js';
import type { HandlerDeps } from '../handlers.js';
import { createDuelSaga, resetProcessedEventKeys } from './create-duel-saga.js';
import { makeDeps, makeMatch } from './create-duel-saga-test-helpers.js';

// The check is the failure trigger: true means a player is already in a duel.
const inDuelCheck = () => async () => true;

function commitCount(deps: ReturnType<typeof makeDeps>): number {
  const mock = deps.sessions.notifyPlayer as unknown as ReturnType<typeof vi.fn>;
  return mock.mock.calls.filter((c) => (c[1] as { type: string }).type === 'match:commit_required')
    .length;
}

describe('createDuelSaga mutation kills (ADR-0036 flow)', () => {
  beforeEach(() => {
    resetProcessedEventKeys();
  });

  /**
   * MK-1 — LogicalOperator in compensate() (`r1.success || r2.success` → `&&`).
   * When only p1 was requeued, the escalation callback MUST still fire.
   */
  it('MK-1 — onCompensationRequeue fires when only one player was requeued', async () => {
    const queue = new MatchmakingQueue();
    const onCompensationRequeue = vi.fn();
    const deps = makeDeps({
      matchmaking: queue,
      onCompensationRequeue,
      onChainDuelCheck: inDuelCheck(),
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

    await createDuelSaga(makeMatch(), COIN_FLIP, TIER_1, deps);

    // onCompensationRequeue MUST be called even though only p1 was requeued.
    // If the LogicalOperator mutation (|| -> &&) survived, this fails.
    expect(onCompensationRequeue).toHaveBeenCalledWith(TIER_1, COIN_FLIP);
  });

  /**
   * MK-2 — OptionalChaining (`deps.onCompensationRequeue?.(...)` → non-optional call).
   * If callback is missing, mutation crashes. Must tolerate undefined deps field.
   */
  it('MK-2 — compensation path tolerates absent onCompensationRequeue callback', async () => {
    const deps = makeDeps({ onChainDuelCheck: inDuelCheck() }); // no onCompensationRequeue

    // Must NOT throw — the optional chaining guard must hold.
    await expect(createDuelSaga(makeMatch(), COIN_FLIP, TIER_1, deps)).resolves.toBeUndefined();
  });

  /**
   * MK-3 — UnaryOperator (`nonce: -1` → `nonce: +1`).
   * The wideLogger entry uses -1 as the "nonce unknown" sentinel. Mutation
   * to +1 would produce false telemetry implying a real nonce was used.
   */
  it('MK-3 — wideLogger.operatorTx invoked with nonce: -1 sentinel exactly', async () => {
    const deps = makeDeps({ onChainDuelCheck: inDuelCheck() });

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
   * MK-4 — EqualityOperator (`errors.length > 0` boundary).
   * Conditional log only fires when errors accumulated. Mutation flips
   * the boundary, producing spurious logs (or missing them).
   */
  it('MK-4 — partial_failure log fires ONLY when errors array is non-empty', async () => {
    // Path A: full happy compensation — no errors pushed.
    const depsA = makeDeps({ onChainDuelCheck: inDuelCheck() });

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
   * MK-5 — OptionalChaining `resolveTimeout?.()`. Mutation removes
   * the optional check; if resolveTimeout is somehow undefined, the call
   * would throw. Verify happy path completes without error.
   */
  it('MK-5 — happy path completes and sends commit notifications to both players', async () => {
    const deps = makeDeps();
    await expect(createDuelSaga(makeMatch(), COIN_FLIP, TIER_1, deps)).resolves.toBeUndefined();

    // Critical observable: the commit step ran (not short-circuited).
    expect(commitCount(deps)).toBe(2);
  });

  /**
   * MK-6 — BooleanLiteral on initial r1/r2 success flags.
   * Initial values are `{ success: false }`. If addPlayer THROWS for
   * BOTH players, those defaults persist, and onCompensationRequeue
   * MUST NOT fire (since r1.success || r2.success is false).
   */
  it('MK-6 — when both addPlayer attempts throw, onCompensationRequeue is NOT called', async () => {
    const queue = new MatchmakingQueue();
    const onCompensationRequeue = vi.fn();
    const deps = makeDeps({
      matchmaking: queue,
      onCompensationRequeue,
      onChainDuelCheck: inDuelCheck(),
    } as unknown as Partial<HandlerDeps>);

    // Mock addPlayer to ALWAYS throw — both r1 and r2 stay { success: false }
    queue.addPlayer = vi.fn(async () => {
      throw new Error('storage failed');
    });

    await createDuelSaga(makeMatch(), COIN_FLIP, TIER_1, deps);

    // Neither r1 nor r2 succeeded → callback must NOT fire
    expect(onCompensationRequeue).not.toHaveBeenCalled();
  });

  /**
   * MK-7 — BlockStatement + ConditionalExpression on the `if (!p1Cleared)` guards.
   * Each clearDuelWithRetry returning false must push exactly one error entry.
   * Mutation to `if (true)` would always push, mutation to BlockStatement {} skips push.
   */
  it('MK-7 — clearDuelWithRetry exhausted for both players pushes errors[]', async () => {
    const queue = new MatchmakingQueue();
    const deps = makeDeps({ matchmaking: queue, onChainDuelCheck: inDuelCheck() });

    // Force clearDuel to throw every time → exhaust retries (3 attempts)
    queue.clearDuel = vi.fn(async () => {
      throw new Error('redis down');
    });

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
   * MK-8 — ConditionalExpression on `errorMsg` instanceof Error check.
   * Both branches: real Error → message field; non-Error → String().
   * Observable through the commit step's best-effort catch, which logs
   * whatever the session layer threw.
   */
  it('MK-8 — errorMsg dispatches to message vs String() based on type', async () => {
    const loggerMod = await import('../../logger.js');
    const errorSpy = vi.spyOn(loggerMod.logger, 'error');

    // Path A: a session layer throwing a real Error — message field used
    const depsA = makeDeps();
    (depsA.sessions.notifyPlayer as unknown as ReturnType<typeof vi.fn>).mockImplementation(() => {
      throw new Error('CONCRETE_MESSAGE');
    });
    await createDuelSaga(makeMatch(), COIN_FLIP, TIER_1, depsA);

    const commitFailA = errorSpy.mock.calls.find((c) => c[0] === 'saga:notify:commit_failed');
    expect(commitFailA).toBeDefined();
    expect((commitFailA?.[1] as { error?: string })?.error).toBe('CONCRETE_MESSAGE');

    errorSpy.mockClear();

    // Path B: a thrown string — String() coerce
    const depsB = makeDeps();
    (depsB.sessions.notifyPlayer as unknown as ReturnType<typeof vi.fn>).mockImplementation(() => {
      throw 'STRING_VALUE';
    });
    await createDuelSaga(makeMatch(), COIN_FLIP, TIER_1, depsB);

    const commitFailB = errorSpy.mock.calls.find((c) => c[0] === 'saga:notify:commit_failed');
    expect(commitFailB).toBeDefined();
    expect((commitFailB?.[1] as { error?: string })?.error).toBe('STRING_VALUE');

    errorSpy.mockRestore();
  });

  // ─── Stryker campaign round: create-duel-saga.ts survivors ───

  /**
   * MK-13 — guard `p1Cleared && p2Cleared && !escalated && ctx.error`
   * (three ConditionalExpression → "true" variants and three
   * LogicalOperator variants). When one player's clearDuel exhausted its
   * retries, the catch-all must NOT emit the root-error escalation —
   * clearDuelWithRetry already escalated that player, and the pair failed.
   */
  it('MK-13 — catch-all escalation is suppressed when a player clear did not succeed', async () => {
    const bus = { emit: vi.fn() };
    const deps = makeDeps({
      bus,
      onChainDuelCheck: inDuelCheck(),
    } as unknown as Partial<HandlerDeps>);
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
   * MK-14 — LogicalOperator `ctx.error ?? 'unknown'` → `ctx.error && 'unknown'`.
   * The guard proves ctx.error is set, so the emitted payload must carry the ROOT
   * error — never the 'unknown' fallback. Also pins the positive branch of the
   * MK-13 catch-all guard.
   */
  it('MK-14 — catch-all escalation payload carries the root error message', async () => {
    const bus = { emit: vi.fn() };
    const deps = makeDeps({
      bus,
      onChainDuelCheck: inDuelCheck(),
    } as unknown as Partial<HandlerDeps>);

    await createDuelSaga(makeMatch(), COIN_FLIP, TIER_1, deps);

    const catchAll = bus.emit.mock.calls.filter(
      (c) =>
        c[0] === 'CompensationEscalation' &&
        (c[1] as { step?: string }).step === 'createDuel_failed',
    );
    expect(catchAll.length).toBe(2);
    for (const call of catchAll) {
      expect((call[1] as { error?: string }).error).toBe('Player already in duel');
    }
    // And both players were escalated.
    const players = catchAll.map((c) => (c[1] as { player?: string }).player);
    expect(players).toContain(PLAYER_1);
    expect(players).toContain(PLAYER_2);
  });
});
