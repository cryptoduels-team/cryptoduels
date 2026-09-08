/**
 * Create Duel Saga — DuelTxHashError wiring tests (TDD RED phase).
 *
 * Tests the DESIRED behavior where:
 *   - DuelCreator throws DuelTxHashError (carries txHash) when post-write
 *     steps fail (waitForTransactionReceipt / fulfillPendingVrf).
 *   - The saga catches DuelTxHashError and extracts err.txHash into ctx.txHash.
 *   - The compensation path reads ONLY ctx.txHash (no shared-state fallback).
 *
 * RED expectations: T2, T4, T5 MUST fail because the saga does NOT yet
 * capture err.txHash and still reads deps.duelCreator.txHash (shared mutable
 * state — race condition under concurrent sagas).
 */

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { COIN_FLIP, PLAYER_1, PLAYER_2, TIER_1 } from '../../__tests__/factories/constants.js';
import { DuelTxHashError } from '../../duels/creator.js';
import { MatchmakingQueue } from '../../matchmaking/queue.js';
import {
  createDuelSaga,
  resetDuelCircuitBreaker,
  resetProcessedEventKeys,
} from './create-duel-saga.js';
import { makeDeps, makeMatch } from './create-duel-saga-test-helpers.js';

// ── Types ─────────────────────────────────────────────────────────────

type ReceiptCheckResult = { status: 'success' | 'failure' } | null;
type ReceiptCheckFn = (txHash: string) => Promise<ReceiptCheckResult>;

// ── Helpers ───────────────────────────────────────────────────────────

/**
 * Build SagaDeps with a receipt checker. createDuel defaults to resolving
 * with '0xhashOK' (happy path) — override via createDuelThrows/createDuelHash.
 */
function makeTxHashDeps(opts?: {
  readonly receiptCheck?: ReceiptCheckFn;
  readonly createDuelThrows?: boolean;
  readonly createDuelHash?: string;
}): {
  // biome-ignore lint/suspicious/noExplicitAny: test helper — deps carry saga-specific props not on HandlerDeps
  deps: any;
  receiptCheckSpy: ReturnType<typeof vi.fn>;
} {
  const matchmaking = new MatchmakingQueue();
  const receiptCheckSpy = vi.fn<ReceiptCheckFn>(
    opts?.receiptCheck ?? (async () => ({ status: 'success' })),
  );
  const createDuelThrows = opts?.createDuelThrows ?? false;
  const createDuelHash = opts?.createDuelHash ?? '0xhashOK';

  const deps = {
    ...makeDeps({ matchmaking }),
    receiptCheck: receiptCheckSpy,
    onReceiptSuccess: vi.fn().mockResolvedValue(undefined),
    bus: { emit: vi.fn() },
  };

  if (createDuelThrows) {
    (deps.duelCreator.createDuel as ReturnType<typeof vi.fn>).mockRejectedValue(
      new Error('mock override'),
    );
  } else {
    (deps.duelCreator.createDuel as ReturnType<typeof vi.fn>).mockResolvedValue(
      createDuelHash as `0x${string}`,
    );
  }

  return { deps, receiptCheckSpy };
}

// ── Tests ─────────────────────────────────────────────────────────────

describe('createDuelSaga — DuelTxHashError wiring', () => {
  beforeEach(() => {
    resetDuelCircuitBreaker();
    resetProcessedEventKeys();
  });

  // ── T1: Happy path — createDuel succeeds, txHash propagated ──────────

  it('T1 — happy path: createDuel resolves with txHash → saga completes, onReceiptSuccess receives that hash', async () => {
    const { deps, receiptCheckSpy } = makeTxHashDeps({
      createDuelHash: '0xhashOK',
    });
    const match = makeMatch();

    await createDuelSaga(match, COIN_FLIP, TIER_1, deps as never);

    // Happy path: no receiptCheck (no error, no compensation)
    expect(receiptCheckSpy).not.toHaveBeenCalled();

    // onReceiptSuccess received the txHash from createDuel return
    expect(deps.onReceiptSuccess).toHaveBeenCalledWith('0xhashOK');
  });

  // ── T2: Throw-after-write — DuelTxHashError carries txHash ───────────
  // MUST FAIL today: saga catch reads ctx.txHash ?? deps.duelCreator.txHash;
  // neither carries the DuelTxHashError's txHash → receiptCheck receives undefined.

  it('T2 — throw-after-write: DuelTxHashError txHash reaches receiptCheck, compensation proceeds', async () => {
    const { deps, receiptCheckSpy } = makeTxHashDeps();
    const match = makeMatch();

    // Override createDuel to throw DuelTxHashError AFTER writeContract
    // (txHash is known but waitForTransactionReceipt / fulfillPendingVrf failed).
    (deps.duelCreator.createDuel as ReturnType<typeof vi.fn>).mockRejectedValue(
      new DuelTxHashError('0xhashA', { cause: new Error('receipt timeout') }),
    );

    // receiptCheck ASSERTS it receives the error-attached txHash
    receiptCheckSpy.mockImplementation(async (txHash: string) => {
      expect(txHash).toBe('0xhashA');
      return { status: 'failure' };
    });

    const clearDuelSpy = vi.spyOn(deps.matchmaking, 'clearDuel');
    const addPlayerSpy = vi.spyOn(deps.matchmaking, 'addPlayer');

    await createDuelSaga(match, COIN_FLIP, TIER_1, deps as never);

    // receiptCheck must have been called with the DuelTxHashError-attached hash
    expect(receiptCheckSpy).toHaveBeenCalledWith('0xhashA');

    // receipt failure → compensation proceeds (clearDuel + requeue)
    expect(clearDuelSpy).toHaveBeenCalledWith(PLAYER_1);
    expect(clearDuelSpy).toHaveBeenCalledWith(PLAYER_2);
    expect(addPlayerSpy).toHaveBeenCalledWith(PLAYER_1, TIER_1, COIN_FLIP);
    expect(addPlayerSpy).toHaveBeenCalledWith(PLAYER_2, TIER_1, COIN_FLIP);

    // duel:cancelled notification sent
    const notifyCalls = vi.mocked(deps.sessions.notifyPlayers).mock.calls;
    const cancelledCall = notifyCalls.find(
      (c: unknown[]) => (c[1] as { type?: string })?.type === 'duel:cancelled',
    );
    expect(cancelledCall).toBeDefined();
  });

  // ── T3: Throw-before-send — plain Error, no txHash ──────────────────
  // Legitimately passes: receiptCheck not called, compensation via catch path.

  it('T3 — throw-before-send: plain Error → receiptCheck NOT called, compensation proceeds', async () => {
    const { deps, receiptCheckSpy } = makeTxHashDeps();
    const match = makeMatch();

    // Override createDuel to throw a plain Error (gas estimation failed — no tx submitted)
    (deps.duelCreator.createDuel as ReturnType<typeof vi.fn>).mockRejectedValue(
      new Error('gas estimation failed'),
    );

    const clearDuelSpy = vi.spyOn(deps.matchmaking, 'clearDuel');
    const addPlayerSpy = vi.spyOn(deps.matchmaking, 'addPlayer');

    await createDuelSaga(match, COIN_FLIP, TIER_1, deps as never);

    // No txHash → no receipt check
    expect(receiptCheckSpy).not.toHaveBeenCalled();

    // Compensation proceeds directly (clearDuel + requeue + notify)
    expect(clearDuelSpy).toHaveBeenCalledWith(PLAYER_1);
    expect(clearDuelSpy).toHaveBeenCalledWith(PLAYER_2);
    expect(addPlayerSpy).toHaveBeenCalledWith(PLAYER_1, TIER_1, COIN_FLIP);
    expect(addPlayerSpy).toHaveBeenCalledWith(PLAYER_2, TIER_1, COIN_FLIP);
  });

  // ── T4: Interleaving — two sagas on same deps, no hash leakage ───────
  // MUST FAIL today: second DuelTxHashError overwrites the shared
  // deps.duelCreator.txHash BEFORE receiptCheck runs for the first saga,
  // because the catch at L299 reads deps.duelCreator.txHash (the shared
  // mutable singleton field) instead of ctx.txHash or err.txHash.
  //
  // How the race manifests in the mock:
  //   1. Saga1: createDuel throws DuelTxHashError('0xhashA')
  //      → ctx.txHash never set → catch reads deps.duelCreator.txHash
  //      (which is undefined because we didn't set it, but in production
  //      creator.ts L151 sets this.txHash BEFORE the throw at L183)
  //      → receiptCheck(undefined) or receiptCheck(undefined from shared)
  //   2. Saga2: same deps, createDuel throws DuelTxHashError('0xhashB')
  //      → same path → receiptCheck(undefined)
  //
  // Without wiring, BOTH sagas call receiptCheck(undefined) or mix hashes
  // from shared state. With wiring, each saga calls receiptCheck with its
  // own err.txHash ('0xhashA' and '0xhashB' respectively).

  it('T4 — interleaving: two sequential sagas on same deps receive their own DuelTxHashError txHash (no cross-contamination)', async () => {
    const matchmaking = new MatchmakingQueue();
    const receiptCheckSpy = vi.fn<ReceiptCheckFn>().mockResolvedValue({ status: 'failure' });
    const onReceiptSuccess = vi.fn().mockResolvedValue(undefined);

    // Shared duelCreator — same object for both sagas (simulates singleton)
    const duelCreator = {
      createDuel: vi.fn(),
      cancelDuel: vi.fn(),
      txHash: undefined as string | undefined,
    };

    // Both sagas use the same deps with the same shared duelCreator instance
    const makeSharedDeps = () => ({
      ...makeDeps({ matchmaking }),
      duelCreator,
      receiptCheck: receiptCheckSpy,
      onReceiptSuccess,
      bus: { emit: vi.fn() },
    });

    // ── Saga 1: throws DuelTxHashError('0xhashA') ──
    duelCreator.createDuel.mockRejectedValueOnce(
      new DuelTxHashError('0xhashA', { cause: new Error('receipt timeout A') }),
    );

    const match = makeMatch();

    await createDuelSaga(match, COIN_FLIP, TIER_1, makeSharedDeps() as never);

    expect(receiptCheckSpy).toHaveBeenCalledTimes(1);
    expect(receiptCheckSpy).toHaveBeenLastCalledWith('0xhashA');

    // ── Saga 2: throws DuelTxHashError('0xhashB') on same shared duelCreator ──
    duelCreator.createDuel.mockRejectedValueOnce(
      new DuelTxHashError('0xhashB', { cause: new Error('receipt timeout B') }),
    );

    receiptCheckSpy.mockClear();
    await createDuelSaga(match, COIN_FLIP, TIER_1, makeSharedDeps() as never);

    // CRITICAL: receiptCheck must have received '0xhashB' — NOT '0xhashA'
    // (the shared txHash must not leak between saga executions)
    expect(receiptCheckSpy).toHaveBeenCalledTimes(1);
    expect(receiptCheckSpy).toHaveBeenLastCalledWith('0xhashB');
  });

  // ── T5: Static invariant — no shared-state fallback in saga source ────
  // MUST FAIL today: L299 reads `deps.duelCreator.txHash` as fallback.

  it('T5 — invariant: saga source does NOT read deps.duelCreator.txHash (shared mutable state removed)', () => {
    const sagaPath = fileURLToPath(new URL('./create-duel-saga.ts', import.meta.url));
    const source = readFileSync(sagaPath, 'utf-8');

    expect(source).not.toContain('deps.duelCreator.txHash');
  });

  // ── T6: Only DuelTxHashError's txHash is trusted ──────────────────────
  // A plain Error that happens to carry a txHash-looking property (some RPC
  // libs attach one) must NOT reach the receipt-check — only our typed error
  // carries a trustworthy hash. Kills the always-true instanceof mutant.

  it('T6 — impostor error with txHash property is NOT trusted for receipt-check', async () => {
    const impostor = Object.assign(new Error('boom'), { txHash: '0ximpostor' });
    const { deps, receiptCheckSpy } = makeTxHashDeps();
    (deps.duelCreator.createDuel as ReturnType<typeof vi.fn>).mockRejectedValue(impostor);
    const match = makeMatch();

    await createDuelSaga(match, COIN_FLIP, TIER_1, deps as never);

    expect(receiptCheckSpy).not.toHaveBeenCalled();
  });
});
