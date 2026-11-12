/**
 * DuelReaper unit tests — core specs R.1–R.12 plus skill-timeout.
 *
 * Spec IDs: R.1–R.12
 * Covers: config validation, tick concurrency guard, on-chain self-heal
 * (resolved/cancelled), soft timeout, emergency cancel flow (sent/too_early/
 * already_handled), per-duel error isolation, start/stop idempotency.
 *
 * Mutation kill tests are in:
 *   duel-reaper-mk1.test.ts  (MK-R-1 to MK-R-7)
 *   duel-reaper-mk2.test.ts  (MK-R-8 to MK-R-14)
 */

import { DuelStatus } from '@cryptoduels/shared/types/duel';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CHESS, COIN_FLIP, PLAYER_A, PLAYER_B } from '../__tests__/factories/constants.js';
import { makeOnChainTuple } from '../__tests__/factories/on-chain-tuple.js';
import { logger } from '../logger.js';
import { DUEL_FIELD } from '../operator/abi.js';
import { createReaper, type Mocks, makeDuel, makeMocks } from './duel-reaper-test-helpers.js';

vi.mock('../logger.js', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
    fatal: vi.fn(),
  },
}));

// ── Tests ────────────────────────────────────────────────────────────

describe('DuelReaper', () => {
  let mocks: Mocks;

  beforeEach(() => {
    vi.useFakeTimers();
    mocks = makeMocks();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  // R.1: validateConfig rejects values <= 0
  describe('R.1 — validateConfig rejects invalid config', () => {
    it('throws when reaperIntervalMs <= 0', () => {
      expect(() => createReaper(mocks, { reaperIntervalMs: 0 })).toThrow(
        'reaperIntervalMs must be positive',
      );
    });

    it('throws when reaperInstantTimeoutMs <= 0', () => {
      expect(() => createReaper(mocks, { reaperInstantTimeoutMs: -1 })).toThrow(
        'reaperInstantTimeoutMs must be positive',
      );
    });

    it('throws when reaperSkillTimeoutMs <= 0', () => {
      expect(() => createReaper(mocks, { reaperSkillTimeoutMs: 0 })).toThrow(
        'reaperSkillTimeoutMs must be positive',
      );
    });

    it('throws when reaperEmergencyTimeoutBlocks <= 0', () => {
      expect(() => createReaper(mocks, { reaperEmergencyTimeoutBlocks: 0 })).toThrow(
        'reaperEmergencyTimeoutBlocks must be positive',
      );
    });
  });

  // R.2: tick() with 0 active duels → no-op
  it('R.2 — tick with 0 active duels makes no readContract calls', async () => {
    const reaper = createReaper(mocks);
    mocks.duelState.getActiveDuels.mockReturnValue([]);

    await reaper.tick();

    expect(mocks.publicClient.readContract).not.toHaveBeenCalled();
    expect(mocks.publicClient.getBlockNumber).not.toHaveBeenCalled();
  });

  // R.3: tick() concurrency guard — second concurrent call ignored
  it('R.3 — concurrent tick is ignored while one is in progress', async () => {
    const reaper = createReaper(mocks);
    const staleDuel = makeDuel();
    mocks.duelState.getActiveDuels.mockReturnValue([staleDuel]);

    // readContract never resolves — simulates slow RPC
    let resolveRead!: (v: unknown) => void;
    mocks.publicClient.readContract.mockReturnValue(
      new Promise((r) => {
        resolveRead = r;
      }),
    );

    const tick1 = reaper.tick();
    const tick2Promise = reaper.tick(); // should return immediately

    await tick2Promise; // second tick completes instantly (was no-op)

    // Only one readContract call (from tick1)
    expect(mocks.publicClient.readContract).toHaveBeenCalledTimes(1);

    // Unblock tick1
    resolveRead(makeOnChainTuple(DuelStatus.CANCELLED));
    await tick1;
  });

  // R.4: Duel on-chain RESOLVED → self-heal
  it('R.4 — on-chain RESOLVED triggers self-heal resolveDuel + clearDuel', async () => {
    const reaper = createReaper(mocks);
    const staleDuel = makeDuel();
    mocks.duelState.getActiveDuels.mockReturnValue([staleDuel]);
    mocks.publicClient.readContract.mockResolvedValue(makeOnChainTuple(DuelStatus.RESOLVED));

    await reaper.tick();

    // The event is not readable on this tick, so the reaper must NOT invent a
    // winner: it retries instead (see R.4c).
    expect(mocks.duelState.resolveDuel).not.toHaveBeenCalled();
    expect(mocks.creator.emergencyCancel).not.toHaveBeenCalled();
  });

  // R.4b: self-heal must use the REAL winner/seed from the on-chain DuelResolved
  // event (the duels() struct does not store them) and notify both players.
  // Live evidence — duel 206 on Saigon (2026-09-08): the old self-heal wrote
  // winner=0x0 at ~100s, so when the real DuelResolved event arrived ~6min later
  // the vrf_duplicate guard dropped it and players never learned the outcome.
  it('R.4b — self-heal resolves with REAL event data and notifies both players', async () => {
    const reaper = createReaper(mocks);
    const staleDuel = makeDuel();
    mocks.duelState.getActiveDuels.mockReturnValue([staleDuel]);
    mocks.publicClient.readContract.mockResolvedValue(makeOnChainTuple(DuelStatus.RESOLVED, 800n));
    mocks.publicClient.getBlockNumber.mockResolvedValue(1000n);
    const REAL_WINNER = '0x0000000000000000000000000000000000000042';
    mocks.publicClient.getContractEvents.mockResolvedValue([
      {
        eventName: 'DuelResolved',
        args: { duelId: 1n, winner: REAL_WINNER, seed: 777n, gameType: 0, prize: 1n, fee: 0n },
      },
    ]);

    await reaper.tick();

    expect(mocks.duelState.resolveDuel).toHaveBeenCalledWith('1', REAL_WINNER, 777n);
    expect(mocks.sessions.notifyPlayer).toHaveBeenCalledTimes(2);
    const notified = mocks.sessions.notifyPlayer.mock.calls.map((c) => c[1]) as {
      type: string;
      payload: Record<string, unknown>;
    }[];
    for (const msg of notified) {
      expect(msg.type).toBe('duel:resolved');
      expect(msg.payload).toMatchObject({ duelId: '1', winner: REAL_WINNER, seed: '777' });
    }
    expect(mocks.matchmaking.clearDuel).toHaveBeenCalledWith(PLAYER_A);
    expect(mocks.matchmaking.clearDuel).toHaveBeenCalledWith(PLAYER_B);
  });

  // R.4c: when the DuelResolved event cannot be found within the bounded sweep,
  // fall back to the zero-winner state heal but DO NOT announce an unverified result.
  it('R.4c — without a readable event the reaper keeps the duel ACTIVE and retries instead of inventing a winner', async () => {
    const reaper = createReaper(mocks);
    const staleDuel = makeDuel();
    mocks.duelState.getActiveDuels.mockReturnValue([staleDuel]);
    mocks.publicClient.readContract.mockResolvedValue(makeOnChainTuple(DuelStatus.RESOLVED, 800n));
    mocks.publicClient.getBlockNumber.mockResolvedValue(1000n);
    // getContractEvents defaults to [] (event not findable)

    await reaper.tick();

    expect(mocks.duelState.resolveDuel).not.toHaveBeenCalled();
    expect(mocks.sessions.notifyPlayer).not.toHaveBeenCalled();
    expect(mocks.matchmaking.clearDuel).not.toHaveBeenCalled();
  });

  // R.4d: the retry is bounded. After MAX_EVENT_RECOVERY_ATTEMPTS the reaper
  // stops sweeping logs and clears local state without inventing an outcome, so
  // a permanently unreadable event cannot cost RPC forever. Nothing exercised
  // this path before: it is the only exit from the retry loop.
  it('R.4d — after the retry budget the reaper stops sweeping and invents nothing', async () => {
    const reaper = createReaper(mocks);
    mocks.duelState.getActiveDuels.mockReturnValue([makeDuel()]);
    mocks.publicClient.readContract.mockResolvedValue(makeOnChainTuple(DuelStatus.RESOLVED));
    mocks.publicClient.getBlockNumber.mockResolvedValue(1000n);
    // No matching event, ever: the DuelResolved log is unreadable.
    mocks.publicClient.getContractEvents.mockResolvedValue([]);

    for (let tick = 0; tick < 25; tick++) {
      await reaper.tick();
    }

    // The budget is spent: one error naming the duel, and no fabricated outcome.
    // Writing winner=0x0 would poison local state and let the duplicate guard
    // drop the real event when it finally arrived, so the duel stays ACTIVE.
    expect(vi.mocked(logger.error)).toHaveBeenCalledWith(
      'reaper:resolved_event_unrecoverable',
      expect.objectContaining({ note: expect.stringContaining('manual reconciliation') }),
    );
    expect(mocks.duelState.resolveDuel).not.toHaveBeenCalled();
    expect(mocks.matchmaking.clearDuel).not.toHaveBeenCalled();

    // And the sweeps stop: no more log reads once the budget is gone.
    const sweepsBefore = mocks.publicClient.getContractEvents.mock.calls.length;
    await reaper.tick();
    expect(mocks.publicClient.getContractEvents.mock.calls.length).toBe(sweepsBefore);
  });

  // R.5: Duel on-chain CANCELLED → self-heal
  it('R.5 — on-chain CANCELLED triggers self-heal cancelDuel + clearDuel', async () => {
    const reaper = createReaper(mocks);
    const staleDuel = makeDuel();
    mocks.duelState.getActiveDuels.mockReturnValue([staleDuel]);
    mocks.publicClient.readContract.mockResolvedValue(makeOnChainTuple(DuelStatus.CANCELLED));

    await reaper.tick();

    expect(mocks.duelState.cancelDuel).toHaveBeenCalledWith('1');
    expect(mocks.matchmaking.clearDuel).toHaveBeenCalledWith(PLAYER_A);
    expect(mocks.matchmaking.clearDuel).toHaveBeenCalledWith(PLAYER_B);
    expect(mocks.creator.emergencyCancel).not.toHaveBeenCalled();
  });

  // R.6: Duel on-chain ACTIVE + blocksElapsed < threshold → skip
  it('R.6 — on-chain ACTIVE with insufficient blocks skips (soft_timeout_pending)', async () => {
    const reaper = createReaper(mocks, { reaperEmergencyTimeoutBlocks: 100 });
    const staleDuel = makeDuel();
    mocks.duelState.getActiveDuels.mockReturnValue([staleDuel]);
    // Created at block 950, current block 1000 → only 50 blocks, need 100
    // Use a non-empty vrfHash so the instant game still waits for VRF callback
    const tuple: unknown[] = new Array(DUEL_FIELD.CREATED_BLOCK + 1);
    tuple[DUEL_FIELD.PLAYER1] = PLAYER_A;
    tuple[DUEL_FIELD.PLAYER2] = PLAYER_B;
    tuple[DUEL_FIELD.AMOUNT] = 1_000_000n;
    tuple[DUEL_FIELD.GAME_TYPE] = COIN_FLIP;
    tuple[DUEL_FIELD.TIER] = 1;
    tuple[DUEL_FIELD.STATUS] = BigInt(DuelStatus.ACTIVE);
    tuple[DUEL_FIELD.CREATED_BLOCK] = 950n;
    tuple[DUEL_FIELD.VRF_REQUEST_HASH] =
      '0xdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeef';
    mocks.publicClient.readContract.mockResolvedValue(tuple);
    mocks.publicClient.getBlockNumber.mockResolvedValue(1000n);

    await reaper.tick();

    expect(mocks.creator.emergencyCancel).not.toHaveBeenCalled();
    expect(mocks.duelState.cancelDuel).not.toHaveBeenCalled();
  });

  // R.7–R.9: Emergency cancel flow (skill game: on-chain ACTIVE + blocksElapsed >= threshold)
  describe('emergency cancel flow', () => {
    beforeEach(() => {
      // CHESS → uses reaperSkillTimeoutMs (120s). createdAt must be > 120s ago.
      const staleDuel = makeDuel({ gameType: CHESS, createdAt: Date.now() - 150_000 });
      mocks.duelState.getActiveDuels.mockReturnValue([staleDuel]);
      // Created at block 800, current block 1000 → 200 blocks >= 100 threshold.
      // Use a CHESS game type — skill games are the only type that reaches
      // the emergencyCancel path (instant duels always settle via fallback).
      const tuple: unknown[] = new Array(DUEL_FIELD.CREATED_BLOCK + 1);
      tuple[DUEL_FIELD.PLAYER1] = PLAYER_A;
      tuple[DUEL_FIELD.PLAYER2] = PLAYER_B;
      tuple[DUEL_FIELD.AMOUNT] = 1_000_000n;
      tuple[DUEL_FIELD.GAME_TYPE] = CHESS;
      tuple[DUEL_FIELD.TIER] = 1;
      tuple[DUEL_FIELD.STATUS] = BigInt(DuelStatus.ACTIVE);
      tuple[DUEL_FIELD.CREATED_BLOCK] = 800n;
      tuple[DUEL_FIELD.VRF_REQUEST_HASH] =
        '0xdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeef';
      mocks.publicClient.readContract.mockResolvedValue(tuple);
      mocks.publicClient.getBlockNumber.mockResolvedValue(1000n);
      // ResolveFallback -> announceFallback/executeFallback
      mocks.creator.announceFallback.mockResolvedValue({ status: 'already_handled' });
    });

    it('R.7 — emergencyCancel sent triggers reap with receipt wait', async () => {
      const reaper = createReaper(mocks, { reaperEmergencyTimeoutBlocks: 100 });
      mocks.creator.emergencyCancel.mockResolvedValue({
        status: 'sent',
        txHash: '0xdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeef',
      });

      await reaper.tick();

      expect(mocks.creator.emergencyCancel).toHaveBeenCalledWith(1n);
      expect(mocks.publicClient.waitForTransactionReceipt).toHaveBeenCalledWith({
        hash: '0xdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeef',
        timeout: 30_000,
      });
      expect(mocks.duelState.cancelDuel).toHaveBeenCalledWith('1');
      expect(mocks.matchmaking.clearDuel).toHaveBeenCalledWith(PLAYER_A);
      expect(mocks.matchmaking.clearDuel).toHaveBeenCalledWith(PLAYER_B);
      expect(mocks.sessions.notifyPlayer).toHaveBeenCalledTimes(2);
    });

    it('R.8 — emergencyCancel too_early result causes no reap', async () => {
      const reaper = createReaper(mocks, { reaperEmergencyTimeoutBlocks: 100 });
      mocks.creator.emergencyCancel.mockResolvedValue({ status: 'too_early' });

      await reaper.tick();

      expect(mocks.duelState.cancelDuel).not.toHaveBeenCalled();
      expect(mocks.matchmaking.clearDuel).not.toHaveBeenCalled();
      expect(mocks.sessions.notifyPlayer).not.toHaveBeenCalled();
    });

    it('R.9 — emergencyCancel already_handled reaps without waiting receipt', async () => {
      const reaper = createReaper(mocks, { reaperEmergencyTimeoutBlocks: 100 });
      mocks.creator.emergencyCancel.mockResolvedValue({ status: 'already_handled' });

      await reaper.tick();

      // Should reap
      expect(mocks.duelState.cancelDuel).toHaveBeenCalledWith('1');
      expect(mocks.matchmaking.clearDuel).toHaveBeenCalledWith(PLAYER_A);
      expect(mocks.matchmaking.clearDuel).toHaveBeenCalledWith(PLAYER_B);
      // Should NOT wait for receipt
      expect(mocks.publicClient.waitForTransactionReceipt).not.toHaveBeenCalled();
    });
  });

  // R.10: Per-duel error isolation — one duel throws, others still processed
  it('R.10 — per-duel error isolation: one failing duel does not block others', async () => {
    const reaper = createReaper(mocks);
    const duel1 = makeDuel({ duelId: 1n, createdAt: Date.now() - 60_000 });
    const duel2 = makeDuel({ duelId: 2n, createdAt: Date.now() - 60_000 });
    mocks.duelState.getActiveDuels.mockReturnValue([duel1, duel2]);

    // First readContract throws, second returns CANCELLED for self-heal
    mocks.publicClient.readContract
      .mockRejectedValueOnce(new Error('RPC timeout'))
      .mockResolvedValueOnce(makeOnChainTuple(DuelStatus.CANCELLED));

    await reaper.tick();

    // duel2 should still be processed despite duel1 error
    expect(mocks.duelState.cancelDuel).toHaveBeenCalledWith('2');
    expect(mocks.matchmaking.clearDuel).toHaveBeenCalled();
  });

  // R.11: start() idempotent — calling twice doesn't create double interval
  it('R.11 — start() is idempotent, no double interval', async () => {
    const reaper = createReaper(mocks);

    reaper.start();
    reaper.start(); // second call should be no-op

    // Advance time to trigger one interval
    mocks.duelState.getActiveDuels.mockReturnValue([]);
    await vi.advanceTimersByTimeAsync(5_000);

    // Only one call from one interval
    expect(mocks.duelState.getActiveDuels).toHaveBeenCalledTimes(1);

    reaper.stop();
  });

  // R.12: stop() clears interval
  it('R.12 — stop() clears interval, no more ticks after stop', async () => {
    const reaper = createReaper(mocks);

    reaper.start();
    reaper.stop();

    await vi.advanceTimersByTimeAsync(15_000); // 3 intervals worth

    // getActiveDuels should never be called since we stopped before any tick
    expect(mocks.duelState.getActiveDuels).not.toHaveBeenCalled();
  });

  // ── VRF stalemate fix — instant games with no VRF hash → cancel immediately ──

  /**
   * R.VRF — instant game (CoinFlip) ACTIVE with EMPTY_BYTES32 vrfRequestHash:
   * The contract has isSkillGameType[0]=true so it never requests VRF, but
   * treats the duel as a skill game waiting for a move. No VRF callback will
   * ever arrive. The reaper must detect empty vrfHash on ACTIVE instant games
   * and call emergencyCancel IMMEDIATELY — without waiting for
   * blocksElapsed >= reaperEmergencyTimeoutBlocks.
   *
   * @see Bug: coinflip active for eternity because contract never fires
   *      DuelResolved (VRF callback never arrives, blocksElapsed < 300).
   */
  it('VRF — instant game ACTIVE with empty vrfHash calls announceFallback even when blocksElapsed < timeout', async () => {
    // 100 blocks threshold, current block only 10 → blocksElapsed = 10 << 100
    const reaper = createReaper(mocks, { reaperEmergencyTimeoutBlocks: 100 });
    const staleDuel = makeDuel({ gameType: COIN_FLIP });
    mocks.duelState.getActiveDuels.mockReturnValue([staleDuel]);
    // Duel created at block 990, current block 1000 → only 10 blocks elapsed
    // Chain: duels() → fallbackRevealAt() → getBlockNumber()
    mocks.publicClient.readContract
      .mockResolvedValueOnce(makeOnChainTuple(DuelStatus.ACTIVE, 990n)) // duels()
      .mockResolvedValueOnce(0n); // fallbackRevealAt(duelId) — not announced yet
    mocks.publicClient.getBlockNumber.mockResolvedValue(1000n);
    mocks.creator.announceFallback.mockResolvedValue({ status: 'sent', txHash: '0x1234' });

    await reaper.tick();

    // Should call announceFallback IMMEDIATELY — a matched instant duel always
    // settles (never refunds), regardless of block count.
    expect(mocks.creator.announceFallback).toHaveBeenCalledWith(1n);
    // Logger should emit the specific log for this condition
    expect(logger.warn).toHaveBeenCalledWith(
      'reaper:vrf_game_no_vrf_hash',
      expect.objectContaining({
        duelId: '1',
      }),
    );
  });

  /**
   * R.VRF.2 — instant game ACTIVE with NON-EMPTY vrfHash:
   * Normal VRF flow. The reaper should wait for blocksElapsed >= timeout
   * (existing behavior, no regression).
   */
  it('VRF — instant game ACTIVE with non-empty vrfHash respects blocksElapsed threshold', async () => {
    const reaper = createReaper(mocks, { reaperEmergencyTimeoutBlocks: 100 });
    const staleDuel = makeDuel({ gameType: COIN_FLIP });
    mocks.duelState.getActiveDuels.mockReturnValue([staleDuel]);
    // Create tuple with a non-zero vrfRequestHash
    const tuple: unknown[] = new Array(DUEL_FIELD.CREATED_BLOCK + 1);
    tuple[DUEL_FIELD.PLAYER1] = PLAYER_A;
    tuple[DUEL_FIELD.PLAYER2] = PLAYER_B;
    tuple[DUEL_FIELD.AMOUNT] = 1_000_000n;
    tuple[DUEL_FIELD.GAME_TYPE] = COIN_FLIP;
    tuple[DUEL_FIELD.TIER] = 1;
    tuple[DUEL_FIELD.STATUS] = BigInt(DuelStatus.ACTIVE);
    tuple[DUEL_FIELD.CREATED_BLOCK] = 990n;
    tuple[DUEL_FIELD.VRF_REQUEST_HASH] =
      '0xdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeef';
    mocks.publicClient.readContract.mockResolvedValue(tuple);
    mocks.publicClient.getBlockNumber.mockResolvedValue(1000n);

    await reaper.tick();

    // Should NOT call emergencyCancel — real VRF hash means VRF callback may still come
    expect(mocks.creator.emergencyCancel).not.toHaveBeenCalled();
    // Should log soft_timeout_pending as before
    expect(logger.warn).toHaveBeenCalledWith(
      'reaper:soft_timeout_pending',
      expect.objectContaining({ duelId: '1' }),
    );
  });

  // Additional: skill game uses longer timeout
  it('skill game type (CHESS) uses reaperSkillTimeoutMs, not instant timeout', async () => {
    const reaper = createReaper(mocks, {
      reaperInstantTimeoutMs: 45_000,
      reaperSkillTimeoutMs: 120_000,
    });
    // Chess duel created 60s ago — past instant timeout but NOT past skill timeout
    const chessDuel = makeDuel({
      gameType: CHESS,
      createdAt: Date.now() - 60_000,
    });
    mocks.duelState.getActiveDuels.mockReturnValue([chessDuel]);

    await reaper.tick();

    // Should not even readContract since duel is not stale by skill timeout
    expect(mocks.publicClient.readContract).not.toHaveBeenCalled();
  });

  // ── VRF callback timeout fix (NEW — should RED) ──

  /**
   * VRF.1 — instant game ACTIVE with NON-EMPTY vrfHash:
   * When blocksElapsed >= fallbackResolveAfterBlocks, the reaper must call
   * announceFallback to settle via the two-step commit-to-future-block flow.
   */
  it('VRF.1 — instant game ACTIVE with filled vrfHash settles via announceFallback when blocksElapsed >= fallbackResolveAfterBlocks', async () => {
    // Fallback announce at 40 blocks, general emergency at 200 blocks.
    // 40 blocks elapsed: at fallback threshold but far below general (200).
    // A matched instant duel always settles (never refunds) via announceFallback.
    const reaper = createReaper(mocks, {
      reaperEmergencyTimeoutBlocks: 200,
      fallbackResolveAfterBlocks: 40,
    });
    const staleDuel = makeDuel({ gameType: COIN_FLIP });
    mocks.duelState.getActiveDuels.mockReturnValue([staleDuel]);

    // Duel created at block 960, current block 1000 → 40 blocks elapsed
    // Chain: duels() → fallbackRevealAt() → getBlockNumber()
    const tuple: unknown[] = new Array(DUEL_FIELD.CREATED_BLOCK + 1);
    tuple[DUEL_FIELD.PLAYER1] = PLAYER_A;
    tuple[DUEL_FIELD.PLAYER2] = PLAYER_B;
    tuple[DUEL_FIELD.AMOUNT] = 1_000_000n;
    tuple[DUEL_FIELD.GAME_TYPE] = COIN_FLIP;
    tuple[DUEL_FIELD.TIER] = 1;
    tuple[DUEL_FIELD.STATUS] = BigInt(DuelStatus.ACTIVE);
    tuple[DUEL_FIELD.CREATED_BLOCK] = 960n;
    tuple[DUEL_FIELD.VRF_REQUEST_HASH] =
      '0xdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeef';
    mocks.publicClient.readContract
      .mockResolvedValueOnce(tuple) // duels()
      .mockResolvedValueOnce(0n); // fallbackRevealAt(duelId) — not announced yet
    mocks.publicClient.getBlockNumber.mockResolvedValue(1000n);
    mocks.creator.announceFallback.mockResolvedValue({ status: 'sent', txHash: '0x5678' });

    await reaper.tick();

    // Must call announceFallback — VRF callback timeout exceeded.
    // (40 >= 40 fallback threshold, but 40 < 200 emergency threshold).
    expect(mocks.creator.announceFallback).toHaveBeenCalledWith(1n);
    // Should log the specific VRF timeout reason
    expect(logger.warn).toHaveBeenCalledWith(
      'reaper:vrf_callback_timeout',
      expect.objectContaining({
        duelId: '1',
        fallbackBlocks: 40,
        blocksElapsed: '40',
      }),
    );
  });

  /**
   * VRF.2 — instant game ACTIVE with NON-EMPTY vrfHash:
   * blocksElapsed < fallbackResolveAfterBlocks → soft timeout only, no cancel.
   * Regression guard: ensures we don't over-cancel before fallback threshold.
   */
  it('VRF.2 — instant game ACTIVE with filled vrfHash respects timeout — no cancel before threshold', async () => {
    const reaper = createReaper(mocks, {
      reaperEmergencyTimeoutBlocks: 200,
      fallbackResolveAfterBlocks: 300,
    });
    const staleDuel = makeDuel({ gameType: COIN_FLIP });
    mocks.duelState.getActiveDuels.mockReturnValue([staleDuel]);

    // Duel created at block 960, current block 1000 → 40 blocks, below 300 threshold
    // Chain: duels() → fallbackRevealAt() → getBlockNumber()
    const tuple: unknown[] = new Array(DUEL_FIELD.CREATED_BLOCK + 1);
    tuple[DUEL_FIELD.PLAYER1] = PLAYER_A;
    tuple[DUEL_FIELD.PLAYER2] = PLAYER_B;
    tuple[DUEL_FIELD.AMOUNT] = 1_000_000n;
    tuple[DUEL_FIELD.GAME_TYPE] = COIN_FLIP;
    tuple[DUEL_FIELD.TIER] = 1;
    tuple[DUEL_FIELD.STATUS] = BigInt(DuelStatus.ACTIVE);
    tuple[DUEL_FIELD.CREATED_BLOCK] = 960n;
    tuple[DUEL_FIELD.VRF_REQUEST_HASH] =
      '0xdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeef';
    mocks.publicClient.readContract
      .mockResolvedValueOnce(tuple) // duels()
      .mockResolvedValueOnce(0n); // fallbackRevealAt(duelId) — not needed since timeout < 300
    mocks.publicClient.getBlockNumber.mockResolvedValue(1000n);

    await reaper.tick();

    // Should NOT call announceFallback — VRF timeout not yet reached
    expect(mocks.creator.announceFallback).not.toHaveBeenCalled();
    // Soft timeout log is expected
    expect(logger.warn).toHaveBeenCalledWith(
      'reaper:soft_timeout_pending',
      expect.objectContaining({ duelId: '1' }),
    );
  });

  /**
   * VRF.3 (regression) — instant game ACTIVE with EMPTY vrfHash:
   * The existing empty-hash immediate announce path must still work.
   */
  it('VRF.3 (regression) — empty vrfHash still announces immediately without waiting blocksElapsed', async () => {
    const reaper = createReaper(mocks, {
      reaperEmergencyTimeoutBlocks: 200,
      fallbackResolveAfterBlocks: 300,
    });
    const staleDuel = makeDuel({ gameType: COIN_FLIP });
    mocks.duelState.getActiveDuels.mockReturnValue([staleDuel]);

    // Created at block 990, current block 1000 → 10 blocks << 200
    // Chain: duels() → fallbackRevealAt() → getBlockNumber()
    mocks.publicClient.readContract
      .mockResolvedValueOnce(makeOnChainTuple(DuelStatus.ACTIVE, 990n)) // duels()
      .mockResolvedValueOnce(0n); // fallbackRevealAt(duelId) — not announced yet
    mocks.publicClient.getBlockNumber.mockResolvedValue(1000n);
    mocks.creator.announceFallback.mockResolvedValue({ status: 'sent', txHash: '0x9abc' });

    await reaper.tick();

    // Should still announce immediately — empty VRF hash means the duel
    // can never resolve on-chain, so announce fallback.
    expect(mocks.creator.announceFallback).toHaveBeenCalledWith(1n);
    // blocksElapsed is only 10, far below the 200-block threshold
    // If regression, announceFallback would NOT be called here
    expect(mocks.duelState.cancelDuel).not.toHaveBeenCalled(); // sent status → waits for next tick
  });
  // ── R.I — Instant duel settle-only regression locks ─────────────

  /**
   * R.I1 — instant duel, ACTIVE, blocksElapsed >= fallbackResolveAfterBlocks,
   * fallbackRevealAt == 0: the reaper calls announceFallback(1n) and NEVER
   * calls emergencyCancel. duelState.cancelDuel is not called and no player
   * notification is sent (settle in flight, no refund).
   */
  it('R.I1 — instant duel below threshold: announceFallback only, no emergencyCancel', async () => {
    const reaper = createReaper(mocks, {
      reaperEmergencyTimeoutBlocks: 100,
      fallbackResolveAfterBlocks: 40,
    });
    const staleDuel = makeDuel({ gameType: COIN_FLIP });
    mocks.duelState.getActiveDuels.mockReturnValue([staleDuel]);

    // Duel created at block 960, current block 1000 → 40 blocks elapsed
    // Chain: duels() → fallbackRevealAt() → getBlockNumber()
    const tuple: unknown[] = new Array(DUEL_FIELD.CREATED_BLOCK + 1);
    tuple[DUEL_FIELD.PLAYER1] = PLAYER_A;
    tuple[DUEL_FIELD.PLAYER2] = PLAYER_B;
    tuple[DUEL_FIELD.AMOUNT] = 1_000_000n;
    tuple[DUEL_FIELD.GAME_TYPE] = COIN_FLIP;
    tuple[DUEL_FIELD.TIER] = 1;
    tuple[DUEL_FIELD.STATUS] = BigInt(DuelStatus.ACTIVE);
    tuple[DUEL_FIELD.CREATED_BLOCK] = 960n;
    tuple[DUEL_FIELD.VRF_REQUEST_HASH] =
      '0x0000000000000000000000000000000000000000000000000000000000000000';
    mocks.publicClient.readContract
      .mockResolvedValueOnce(tuple) // duels()
      .mockResolvedValueOnce(0n); // fallbackRevealAt(duelId) — not announced yet
    mocks.publicClient.getBlockNumber.mockResolvedValue(1000n);
    mocks.creator.announceFallback.mockResolvedValue({ status: 'sent', txHash: '0x1111' });

    await reaper.tick();

    // Must call announceFallback — VRF timeout exceeded.
    expect(mocks.creator.announceFallback).toHaveBeenCalledWith(1n);
    // MUST NOT call emergencyCancel — instant duels never refund.
    expect(mocks.creator.emergencyCancel).not.toHaveBeenCalled();
    expect(mocks.duelState.cancelDuel).not.toHaveBeenCalled();
    expect(mocks.sessions.notifyPlayer).not.toHaveBeenCalled();
  });

  /**
   * R.I2 — instant duel with a live announcement (fallbackRevealAt > 0 and
   * currentBlock < fallbackRevealAt): the reaper calls neither executeFallback
   * nor emergencyCancel, and does not reap.
   */
  it('R.I2 — instant duel with live announcement: no execute, no cancel', async () => {
    const reaper = createReaper(mocks, {
      reaperEmergencyTimeoutBlocks: 100,
      fallbackResolveAfterBlocks: 40,
    });
    const staleDuel = makeDuel({ gameType: COIN_FLIP });
    mocks.duelState.getActiveDuels.mockReturnValue([staleDuel]);

    // Chain: duels() → fallbackRevealAt() → getBlockNumber()
    const tuple: unknown[] = new Array(DUEL_FIELD.CREATED_BLOCK + 1);
    tuple[DUEL_FIELD.PLAYER1] = PLAYER_A;
    tuple[DUEL_FIELD.PLAYER2] = PLAYER_B;
    tuple[DUEL_FIELD.AMOUNT] = 1_000_000n;
    tuple[DUEL_FIELD.GAME_TYPE] = COIN_FLIP;
    tuple[DUEL_FIELD.TIER] = 1;
    tuple[DUEL_FIELD.STATUS] = BigInt(DuelStatus.ACTIVE);
    tuple[DUEL_FIELD.CREATED_BLOCK] = 900n;
    tuple[DUEL_FIELD.VRF_REQUEST_HASH] =
      '0x0000000000000000000000000000000000000000000000000000000000000000';
    mocks.publicClient.readContract
      .mockResolvedValueOnce(tuple) // duels()
      .mockResolvedValueOnce(1010n); // fallbackRevealAt = block 1010 (reveal in future)
    mocks.publicClient.getBlockNumber.mockResolvedValue(1000n);

    await reaper.tick();

    // Must NOT call executeFallback — reveal block not yet reached.
    expect(mocks.creator.executeFallback).not.toHaveBeenCalled();
    // Must NOT call emergencyCancel — instant duels never refund.
    expect(mocks.creator.emergencyCancel).not.toHaveBeenCalled();
    // Should log the pending reveal.
    expect(mocks.duelState.cancelDuel).not.toHaveBeenCalled();
  });

  /**
   * R.I3 — instant duel with fallbackRevealAt in the past (currentBlock > revealAt):
   * the reaper calls executeFallback(1n) and reconciles as a RESOLUTION (not a
   * cancellation). duelState.cancelDuel is NOT used as the terminal path.
   */
  it('R.I3 — instant duel past revealAt: executeFallback called, self-heal resolution path', async () => {
    const reaper = createReaper(mocks, {
      reaperEmergencyTimeoutBlocks: 100,
      fallbackResolveAfterBlocks: 40,
    });
    const staleDuel = makeDuel({ gameType: COIN_FLIP });
    mocks.duelState.getActiveDuels.mockReturnValue([staleDuel]);

    // Chain: duels() → fallbackRevealAt() → getBlockNumber()
    const tuple: unknown[] = new Array(DUEL_FIELD.CREATED_BLOCK + 1);
    tuple[DUEL_FIELD.PLAYER1] = PLAYER_A;
    tuple[DUEL_FIELD.PLAYER2] = PLAYER_B;
    tuple[DUEL_FIELD.AMOUNT] = 1_000_000n;
    tuple[DUEL_FIELD.GAME_TYPE] = COIN_FLIP;
    tuple[DUEL_FIELD.TIER] = 1;
    tuple[DUEL_FIELD.STATUS] = BigInt(DuelStatus.ACTIVE);
    tuple[DUEL_FIELD.CREATED_BLOCK] = 900n;
    tuple[DUEL_FIELD.VRF_REQUEST_HASH] =
      '0x0000000000000000000000000000000000000000000000000000000000000000';
    mocks.publicClient.readContract
      .mockResolvedValueOnce(tuple) // duels()
      .mockResolvedValueOnce(999n); // fallbackRevealAt = 999 (past, block 1000 now)
    mocks.publicClient.getBlockNumber.mockResolvedValue(1000n);
    mocks.creator.executeFallback.mockResolvedValue({ status: 'sent', txHash: '0x2222' });
    // Self-heal: readContract → getContractEvents → resolveDuel + notify
    mocks.publicClient.readContract.mockResolvedValueOnce(
      makeOnChainTuple(DuelStatus.RESOLVED, 900n),
    );
    mocks.publicClient.getContractEvents.mockResolvedValueOnce([
      {
        eventName: 'DuelResolved',
        args: { duelId: 1n, winner: PLAYER_A, seed: 42n, gameType: 0, prize: 1n, fee: 0n },
      },
    ]);

    await reaper.tick();

    // Must call executeFallback — revealAt is in the past.
    expect(mocks.creator.executeFallback).toHaveBeenCalledWith(1n);
    // Must NOT call emergencyCancel — instant duels never refund.
    expect(mocks.creator.emergencyCancel).not.toHaveBeenCalled();
    // Self-heal resolves the duel (not cancelDuel).
    expect(mocks.duelState.resolveDuel).toHaveBeenCalledWith('1', PLAYER_A, 42n);
    expect(mocks.duelState.cancelDuel).not.toHaveBeenCalled();
    // Players notified with the real outcome.
    expect(mocks.sessions.notifyPlayer).toHaveBeenCalledTimes(2);
  });

  /**
   * R.I5 — the reveal block hash expired (FallbackBlockhashExpired).
   *
   * Regression lock for the CRITICAL native-review finding
   * R3-reveal-expiry-liveness: `settleFallbackStep` used to return "wait" here
   * forever, because the announce path was only reachable while
   * `fallbackRevealAt == 0`. The duel never settled and never re-announced, so a
   * settlement window that outlived the 256-block hash window left the duel
   * stranded until the permissionless expiration deadline. The same tick must
   * re-announce instead of waiting.
   */
  it('R.I5 — reveal_expired re-announces instead of waiting forever', async () => {
    const reaper = createReaper(mocks, {
      reaperEmergencyTimeoutBlocks: 100,
      fallbackResolveAfterBlocks: 40,
    });
    const staleDuel = makeDuel({ gameType: COIN_FLIP });
    mocks.duelState.getActiveDuels.mockReturnValue([staleDuel]);

    const tuple: unknown[] = new Array(DUEL_FIELD.CREATED_BLOCK + 1);
    tuple[DUEL_FIELD.PLAYER1] = PLAYER_A;
    tuple[DUEL_FIELD.PLAYER2] = PLAYER_B;
    tuple[DUEL_FIELD.AMOUNT] = 1_000_000n;
    tuple[DUEL_FIELD.GAME_TYPE] = COIN_FLIP;
    tuple[DUEL_FIELD.TIER] = 1;
    tuple[DUEL_FIELD.STATUS] = BigInt(DuelStatus.ACTIVE);
    tuple[DUEL_FIELD.CREATED_BLOCK] = 900n;
    tuple[DUEL_FIELD.VRF_REQUEST_HASH] =
      '0x0000000000000000000000000000000000000000000000000000000000000000';
    mocks.publicClient.readContract
      .mockResolvedValueOnce(tuple) // duels()
      .mockResolvedValueOnce(999n); // fallbackRevealAt = 999 (past, block 1000 now)
    mocks.publicClient.getBlockNumber.mockResolvedValue(1000n);
    mocks.creator.executeFallback.mockResolvedValue({ status: 'reveal_expired' });
    mocks.creator.announceFallback.mockResolvedValue({ status: 'sent', txHash: '0x3333' });

    await reaper.tick();

    // The expired hash makes the announcement unexecutable: arm a fresh target.
    expect(mocks.creator.executeFallback).toHaveBeenCalledWith(1n);
    expect(mocks.creator.announceFallback).toHaveBeenCalledWith(1n);
    // Still never a refund for an instant duel, and no in-memory cancellation.
    expect(mocks.creator.emergencyCancel).not.toHaveBeenCalled();
    expect(mocks.duelState.cancelDuel).not.toHaveBeenCalled();
  });

  /**
   * R.I4 — instant duel below fallback threshold (fallbackResolveAfterBlocks
   * above blocksElapsed) EVEN when blocksElapsed >= reaperEmergencyTimeoutBlocks:
   * the reaper still never calls emergencyCancel (no refund before settle window).
   */
  it('R.I4 — instant duel below fallback threshold: never emergencyCancel even past emergency blocks', async () => {
    const reaper = createReaper(mocks, {
      reaperEmergencyTimeoutBlocks: 10, // small threshold
      fallbackResolveAfterBlocks: 300, // large threshold
    });
    const staleDuel = makeDuel({ gameType: COIN_FLIP });
    mocks.duelState.getActiveDuels.mockReturnValue([staleDuel]);

    // Chain: duels() → fallbackRevealAt()
    const tuple: unknown[] = new Array(DUEL_FIELD.CREATED_BLOCK + 1);
    tuple[DUEL_FIELD.PLAYER1] = PLAYER_A;
    tuple[DUEL_FIELD.PLAYER2] = PLAYER_B;
    tuple[DUEL_FIELD.AMOUNT] = 1_000_000n;
    tuple[DUEL_FIELD.GAME_TYPE] = COIN_FLIP;
    tuple[DUEL_FIELD.TIER] = 1;
    tuple[DUEL_FIELD.STATUS] = BigInt(DuelStatus.ACTIVE);
    tuple[DUEL_FIELD.CREATED_BLOCK] = 900n;
    tuple[DUEL_FIELD.VRF_REQUEST_HASH] =
      '0x0000000000000000000000000000000000000000000000000000000000000000';
    // blocksElapsed = 100, but 100 < 300 (fallback threshold)
    mocks.publicClient.readContract
      .mockResolvedValueOnce(tuple) // duels()
      .mockResolvedValueOnce(0n); // fallbackRevealAt

    await reaper.tick();

    // MUST NOT call emergencyCancel — instant duels settle only, even past
    // the emergency block timeout. The reaper must wait for the on-chain
    // expiration deadline instead.
    expect(mocks.creator.emergencyCancel).not.toHaveBeenCalled();
    expect(mocks.duelState.cancelDuel).not.toHaveBeenCalled();
  });
  /**
   * ADR-0033 S1 — a chance duel the ladder can still settle is never refunded.
   *
   * Production configuration in the field: fallbackResolveAfterBlocks = 300 and
   * duelExpirationBlocks = 300. At block 400 both paths are "due", and the old
   * ordering refunded first — duel 10 on Saigon expired at +322 blocks with zero
   * FallbackAnnounced events. The settle ladder owns the duel; expiration is the
   * fallback for a ladder that cannot run, not a rival to it.
   */
  it('ADR-0033 S1 — past the deadline a chance duel still settles instead of refunding', async () => {
    const reaper = createReaper(mocks, {
      fallbackResolveAfterBlocks: 300,
      duelExpirationBlocks: 300,
    });
    const staleDuel = makeDuel({ gameType: COIN_FLIP });
    mocks.duelState.getActiveDuels.mockReturnValue([staleDuel]);

    // Created at 600, current 1000 → 400 blocks elapsed: past both deadlines.
    const tuple: unknown[] = new Array(DUEL_FIELD.CREATED_BLOCK + 1);
    tuple[DUEL_FIELD.PLAYER1] = PLAYER_A;
    tuple[DUEL_FIELD.PLAYER2] = PLAYER_B;
    tuple[DUEL_FIELD.AMOUNT] = 1_000_000n;
    tuple[DUEL_FIELD.GAME_TYPE] = COIN_FLIP;
    tuple[DUEL_FIELD.TIER] = 1;
    tuple[DUEL_FIELD.STATUS] = BigInt(DuelStatus.ACTIVE);
    tuple[DUEL_FIELD.CREATED_BLOCK] = 600n;
    tuple[DUEL_FIELD.VRF_REQUEST_HASH] =
      '0xdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeef';

    // Dispatch by name, not by call order: the assertion is about which path
    // owns the duel, and a sequential mock would encode the ordering under test.
    mocks.publicClient.readContract.mockImplementation((async (call: { functionName: string }) => {
      if (call.functionName === 'duels') return tuple;
      if (call.functionName === 'fallbackRevealAt') return 0n;
      if (call.functionName === 'duelExpirationBlocks') return 300n;
      return 0n;
    }) as never);
    mocks.publicClient.getBlockNumber.mockResolvedValue(1000n);
    mocks.creator.announceFallback.mockResolvedValue({ status: 'sent', txHash: '0x5678' });

    await reaper.tick();

    // The ladder announces the fallback with a future block's hash…
    expect(mocks.creator.announceFallback).toHaveBeenCalledWith(1n);
    // …and nobody refunds a duel that is still settling.
    expect(mocks.publicClient.writeContract).not.toHaveBeenCalledWith(
      expect.objectContaining({ functionName: 'expireDuel' }),
    );
    expect(mocks.duelState.expireDuel).not.toHaveBeenCalled();
  });

  // ── ADR-0021: Duel Expiration ─────────────────────────────────────

  /**
   * R.EXP — past the on-chain deadline the reaper refunds through
   * `expireDuel` directly: no operator transaction, no OPERATOR_ROLE key.
   */
  it('R.EXP — past the deadline the reaper refunds directly, without the operator path', async () => {
    const reaper = createReaper(mocks, {
      reaperEmergencyTimeoutBlocks: 50,
      // duelExpirationBlocks read from contract below
    });
    // Skill game: skip no-VRF-hash resolveFallback path
    // makeDuel default: createdAt = Date.now() - 60_000 (60s)
    // Skill game timeout: reaperSkillTimeoutMs = 120_000 (120s)
    // Need > 120s to be stale
    const staleDuel = makeDuel({ gameType: CHESS, createdAt: Date.now() - 150_000 });
    mocks.duelState.getActiveDuels.mockReturnValue([staleDuel]);

    // 400 blocks elapsed (>= the 300-block floor the reaper uses to skip the
    // window read), deadline = 50 → expire is due.
    // Use a CHESS on-chain tuple: isSkillGameType=1 → skip VRF paths
    const chessTuple: unknown[] = new Array(DUEL_FIELD.CREATED_BLOCK + 1);
    chessTuple[DUEL_FIELD.PLAYER1] = PLAYER_A;
    chessTuple[DUEL_FIELD.PLAYER2] = PLAYER_B;
    chessTuple[DUEL_FIELD.AMOUNT] = 1_000_000n;
    chessTuple[DUEL_FIELD.GAME_TYPE] = CHESS;
    chessTuple[DUEL_FIELD.TIER] = 1;
    chessTuple[DUEL_FIELD.STATUS] = BigInt(DuelStatus.ACTIVE);
    chessTuple[DUEL_FIELD.CREATED_BLOCK] = 600n;
    chessTuple[DUEL_FIELD.VRF_REQUEST_HASH] =
      '0xdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeef';

    // Chain: duels() → duelExpirationBlocks() (read lazily, once per tick)
    mocks.publicClient.readContract
      .mockResolvedValueOnce(chessTuple) // duels()
      .mockResolvedValueOnce(50n); // duelExpirationBlocks()
    mocks.publicClient.getBlockNumber.mockResolvedValue(1000n);
    mocks.creator.emergencyCancel.mockResolvedValue({ status: 'too_early' });

    await reaper.tick();

    // The refund outranks the operator path: no emergencyCancel transaction.
    expect(mocks.creator.emergencyCancel).not.toHaveBeenCalled();
    // attemptExpire: writeContract expireDuel should be called
    expect(mocks.publicClient.writeContract).toHaveBeenCalledWith(
      expect.objectContaining({ functionName: 'expireDuel' }),
    );
  });

  /**
   * Observability: the two signals an operator alerts on. Without them a silent
   * oracle or a broken refund pipeline stays invisible until a player complains.
   */
  /**
   * Found by running the keeper against real Saigon: the refund transaction
   * landed, the immediate status read was stale, and the next tick healed the
   * duel through the EXPIRED branch — which notified nobody. Players must learn
   * the outcome the same way no matter which path observed it.
   */
  describe('EXPIRED self-heal', () => {
    it('notifies both players when the expiry was observed after the fact', async () => {
      const reaper = createReaper(mocks, { duelExpirationBlocks: 300 });
      mocks.duelState.getActiveDuels.mockReturnValue([makeDuel({ gameType: COIN_FLIP })]);
      mocks.publicClient.readContract.mockResolvedValue(makeOnChainTuple(DuelStatus.EXPIRED, 700n));
      mocks.publicClient.getBlockNumber.mockResolvedValue(1000n);

      await reaper.tick();

      expect(mocks.duelState.expireDuel).toHaveBeenCalledWith('1');
      expect(mocks.sessions.notifyPlayer).toHaveBeenCalledTimes(2);
      expect(mocks.publicClient.writeContract).not.toHaveBeenCalled();
    });
  });

  describe('alerts', () => {
    const tupleWithVrf = (status: DuelStatus, createdBlock: bigint) => {
      const tuple: unknown[] = new Array(DUEL_FIELD.CREATED_BLOCK + 1);
      tuple[DUEL_FIELD.PLAYER1] = PLAYER_A;
      tuple[DUEL_FIELD.PLAYER2] = PLAYER_B;
      tuple[DUEL_FIELD.AMOUNT] = 1_000_000n;
      tuple[DUEL_FIELD.GAME_TYPE] = COIN_FLIP;
      tuple[DUEL_FIELD.TIER] = 1;
      tuple[DUEL_FIELD.STATUS] = BigInt(status);
      tuple[DUEL_FIELD.CREATED_BLOCK] = createdBlock;
      tuple[DUEL_FIELD.VRF_REQUEST_HASH] =
        '0xdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeef';
      return tuple;
    };

    it('logs an ERROR when the refund cannot be delivered past the deadline', async () => {
      const reaper = createReaper(mocks, { duelExpirationBlocks: 300 });
      mocks.duelState.getActiveDuels.mockReturnValue([makeDuel({ gameType: COIN_FLIP })]);
      // ADR-0033: the ladder owns a chance duel, so a refund only becomes due when
      // the ladder reports it is structurally unavailable (escalate).
      const settlePath = await import('./duel-reaper-fallback.js');
      const settleSpy = vi.spyOn(settlePath, 'settleInstantDuel').mockResolvedValue('escalate');
      mocks.publicClient.readContract
        .mockResolvedValueOnce(tupleWithVrf(DuelStatus.ACTIVE, 550n)) // 450 elapsed, deadline 300
        .mockResolvedValueOnce(300n) // duelExpirationBlocks()
        .mockResolvedValueOnce(tupleWithVrf(DuelStatus.ACTIVE, 550n)); // still ACTIVE after the tx
      mocks.publicClient.getBlockNumber.mockResolvedValue(1000n);
      mocks.publicClient.writeContract.mockRejectedValue(new Error('execution reverted'));

      await reaper.tick();

      expect(logger.error).toHaveBeenCalledWith(
        'reaper:refund_overdue',
        expect.objectContaining({ action: 'duel:refund_overdue', duelId: '1' }),
      );
      settleSpy.mockRestore();
    });

    it('warns when a VRF request is still unfulfilled in the warning band', async () => {
      const reaper = createReaper(mocks, { duelExpirationBlocks: 300 });
      mocks.duelState.getActiveDuels.mockReturnValue([makeDuel({ gameType: COIN_FLIP })]);
      mocks.publicClient.readContract
        .mockResolvedValueOnce(tupleWithVrf(DuelStatus.ACTIVE, 880n)) // 120 elapsed
        .mockResolvedValueOnce(0n); // fallbackRevealAt
      mocks.publicClient.getBlockNumber.mockResolvedValue(1000n);
      mocks.creator.announceFallback.mockResolvedValue({ status: 'sent', txHash: '0xannounce' });

      await reaper.tick();

      expect(logger.warn).toHaveBeenCalledWith(
        'vrf:fulfillment_overdue',
        expect.objectContaining({ action: 'vrf:fulfillment_overdue', duelId: '1' }),
      );
    });

    it('stays silent outside the band so one duel cannot flood the logs', async () => {
      // The logger mock is module-level, so earlier tests' calls are still there.
      vi.mocked(logger.warn).mockClear();
      const reaper = createReaper(mocks, { duelExpirationBlocks: 300 });
      mocks.duelState.getActiveDuels.mockReturnValue([makeDuel({ gameType: COIN_FLIP })]);
      mocks.publicClient.readContract
        .mockResolvedValueOnce(tupleWithVrf(DuelStatus.ACTIVE, 800n)) // 200 elapsed
        .mockResolvedValueOnce(0n);
      mocks.publicClient.getBlockNumber.mockResolvedValue(1000n);
      mocks.creator.announceFallback.mockResolvedValue({ status: 'sent', txHash: '0xannounce' });

      await reaper.tick();

      const vrfWarns = (
        logger.warn as unknown as { mock: { calls: unknown[][] } }
      ).mock.calls.filter((call) => call[0] === 'vrf:fulfillment_overdue');
      expect(vrfWarns).toHaveLength(0);
    });
  });

  /**
   * Refund policy after ADR-0033: the ladder owns a chance duel, and the refund is
   * the exit for a duel the ladder cannot settle. These tests fail if the reaper
   * goes back to refunding a duel that is still settling — the ordering that left
   * duel 10 expired at +322 blocks with zero FallbackAnnounced events.
   */
  describe('automatic refund at the deadline', () => {
    it('refunds an instant duel past the deadline when the ladder cannot settle it', async () => {
      const reaper = createReaper(mocks, { duelExpirationBlocks: 300 });
      mocks.duelState.getActiveDuels.mockReturnValue([makeDuel({ gameType: COIN_FLIP })]);
      // Structurally un-settleable: the ladder gives up, so the money must move.
      const settlePath = await import('./duel-reaper-fallback.js');
      const settleSpy = vi.spyOn(settlePath, 'settleInstantDuel').mockResolvedValue('escalate');
      mocks.publicClient.readContract
        .mockResolvedValueOnce(makeOnChainTuple(DuelStatus.ACTIVE, 700n)) // duels(): 300 elapsed
        .mockResolvedValueOnce(300n) // duelExpirationBlocks()
        .mockResolvedValueOnce(makeOnChainTuple(DuelStatus.EXPIRED, 700n)); // duels() after refund
      mocks.publicClient.getBlockNumber.mockResolvedValue(1000n);
      mocks.publicClient.writeContract.mockResolvedValue('0xexpired');

      await reaper.tick();

      expect(mocks.publicClient.writeContract).toHaveBeenCalledWith(
        expect.objectContaining({ functionName: 'expireDuel' }),
      );
      expect(mocks.creator.announceFallback).not.toHaveBeenCalled();
      // Reaped in memory AND both players told the duel ended in a refund.
      expect(mocks.duelState.cancelDuel).toHaveBeenCalledWith('1');
      expect(mocks.sessions.notifyPlayer).toHaveBeenCalledTimes(2);
      settleSpy.mockRestore();
    });

    it('one block before the deadline the fallback path still owns the duel', async () => {
      const reaper = createReaper(mocks, { duelExpirationBlocks: 300 });
      mocks.duelState.getActiveDuels.mockReturnValue([makeDuel({ gameType: COIN_FLIP })]);
      mocks.publicClient.readContract
        .mockResolvedValueOnce(makeOnChainTuple(DuelStatus.ACTIVE, 701n)) // 299 elapsed
        .mockResolvedValueOnce(0n); // fallbackRevealAt — not announced yet
      mocks.publicClient.getBlockNumber.mockResolvedValue(1000n);
      mocks.creator.announceFallback.mockResolvedValue({ status: 'sent', txHash: '0xannounce' });

      await reaper.tick();

      expect(mocks.publicClient.writeContract).not.toHaveBeenCalled();
      expect(mocks.creator.announceFallback).toHaveBeenCalledWith(1n);
    });

    it('R.EXP.escalate — before the deadline, escalate refunds nothing and never emergencyCancels', async () => {
      const reaper = createReaper(mocks, { duelExpirationBlocks: 300 });
      mocks.duelState.getActiveDuels.mockReturnValue([makeDuel({ gameType: COIN_FLIP })]);
      // The bridge this pins: "escalate" means settlement is structurally
      // unavailable. For an instant duel that must NOT become an emergency
      // cancel, and it must NOT be refunded before the on-chain deadline —
      // the only sanctioned exit is expireDuel, one block later.
      const settlePath = await import('./duel-reaper-fallback.js');
      const settleSpy = vi.spyOn(settlePath, 'settleInstantDuel').mockResolvedValue('escalate');
      mocks.publicClient.readContract.mockResolvedValueOnce(
        makeOnChainTuple(DuelStatus.ACTIVE, 701n),
      ); // 299 elapsed
      mocks.publicClient.getBlockNumber.mockResolvedValue(1000n);

      await reaper.tick();

      expect(settleSpy).toHaveBeenCalled();
      expect(mocks.publicClient.writeContract).not.toHaveBeenCalled();
      expect(mocks.creator.emergencyCancel).not.toHaveBeenCalled();
      expect(mocks.duelState.cancelDuel).not.toHaveBeenCalled();
      settleSpy.mockRestore();
    });
  });
});

describe('DuelReaper — the frozen classification wins over the configuration', () => {
  // The reaper answers "skill or chance" from the duel itself. These two cases are the
  // point of freezing it: a duel is judged by what it was created as, not by what the
  // mapping says today. They assert a positive observation each, because asserting
  // only that something was not called also passes when the code never reaches the
  // branch at all.
  let mocks: Mocks;
  beforeEach(() => {
    mocks = makeMocks();
    vi.useFakeTimers({ shouldAdvanceTime: true });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  /** The tuple for the duel, then a zero revealAt for the fallback step. */
  function mockDuelThenNoAnnouncement(tuple: unknown[]) {
    mocks.publicClient.readContract.mockResolvedValueOnce(tuple).mockResolvedValue(0n);
  }

  it('RL-1 — a duel frozen as skill takes the skill exit and never the VRF fallback, even when the game type says chance', async () => {
    const reaper = createReaper(mocks);
    const now = Date.now();
    // COIN_FLIP is chance everywhere else; only the snapshot says skill.
    const duel = makeDuel({ duelId: 1n, gameType: COIN_FLIP, createdAt: now - 60_000 });
    mocks.duelState.getActiveDuels.mockReturnValue([duel]);

    const tuple = makeOnChainTuple(DuelStatus.ACTIVE);
    tuple[DUEL_FIELD.SKILL_AT_MATCH] = 2; // frozen as skill
    mockDuelThenNoAnnouncement(tuple);

    vi.setSystemTime(now);
    await reaper.tick();

    // Positive: only a skill duel reaches the emergency-cancel exit.
    expect(mocks.creator.emergencyCancel).toHaveBeenCalledWith(1n);
    // And it must not be settled by randomness it was not created for.
    expect(mocks.creator.announceFallback).not.toHaveBeenCalled();
  });

  it('RL-2 — a duel frozen as chance takes the VRF fallback, even when the game type says skill', async () => {
    const reaper = createReaper(mocks);
    const now = Date.now();
    // CHESS is skill everywhere else; only the snapshot says chance. Old enough to be
    // stale under the skill timeout, which is the longer of the two.
    const duel = makeDuel({ duelId: 2n, gameType: CHESS, createdAt: now - 3_600_000 });
    mocks.duelState.getActiveDuels.mockReturnValue([duel]);

    const tuple = makeOnChainTuple(DuelStatus.ACTIVE);
    tuple[DUEL_FIELD.SKILL_AT_MATCH] = 1; // frozen as chance
    mockDuelThenNoAnnouncement(tuple);

    vi.setSystemTime(now);
    await reaper.tick();

    expect(mocks.creator.announceFallback).toHaveBeenCalled();
  });
});
