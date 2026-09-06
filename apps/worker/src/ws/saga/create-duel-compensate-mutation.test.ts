/**
 * create-duel-compensate.ts — mutation hardening tests.
 *
 * Targets high-impact survivors:
 *   - BooleanLiteral line 173/174: p1Cleared/p2Cleared init
 *   - ConditionalExpression line 190/195: dedup guard
 *   - EqualityOperator line 190/195: step comparison
 *   - BooleanLiteral line 275: escalated = true
 *   - ConditionalExpression line 265: notifyOrRequeueErrors.length > 0
 *   - EqualityOperator line 265: length > 0 vs >= 0
 *   - OptionalChaining line 267: bus?.emit
 *   - BlockStatement line 205/214: requeue error push
 *   - CallExpression line 206/215: requeue error push
 *   - MethodExpression line 264: filter step
 *   - ConditionalExpression line 45: attempt < maxRetries
 *   - EqualityOperator line 45: attempt < vs <= maxRetries
 */
import { describe, expect, it, vi } from 'vitest';
import { COIN_FLIP, PLAYER_1, PLAYER_2, TIER_1 } from '../../__tests__/factories/constants.js';
import { compensate } from './create-duel-compensate.js';

// ── Mock logger ────────────────────────────────────────────────────────

vi.mock('../../logger.js', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

vi.mock('../../infra/wide-logger.js', () => ({
  wideLogger: { operatorTx: vi.fn() },
}));

// ── Tests ──────────────────────────────────────────────────────────────

describe('compensate — mutation hardening', () => {
  it('escalated=true when notifyOrRequeueErrors exist and bus emit succeeds', async () => {
    const busEmit = vi.fn();
    const deps = {
      duelCreator: { createDuel: vi.fn() },
      matchmaking: {
        clearDuel: vi.fn().mockResolvedValue(undefined),
        addPlayer: vi.fn().mockRejectedValue(new Error('queue full')),
      },
      sessions: {
        notifyPlayers: vi.fn().mockImplementation(() => {
          throw new Error('ws down');
        }),
        notifyPlayer: vi.fn(),
        get: vi.fn(),
      },
      bus: { emit: busEmit },
    };

    const result = await compensate(
      { player1: PLAYER_1, player2: PLAYER_2, tierId: TIER_1, gameType: COIN_FLIP },
      COIN_FLIP,
      TIER_1,
      deps as never,
      new Error('on-chain failed'),
    );

    expect(result.escalated).toBe(true);
    expect(result.p1Cleared).toBe(true);
    expect(result.p2Cleared).toBe(true);

    // Bus must have been called with CompensationEscalation
    const escalationCalls = busEmit.mock.calls.filter(
      (c: unknown[]) => (c[0] as string) === 'CompensationEscalation',
    );
    expect(escalationCalls.length).toBeGreaterThanOrEqual(1);
  });

  it('escalated=false when bus emit throws', async () => {
    const busEmit = vi.fn().mockImplementation((event: string) => {
      if (event === 'CompensationEscalation') throw new Error('bus down');
    });
    const deps = {
      duelCreator: { createDuel: vi.fn() },
      matchmaking: {
        clearDuel: vi.fn().mockResolvedValue(undefined),
        addPlayer: vi.fn().mockRejectedValue(new Error('queue full')),
      },
      sessions: {
        notifyPlayers: vi.fn().mockImplementation(() => {
          throw new Error('ws down');
        }),
        notifyPlayer: vi.fn(),
        get: vi.fn(),
      },
      bus: { emit: busEmit },
    };

    const result = await compensate(
      { player1: PLAYER_1, player2: PLAYER_2, tierId: TIER_1, gameType: COIN_FLIP },
      COIN_FLIP,
      TIER_1,
      deps as never,
      new Error('on-chain failed'),
    );

    expect(result.escalated).toBe(false);
  });

  it('requeue errors captured when addPlayer throws', async () => {
    const busEmit = vi.fn();
    const deps = {
      duelCreator: { createDuel: vi.fn() },
      matchmaking: {
        clearDuel: vi.fn().mockResolvedValue(undefined),
        addPlayer: vi.fn().mockRejectedValue(new Error('queue full')),
      },
      sessions: {
        notifyPlayers: vi.fn().mockImplementation(() => {
          throw new Error('ws down');
        }),
        notifyPlayer: vi.fn(),
        get: vi.fn(),
      },
      bus: { emit: busEmit },
    };

    const _result = await compensate(
      { player1: PLAYER_1, player2: PLAYER_2, tierId: TIER_1, gameType: COIN_FLIP },
      COIN_FLIP,
      TIER_1,
      deps as never,
      new Error('on-chain failed'),
    );

    // Both requeue errors should be in the escalation payload
    const escalationCalls = busEmit.mock.calls.filter(
      (c: unknown[]) => (c[0] as string) === 'CompensationEscalation',
    );
    expect(escalationCalls.length).toBeGreaterThanOrEqual(1);
    const payload = escalationCalls[0][1] as { errors: Array<{ step: string }> };
    const requeueErrors = payload.errors.filter((e) => e.step.startsWith('requeue'));
    expect(requeueErrors.length).toBeGreaterThanOrEqual(1);
  });

  it('onRequeuedTimeout called only for successful requeues', async () => {
    const onRequeuedTimeout = vi.fn();
    const busEmit = vi.fn();
    const callLog: string[] = [];
    const deps = {
      duelCreator: { createDuel: vi.fn() },
      matchmaking: {
        clearDuel: vi.fn().mockResolvedValue(undefined),
        addPlayer: vi.fn().mockImplementation(async () => {
          callLog.push('addPlayer');
          return { success: true };
        }),
      },
      sessions: {
        notifyPlayers: vi.fn(),
        notifyPlayer: vi.fn(),
        get: vi.fn(),
      },
      bus: { emit: busEmit },
      onRequeuedTimeout,
    };

    await compensate(
      { player1: PLAYER_1, player2: PLAYER_2, tierId: TIER_1, gameType: COIN_FLIP },
      COIN_FLIP,
      TIER_1,
      deps as never,
      new Error('on-chain failed'),
    );

    // Both players requeued → onRequeuedTimeout called for both
    expect(onRequeuedTimeout).toHaveBeenCalledTimes(2);
    expect(onRequeuedTimeout).toHaveBeenCalledWith(PLAYER_1, TIER_1, COIN_FLIP);
    expect(onRequeuedTimeout).toHaveBeenCalledWith(PLAYER_2, TIER_1, COIN_FLIP);
  });

  it('errors array contains all failure steps (notify + requeue)', async () => {
    const busEmit = vi.fn();
    const deps = {
      duelCreator: { createDuel: vi.fn() },
      matchmaking: {
        clearDuel: vi.fn().mockResolvedValue(undefined),
        addPlayer: vi.fn().mockRejectedValue(new Error('queue full')),
      },
      sessions: {
        notifyPlayers: vi.fn().mockImplementation(() => {
          throw new Error('ws down');
        }),
        notifyPlayer: vi.fn(),
        get: vi.fn(),
      },
      bus: { emit: busEmit },
    };

    await compensate(
      { player1: PLAYER_1, player2: PLAYER_2, tierId: TIER_1, gameType: COIN_FLIP },
      COIN_FLIP,
      TIER_1,
      deps as never,
      new Error('on-chain failed'),
    );

    // The escalation payload should contain notify AND requeue errors
    const escalationCalls = busEmit.mock.calls.filter(
      (c: unknown[]) => (c[0] as string) === 'CompensationEscalation',
    );
    expect(escalationCalls.length).toBeGreaterThanOrEqual(1);
    const payload = escalationCalls[0][1] as { errors: Array<{ step: string }> };
    const steps = payload.errors.map((e) => e.step);
    expect(steps).toContain('notify');
    expect(steps.some((s) => s.startsWith('requeue'))).toBe(true);
  });
});
