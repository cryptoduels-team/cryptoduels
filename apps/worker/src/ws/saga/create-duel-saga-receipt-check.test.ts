/**
 * Create Duel Saga — Receipt-Check guard before compensation.
 *
 * TDD RED phase — tests describe DESIRED behavior:
 *   1. On createDuel failure, check on-chain receipt BEFORE compensating.
 *   2. If receipt status === 'success' → NO compensate (event will arrive via EventProcessor).
 *   3. If receipt status === 'failure' (tx reverted) → compensate as usual.
 *   4. If receipt check fails (RPC unavailable) → NO compensate (trust-chain principle).
 *
 * Current code: on any error from createDuel, ALWAYS compensates (clearDuel + requeue + notify).
 * Expected code: intercepts catch, calls receiptCheck(txHash), branches on result.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { COIN_FLIP, PLAYER_1, PLAYER_2, TIER_1 } from '../../__tests__/factories/constants.js';
import type { IMatchmakingQueue } from '../../infra/interfaces.js';
import { MatchmakingQueue } from '../../matchmaking/queue.js';
import {
  createDuelSaga,
  resetDuelCircuitBreaker,
  resetProcessedEventKeys,
} from './create-duel-saga.js';
import { makeDeps, makeMatch } from './create-duel-saga-test-helpers.js';

// ── Types & receipt checker ──────────────────────────────────────────

/** Receipt check result — the shape we expect after the fix. */
type ReceiptCheckResult = { status: 'success' | 'failure' } | null;

/**
 * Stub for the receiptCheck function that the saga should call
 * after createDuel throws but BEFORE compensating.
 */
type ReceiptCheckFn = (txHash: string) => Promise<ReceiptCheckResult>;

// ── Helpers ───────────────────────────────────────────────────────────

/**
 * Build SagaDeps with a configurable receipt checker and a createDuel that
 * sets txHash THEN throws (simulating a race condition: tx submitted, RPC times out).
 */
function makeReceiptDeps(
  receiptCheck: ReceiptCheckFn,
  createDuelThrows = true,
): {
  deps: {
    duelCreator: {
      createDuel: ReturnType<typeof vi.fn>;
      txHash?: string;
    };
    matchmaking: IMatchmakingQueue;
    sessions: {
      notifyPlayers: ReturnType<typeof vi.fn>;
      notifyPlayer: ReturnType<typeof vi.fn>;
      get: ReturnType<typeof vi.fn>;
    };
    bus?: { emit: ReturnType<typeof vi.fn> };
    redis?: unknown;
  };
  receiptCheckSpy: ReturnType<typeof vi.fn>;
} {
  const matchmaking = new MatchmakingQueue();
  const receiptCheckSpy = vi.fn(receiptCheck);

  const duelCreator = {
    createDuel: vi.fn(),
  } as {
    createDuel: ReturnType<typeof vi.fn>;
    txHash?: string;
  };

  duelCreator.createDuel.mockImplementation(async () => {
    if (createDuelThrows) {
      // Read txHash from the object itself — the test patches it via
      // `as { txHash: string }` before calling the saga.
      const hash = duelCreator.txHash;
      throw new Error('RPC timeout after createDuel submitted');
    }
    return '0xtxhash' as `0x${string}`;
  });

  return {
    deps: {
      duelCreator,
      matchmaking,
      sessions: {
        notifyPlayers: vi.fn(),
        notifyPlayer: vi.fn().mockReturnValue(true),
        get: vi.fn(),
      },
      bus: { emit: vi.fn() },
      redis: {},
      receiptCheck: receiptCheckSpy,
    } as {
      duelCreator: { createDuel: ReturnType<typeof vi.fn>; txHash?: string };
      matchmaking: IMatchmakingQueue;
      sessions: {
        notifyPlayers: ReturnType<typeof vi.fn>;
        notifyPlayer: ReturnType<typeof vi.fn>;
        get: ReturnType<typeof vi.fn>;
      };
      bus?: { emit: ReturnType<typeof vi.fn> };
      redis?: unknown;
      receiptCheck: typeof receiptCheckSpy;
    },
    receiptCheckSpy,
  };
}

// ── Tests ─────────────────────────────────────────────────────────────

describe('createDuelSaga — receipt check guard', () => {
  beforeEach(() => {
    resetDuelCircuitBreaker();
    resetProcessedEventKeys();
  });

  // ── A1: Receipt success → NO compensation ─────────────────────────

  it('A1 — createDuel throws but receipt is success → clearDuel NOT called, requeue NOT called, duel:cancelled NOT sent', async () => {
    const { deps, receiptCheckSpy } = makeReceiptDeps(
      async (txHash: string) => {
        // Simulate: tx was submitted and confirmed on-chain before timeout
        // biome-ignore lint/style/noNonNullAssertion: test — txHash always set
        expect(txHash).toBe('0xabc');
        return { status: 'success' };
      },
      true,
    );

    // Patch duelCreator.txHash so the saga can read it after catch
    (deps.duelCreator as { txHash: string }).txHash = '0xabc';

    const match = makeMatch();

    // Capture calls to clearDuel — it should NOT be called
    const clearDuelSpy = vi.spyOn(deps.matchmaking, 'clearDuel');
    const addPlayerSpy = vi.spyOn(deps.matchmaking, 'addPlayer');

    await createDuelSaga(match, COIN_FLIP, TIER_1, deps as never);

    // receiptCheck MUST have been called with the txHash
    expect(receiptCheckSpy).toHaveBeenCalledWith('0xabc');

    // clearDuel NOT called — the saga trusts the on-chain success and lets
    // EventProcessor handle the DuelCreated event.
    expect(clearDuelSpy).not.toHaveBeenCalled();

    // addPlayer NOT called — no requeue
    expect(addPlayerSpy).not.toHaveBeenCalled();

    // duel:cancelled NOT sent to players
    const notifyCalls = vi.mocked(deps.sessions.notifyPlayers).mock.calls;
    const cancelledCall = notifyCalls.find(
      (c: unknown[]) => (c[1] as { type?: string })?.type === 'duel:cancelled',
    );
    expect(cancelledCall).toBeUndefined();
  });

  // ── A2: Receipt failure → compensation proceeds (regression guard) ──

  it('A2 — createDuel throws and receipt is failure → clearDuel IS called, requeue IS called, duel:cancelled sent (compensation as usual)', async () => {
    const { deps, receiptCheckSpy } = makeReceiptDeps(
      async () => {
        // Transaction reverted — compensation is correct
        return { status: 'failure' };
      },
      true,
    );
    (deps.duelCreator as { txHash: string }).txHash = '0xdef';

    const match = makeMatch();

    // Clear existing mock calls
    vi.mocked(deps.sessions.notifyPlayers).mockClear();
    const clearDuelSpy = vi.spyOn(deps.matchmaking, 'clearDuel');
    const addPlayerSpy = vi.spyOn(deps.matchmaking, 'addPlayer');

    await createDuelSaga(match, COIN_FLIP, TIER_1, deps as never);

    // receiptCheck called
    expect(receiptCheckSpy).toHaveBeenCalledWith('0xdef');

    // clearDuel IS called — tx failed, so player must be cleared
    expect(clearDuelSpy).toHaveBeenCalledWith(PLAYER_1);
    expect(clearDuelSpy).toHaveBeenCalledWith(PLAYER_2);

    // requeue IS called
    expect(addPlayerSpy).toHaveBeenCalledWith(PLAYER_1, TIER_1, COIN_FLIP);
    expect(addPlayerSpy).toHaveBeenCalledWith(PLAYER_2, TIER_1, COIN_FLIP);

    // duel:cancelled IS sent
    const notifyCalls = vi.mocked(deps.sessions.notifyPlayers).mock.calls;
    const cancelledCall = notifyCalls.find(
      (c: unknown[]) => (c[1] as { type?: string })?.type === 'duel:cancelled',
    );
    expect(cancelledCall).toBeDefined();
  });

  // ── A3: Receipt check fails (RPC unavailable) → NO compensation ────

  it('A3 — createDuel throws AND receiptCheck throws → NO compensation (trust-chain: do not compensate when RPC is unreachable)', async () => {
    const { deps, receiptCheckSpy } = makeReceiptDeps(
      async () => {
        // RPC completely unavailable — cannot verify tx status
        throw new Error('RPC connection refused');
      },
      true,
    );
    (deps.duelCreator as { txHash: string }).txHash = '0xghi';

    const match = makeMatch();

    const clearDuelSpy = vi.spyOn(deps.matchmaking, 'clearDuel');
    const addPlayerSpy = vi.spyOn(deps.matchmaking, 'addPlayer');

    // Saga should NOT throw — it catches and logs
    await expect(createDuelSaga(match, COIN_FLIP, TIER_1, deps as never)).resolves.toBeUndefined();

    // receiptCheck was attempted
    expect(receiptCheckSpy).toHaveBeenCalledOnce();

    // critical: clearDuel NOT called — we cannot decide, so we do nothing
    expect(clearDuelSpy).not.toHaveBeenCalled();

    // requeue NOT called
    expect(addPlayerSpy).not.toHaveBeenCalled();

    // NO duel:cancelled notification
    const notifyCalls = vi.mocked(deps.sessions.notifyPlayers).mock.calls;
    const cancelledCall = notifyCalls.find(
      (c: unknown[]) => (c[1] as { type?: string })?.type === 'duel:cancelled',
    );
    expect(cancelledCall).toBeUndefined();
  });

  // ── A4: createDuel succeeds → no receipt check needed ──────────────

  it('A4 — createDuel succeeds → no receiptCheck called, no compensation (happy path preserved)', async () => {
    const receiptCheckSpy = vi.fn();
    const { deps } = makeReceiptDeps(
      async () => {
        receiptCheckSpy();
        return { status: 'success' };
      },
      false, // createDuel does NOT throw
    );
    (deps.duelCreator as { txHash: string }).txHash = '0xjkl';

    const match = makeMatch();

    await createDuelSaga(match, COIN_FLIP, TIER_1, deps as never);

    // receiptCheck NOT called — tx succeeded, no need to verify
    expect(receiptCheckSpy).not.toHaveBeenCalled();
  });
});