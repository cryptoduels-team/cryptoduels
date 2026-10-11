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

    expect(mocks.duelState.resolveDuel).toHaveBeenCalledWith('1', expect.any(String), 0n);
    expect(mocks.matchmaking.clearDuel).toHaveBeenCalledWith(PLAYER_A);
    expect(mocks.matchmaking.clearDuel).toHaveBeenCalledWith(PLAYER_B);
    // No emergency cancel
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
  it('R.4c — self-heal without a findable event falls back silently (no notification)', async () => {
    const reaper = createReaper(mocks);
    const staleDuel = makeDuel();
    mocks.duelState.getActiveDuels.mockReturnValue([staleDuel]);
    mocks.publicClient.readContract.mockResolvedValue(makeOnChainTuple(DuelStatus.RESOLVED, 800n));
    mocks.publicClient.getBlockNumber.mockResolvedValue(1000n);
    // getContractEvents defaults to [] (event not findable)

    await reaper.tick();

    expect(mocks.duelState.resolveDuel).toHaveBeenCalledWith('1', expect.any(String), 0n);
    expect(mocks.sessions.notifyPlayer).not.toHaveBeenCalled();
    expect(mocks.matchmaking.clearDuel).toHaveBeenCalledWith(PLAYER_A);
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

  // R.7–R.9: Emergency cancel flow (on-chain ACTIVE + blocksElapsed >= threshold)
  describe('emergency cancel flow', () => {
    beforeEach(() => {
      const staleDuel = makeDuel();
      mocks.duelState.getActiveDuels.mockReturnValue([staleDuel]);
      // Created at block 800, current block 1000 → 200 blocks >= 100 threshold.
      // Use a non-empty VRF hash so the emergency cancel path is reached
      // (the VRF timeout check gates on fallbackResolveAfterBlocks=300).
      const tuple: unknown[] = new Array(DUEL_FIELD.CREATED_BLOCK + 1);
      tuple[DUEL_FIELD.PLAYER1] = PLAYER_A;
      tuple[DUEL_FIELD.PLAYER2] = PLAYER_B;
      tuple[DUEL_FIELD.AMOUNT] = 1_000_000n;
      tuple[DUEL_FIELD.GAME_TYPE] = COIN_FLIP;
      tuple[DUEL_FIELD.TIER] = 1;
      tuple[DUEL_FIELD.STATUS] = BigInt(DuelStatus.ACTIVE);
      tuple[DUEL_FIELD.CREATED_BLOCK] = 800n;
      tuple[DUEL_FIELD.VRF_REQUEST_HASH] =
        '0xdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeef';
      mocks.publicClient.readContract.mockResolvedValue(tuple);
      mocks.publicClient.getBlockNumber.mockResolvedValue(1000n);
      // resolveFallback returns too_early (blocksElapsed=200 < 300), so
      // the code falls through to the emergency timeout check (200 >= 100).
      mocks.creator.resolveFallback.mockResolvedValue({ status: 'too_early' });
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
  it('VRF — instant game ACTIVE with empty vrfHash calls resolveFallback even when blocksElapsed < timeout', async () => {
    // 100 blocks threshold, current block only 10 → blocksElapsed = 10 << 100
    const reaper = createReaper(mocks, { reaperEmergencyTimeoutBlocks: 100 });
    const staleDuel = makeDuel({ gameType: COIN_FLIP });
    mocks.duelState.getActiveDuels.mockReturnValue([staleDuel]);
    // Duel created at block 990, current block 1000 → only 10 blocks elapsed
    mocks.publicClient.readContract.mockResolvedValue(
      makeOnChainTuple(DuelStatus.ACTIVE, 990n), // status=ACTIVE, vrfHash=zero by default
    );
    mocks.publicClient.getBlockNumber.mockResolvedValue(1000n);
    mocks.creator.resolveFallback.mockResolvedValue({ status: 'sent', txHash: '0x1234' });

    await reaper.tick();

    // Should call resolveFallback IMMEDIATELY — a matched instant duel always
    // settles (never refunds), regardless of block count.
    expect(mocks.creator.resolveFallback).toHaveBeenCalledWith(1n);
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
      reaperInstantTimeoutMs: 30_000,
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
   * When blocksElapsed >= reaperVrfTimeoutBlocks (config default ~60),
   * the reaper must call attemptEmergencyCancel to cut stuck VRF callback
   * timeout from ~10 min down to ~2 min.
   *
   * Must RED: reaperVrfTimeoutBlocks config field and the VRF timeout check
   * inside handleStaleDuel do not exist yet. blocksElapsed=40 <
   * reaperEmergencyTimeoutBlocks=200 so the existing general path does NOT
   * call emergencyCancel.
   */
  it('VRF.1 — instant game ACTIVE with filled vrfHash settles via resolveFallback when blocksElapsed >= fallbackResolveAfterBlocks', async () => {
    // Fallback resolve at 40 blocks, general emergency at 200 blocks.
    // 40 blocks elapsed: at fallback threshold but far below general (200).
    // A matched instant duel always settles (never refunds) via resolveFallback.
    const reaper = createReaper(mocks, {
      reaperEmergencyTimeoutBlocks: 200,
      reaperVrfTimeoutBlocks: 60,
      fallbackResolveAfterBlocks: 40,
    });
    const staleDuel = makeDuel({ gameType: COIN_FLIP });
    mocks.duelState.getActiveDuels.mockReturnValue([staleDuel]);

    // Duel created at block 960, current block 1000 → 40 blocks elapsed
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
    mocks.publicClient.readContract.mockResolvedValue(tuple);
    mocks.publicClient.getBlockNumber.mockResolvedValue(1000n);
    mocks.creator.resolveFallback.mockResolvedValue({ status: 'sent', txHash: '0x5678' });

    await reaper.tick();

    // Must call resolveFallback — VRF callback timeout exceeded.
    // (40 >= 40 fallback threshold, but 40 < 200 emergency threshold).
    expect(mocks.creator.resolveFallback).toHaveBeenCalledWith(1n);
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
   * blocksElapsed < reaperVrfTimeoutBlocks → soft timeout only, no cancel.
   * Regression guard: ensures we don't over-cancel before VRF threshold.
   */
  it('VRF.2 — instant game ACTIVE with filled vrfHash respects timeout — no cancel before threshold', async () => {
    const reaper = createReaper(mocks, {
      reaperEmergencyTimeoutBlocks: 200,
      reaperVrfTimeoutBlocks: 60,
      fallbackResolveAfterBlocks: 300,
    });
    const staleDuel = makeDuel({ gameType: COIN_FLIP });
    mocks.duelState.getActiveDuels.mockReturnValue([staleDuel]);

    // Duel created at block 960, current block 1000 → 40 blocks, below 60 VRF threshold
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
    mocks.publicClient.readContract.mockResolvedValue(tuple);
    mocks.publicClient.getBlockNumber.mockResolvedValue(1000n);

    await reaper.tick();

    // Should NOT call resolveFallback — VRF timeout not yet reached
    expect(mocks.creator.resolveFallback).not.toHaveBeenCalled();
    // Soft timeout log is expected
    expect(logger.warn).toHaveBeenCalledWith(
      'reaper:soft_timeout_pending',
      expect.objectContaining({ duelId: '1' }),
    );
  });

  /**
   * VRF.3 (regression) — instant game ACTIVE with EMPTY vrfHash:
   * The existing empty-hash immediate resolve path must still work.
   */
  it('VRF.3 (regression) — empty vrfHash still resolves immediately without waiting blocksElapsed', async () => {
    const reaper = createReaper(mocks, {
      reaperEmergencyTimeoutBlocks: 200,
      reaperVrfTimeoutBlocks: 60,
      fallbackResolveAfterBlocks: 300,
    });
    const staleDuel = makeDuel({ gameType: COIN_FLIP });
    mocks.duelState.getActiveDuels.mockReturnValue([staleDuel]);

    // Created at block 990, current block 1000 → 10 blocks << 200
    mocks.publicClient.readContract.mockResolvedValue(
      makeOnChainTuple(DuelStatus.ACTIVE, 990n), // vrfHash=zero by default
    );
    mocks.publicClient.getBlockNumber.mockResolvedValue(1000n);

    await reaper.tick();

    // Should still resolve immediately — empty VRF hash means the duel
    // can never resolve on-chain, so settle via resolveFallback.
    mocks.creator.resolveFallback.mockResolvedValue({ status: 'sent', txHash: '0x9abc' });
    expect(mocks.creator.resolveFallback).toHaveBeenCalledWith(1n);
    // blocksElapsed is only 10, far below the 200-block threshold
    // If regression, resolveFallback would NOT be called here
    expect(mocks.duelState.cancelDuel).not.toHaveBeenCalled(); // sent status → waits for receipt
  });

  // ── ADR-0021: Duel Expiration ─────────────────────────────────────

  /**
   * R.EXP — reaper's attemptExpire is called as last fallback after
   * emergencyCancel was too_early, and blocks elapsed >= on-chain
   * duelExpirationBlocks. Verifies the on-chain read and write call.
   */
  it('R.EXP — attemptExpire called after emergencyCancel too_early past deadline', async () => {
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

    // 100 blocks elapsed, emergency threshold = 50 → emergency tried
    // then on-chain expiration deadline = 50 → 100 >= 50, attemptExpire called
    // Use a CHESS on-chain tuple: isSkillGameType=1 → skip VRF paths
    const chessTuple: unknown[] = new Array(DUEL_FIELD.CREATED_BLOCK + 1);
    chessTuple[DUEL_FIELD.PLAYER1] = PLAYER_A;
    chessTuple[DUEL_FIELD.PLAYER2] = PLAYER_B;
    chessTuple[DUEL_FIELD.AMOUNT] = 1_000_000n;
    chessTuple[DUEL_FIELD.GAME_TYPE] = CHESS;
    chessTuple[DUEL_FIELD.TIER] = 1;
    chessTuple[DUEL_FIELD.STATUS] = BigInt(DuelStatus.ACTIVE);
    chessTuple[DUEL_FIELD.CREATED_BLOCK] = 900n;
    chessTuple[DUEL_FIELD.VRF_REQUEST_HASH] =
      '0xdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeef';

    // Chain: duels() → getBlockNumber() → [attemptExpire] read contract
    // Only duels() and duelExpirationBlocks() use readContract.
    mocks.publicClient.readContract
      .mockResolvedValueOnce(chessTuple) // duels()
      .mockResolvedValueOnce(50n); // duelExpirationBlocks()
    mocks.publicClient.getBlockNumber.mockResolvedValue(1000n);
    mocks.creator.emergencyCancel.mockResolvedValue({ status: 'too_early' });

    await reaper.tick();

    // emergencyCancel tried first (blocksElapsed 100 >= emergency 50)
    expect(mocks.creator.emergencyCancel).toHaveBeenCalledWith(1n);
    // attemptExpire: writeContract expireDuel should be called
    expect(mocks.publicClient.writeContract).toHaveBeenCalledWith(
      expect.objectContaining({ functionName: 'expireDuel' }),
    );
  });
});
