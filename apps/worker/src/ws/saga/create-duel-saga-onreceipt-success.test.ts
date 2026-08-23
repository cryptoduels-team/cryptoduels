/**
 * Create Duel Saga — onReceiptSuccess callback (RED phase).
 *
 * TDD RED: the `onReceiptSuccess` field does NOT exist on `SagaDeps` yet.
 * These tests describe the desired behavior:
 *
 *   R1 — receipt success + onReceiptSuccess defined → callback called with txHash,
 *        NO compensation (no clearDuel, no requeue, no duel:cancelled).
 *   R2 — receipt success + onReceiptSuccess undefined → saga behaves as before
 *        (no throw, silent return, `receipt_success` log).
 *   R3 — onReceiptSuccess throws → saga does NOT propagate, logs error,
 *        does NOT compensate (trust-chain).
 *
 * Current code: `SagaDeps` has no `onReceiptSuccess` field.
 * Expected code: `SagaDeps` gains `onReceiptSuccess?: (txHash: string) => Promise<void>`.
 *               After `result?.status === 'success'`, if defined the saga calls it
 *               inside a try/catch (log on error, never compensate).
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

// ── Types ─────────────────────────────────────────────────────────────

type ReceiptCheckResult = { status: 'success' | 'failure' } | null;
type ReceiptCheckFn = (txHash: string) => Promise<ReceiptCheckResult>;

// ── Helpers ───────────────────────────────────────────────────────────

/**
 * Build SagaDeps with a configurable receipt checker.
 * Returns duelCreator.txHash settable so the saga's catch block can read it.
 *
 * NOTE: the SagaDeps interface currently does NOT have onReceiptSuccess.
 * We cast to `as SagaDepsWithCallback` to add it — this is intentional
 * because we are writing RED tests for a field that does not yet exist.
 */
interface SagaDepsWithCallback {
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
  receiptCheck?: ReceiptCheckFn;
  /** THE NEW FIELD — not yet in SagaDeps */
  onReceiptSuccess?: (txHash: string) => Promise<void>;
}

function makeOnReceiptDeps(
  receiptCheck: ReceiptCheckFn,
  createDuelThrows = true,
  onReceiptSuccess?: (txHash: string) => Promise<void>,
): { deps: SagaDepsWithCallback; receiptCheckSpy: ReturnType<typeof vi.fn> } {
  const matchmaking = new MatchmakingQueue();
  const receiptCheckSpy = vi.fn(receiptCheck);

  const duelCreator = {
    createDuel: vi.fn(),
  } as { createDuel: ReturnType<typeof vi.fn>; txHash?: string };

  duelCreator.createDuel.mockImplementation(async () => {
    if (createDuelThrows) {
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
      ...(onReceiptSuccess ? { onReceiptSuccess } : {}),
    },
    receiptCheckSpy,
  };
}

// ── Tests ─────────────────────────────────────────────────────────────

describe('createDuelSaga — onReceiptSuccess callback', () => {
  beforeEach(() => {
    resetDuelCircuitBreaker();
    resetProcessedEventKeys();
  });

  // ── R1: onReceiptSuccess defined → callback called, no compensation ──

  it('R1 — receipt success + onReceiptSuccess defined → onReceiptSuccess(txHash) called, NO compensation', async () => {
    const onReceiptSuccessSpy = vi.fn(async () => {
      // Success callback — do nothing
    });

    const { deps, receiptCheckSpy } = makeOnReceiptDeps(
      async (txHash: string) => {
        expect(txHash).toBe('0xtx1');
        return { status: 'success' };
      },
      true, // createDuel throws
      onReceiptSuccessSpy,
    );
    (deps.duelCreator as { txHash: string }).txHash = '0xtx1';

    const clearDuelSpy = vi.spyOn(deps.matchmaking, 'clearDuel');
    const addPlayerSpy = vi.spyOn(deps.matchmaking, 'addPlayer');

    await createDuelSaga(
      { player1: PLAYER_1, player2: PLAYER_2, tierId: TIER_1, gameType: COIN_FLIP },
      COIN_FLIP,
      TIER_1,
      deps as never,
    );

    // receiptCheck called with txHash
    expect(receiptCheckSpy).toHaveBeenCalledWith('0xtx1');

    // onReceiptSuccess MUST be called with the txHash
    expect(onReceiptSuccessSpy).toHaveBeenCalledWith('0xtx1');

    // NO compensation
    expect(clearDuelSpy).not.toHaveBeenCalled();
    expect(addPlayerSpy).not.toHaveBeenCalled();

    const notifyCalls = vi.mocked(deps.sessions.notifyPlayers).mock.calls;
    const cancelledCall = notifyCalls.find(
      (c: unknown[]) => (c[1] as { type?: string })?.type === 'duel:cancelled',
    );
    expect(cancelledCall).toBeUndefined();
  });

  // ── R2: onReceiptSuccess undefined → behaves as before ─────────────

  it('R2 — receipt success + onReceiptSuccess undefined → saga returns without calling undefined callback', async () => {
    const { deps, receiptCheckSpy } = makeOnReceiptDeps(
      async () => {
        return { status: 'success' };
      },
      true, // createDuel throws
      // NO onReceiptSuccess provided
    );
    (deps.duelCreator as { txHash: string }).txHash = '0xtx2';

    const clearDuelSpy = vi.spyOn(deps.matchmaking, 'clearDuel');
    const addPlayerSpy = vi.spyOn(deps.matchmaking, 'addPlayer');

    // Saga must NOT throw — it returns silently
    await expect(
      createDuelSaga(
        { player1: PLAYER_1, player2: PLAYER_2, tierId: TIER_1, gameType: COIN_FLIP },
        COIN_FLIP,
        TIER_1,
        deps as never,
      ),
    ).resolves.toBeUndefined();

    // receiptCheck was called
    expect(receiptCheckSpy).toHaveBeenCalledWith('0xtx2');

    // NO compensation — same as before
    expect(clearDuelSpy).not.toHaveBeenCalled();
    expect(addPlayerSpy).not.toHaveBeenCalled();
  });

  // ── R3: onReceiptSuccess throws → NOT propagated, NOT compensated ──

  it('R3 — onReceiptSuccess throws → saga catches, does NOT propagate, does NOT compensate (trust-chain)', async () => {
    const onReceiptSuccessSpy = vi.fn(async () => {
      throw new Error('callback error: network issue in onReceiptSuccess');
    });

    const { deps, receiptCheckSpy } = makeOnReceiptDeps(
      async () => {
        return { status: 'success' };
      },
      true,
      onReceiptSuccessSpy,
    );
    (deps.duelCreator as { txHash: string }).txHash = '0xtx3';

    const clearDuelSpy = vi.spyOn(deps.matchmaking, 'clearDuel');
    const addPlayerSpy = vi.spyOn(deps.matchmaking, 'addPlayer');

    // Saga must NOT throw — it catches the callback error
    await expect(
      createDuelSaga(
        { player1: PLAYER_1, player2: PLAYER_2, tierId: TIER_1, gameType: COIN_FLIP },
        COIN_FLIP,
        TIER_1,
        deps as never,
      ),
    ).resolves.toBeUndefined();

    // receiptCheck called
    expect(receiptCheckSpy).toHaveBeenCalledWith('0xtx3');

    // onReceiptSuccess was called (and threw)
    expect(onReceiptSuccessSpy).toHaveBeenCalledWith('0xtx3');

    // NO compensation — trust-chain: even if the callback fails, we do NOT roll back
    expect(clearDuelSpy).not.toHaveBeenCalled();
    expect(addPlayerSpy).not.toHaveBeenCalled();
  });

  // ── R4: success path (createDuel resolves) → onReceiptSuccess called with resolved txHash ──

  it('R4 — createDuel succeeds (resolves txHash) + onReceiptSuccess defined → onReceiptSuccess(txHash) called', async () => {
    const onReceiptSuccessSpy = vi.fn(async () => {
      // Success callback — do nothing
    });

    const { deps } = makeOnReceiptDeps(
      async () => {
        return { status: 'success' };
      },
      false, // createDuel does NOT throw — success path
      onReceiptSuccessSpy,
    );
    const clearDuelSpy = vi.spyOn(deps.matchmaking, 'clearDuel');
    const addPlayerSpy = vi.spyOn(deps.matchmaking, 'addPlayer');

    await createDuelSaga(
      { player1: PLAYER_1, player2: PLAYER_2, tierId: TIER_1, gameType: COIN_FLIP },
      COIN_FLIP,
      TIER_1,
      deps as never,
    );

    // onReceiptSuccess MUST be called with the txHash resolved from createDuel
    expect(onReceiptSuccessSpy).toHaveBeenCalledWith('0xtxhash');

    // NO compensation — the success path must never compensate
    expect(clearDuelSpy).not.toHaveBeenCalled();
    expect(addPlayerSpy).not.toHaveBeenCalled();
  });
});