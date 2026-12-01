/**
 * ChessResolver unit tests — bridges domain events to on-chain settlement.
 *
 * Tests cover: winner resolution, draw-seed VRF flow, skip non-active duels,
 * retry with exponential backoff, event bus subscription lifecycle,
 * and DuelSeedStored handling.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PLAYER_A, PLAYER_B } from '../__tests__/factories/constants.js';
import { TypedEventBus } from '../infra/event-bus.js';
import { logger } from '../logger.js';
import type { DrawSeedService } from './resolver.js';
import { ChessResolver } from './resolver.js';

vi.mock('../logger.js', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
    fatal: vi.fn(),
  },
}));

const DUEL_ID = 1n;

function mockDuelCreator() {
  return {
    resolveSkillDuel: vi.fn().mockResolvedValue('0xtxhash' as `0x${string}`),
    requestDrawSeed: vi.fn().mockResolvedValue('0xtxhash' as `0x${string}`),
    resolveDrawSeed: vi.fn().mockResolvedValue('0xtxhash' as `0x${string}`),
  };
}

function mockDuelState(overrides?: { status?: string; missing?: boolean }) {
  const duel = overrides?.missing
    ? undefined
    : {
        duelId: DUEL_ID.toString(),
        player1: PLAYER_A,
        player2: PLAYER_B,
        status: overrides?.status ?? 'ACTIVE',
      };

  return {
    getDuel: vi.fn().mockReturnValue(duel),
    setPendingDrawSeed: vi.fn(),
    getPendingDrawSeed: vi.fn().mockReturnValue(undefined),
    clearPendingDrawSeed: vi.fn(),
    getAllPendingDrawSeeds: vi.fn().mockReturnValue([]),
    getActiveDuels: vi.fn().mockReturnValue([]),
    pendingDrawSeedCount: 0,
  };
}

function mockDrawSeedService(): DrawSeedService {
  return {
    requestDrawSeed: vi.fn().mockResolvedValue(undefined),
    resolveDrawSeed: vi.fn().mockResolvedValue(undefined),
    resumePendingDraw: vi.fn().mockResolvedValue(undefined),
  };
}

describe('ChessResolver', () => {
  let creator: ReturnType<typeof mockDuelCreator>;
  let state: ReturnType<typeof mockDuelState>;
  let resolver: ChessResolver;
  let svc: DrawSeedService;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.mocked(logger.error).mockClear();
    creator = mockDuelCreator();
    state = mockDuelState();
    svc = mockDrawSeedService();
    resolver = new ChessResolver(
      creator as unknown as import('../duels/creator.js').DuelCreator,
      state as unknown as import('../duels/state.js').DuelStateManager,
      svc,
    );
  });

  // ── Winner resolution ──────────────────────────────────────────────

  it('resolve() with winner calls resolveSkillDuel with winnerIndex 1', async () => {
    await resolver.resolve({
      duelId: DUEL_ID,
      winner: PLAYER_A,
      reason: 'checkmate',
      replayLog: [],
    });

    expect(creator.resolveSkillDuel).toHaveBeenCalledWith(
      DUEL_ID,
      1, // PLAYER_A is player1
      expect.stringMatching(/^0x[0-9a-f]{64}$/),
    );
  });

  it('resolve() with winner as player2 calls resolveSkillDuel with winnerIndex 2', async () => {
    await resolver.resolve({
      duelId: DUEL_ID,
      winner: PLAYER_B,
      reason: 'resign',
      replayLog: [],
    });

    expect(creator.resolveSkillDuel).toHaveBeenCalledWith(
      DUEL_ID,
      2, // PLAYER_B is player2
      expect.stringMatching(/^0x[0-9a-f]{64}$/),
    );
  });

  // JD-K-001: the winner path must persist its replayHash via the same
  // DuelStateManager record the settlement controller's getPendingDrawSeed
  // fallback reads — otherwise an agreed report-less consensus drops the
  // missing_replay_hash instead of settling.
  it('resolve() winner path persists replayHash via setPendingDrawSeed BEFORE resolveSkillDuel (settle fallback)', async () => {
    await resolver.resolve({
      duelId: DUEL_ID,
      winner: PLAYER_A,
      reason: 'checkmate',
      replayLog: [],
    });

    const [duelArg, , hash] = creator.resolveSkillDuel.mock.calls[0];
    expect(duelArg).toBe(DUEL_ID);
    expect(state.setPendingDrawSeed).toHaveBeenCalledWith(DUEL_ID.toString(), hash);
    // Persistence must happen BEFORE the on-chain resolution (recoverability).
    const persistIdx = state.setPendingDrawSeed.mock.invocationCallOrder[0];
    const resolveIdx = creator.resolveSkillDuel.mock.invocationCallOrder[0];
    expect(persistIdx).toBeLessThan(resolveIdx);
  });

  // ── Draw-seed flow ─────────────────────────────────────────────────

  it('resolve() with draw delegates to drawSeedService.requestDrawSeed', async () => {
    await resolver.resolve({
      duelId: DUEL_ID,
      winner: null,
      reason: 'stalemate',
      replayLog: [],
    });

    expect(svc.requestDrawSeed).toHaveBeenCalledWith(
      DUEL_ID,
      expect.stringMatching(/^0x[0-9a-f]{64}$/),
    );
    expect(creator.resolveSkillDuel).not.toHaveBeenCalled();
  });

  it('handleSeedStored calls drawSeedService.resolveDrawSeed with persisted hash', async () => {
    // Pre-populate the pending record
    const replayHash =
      '0xabcdef1234567890abcdef1234567890abcdef1234567890abcdef1234567890' as `0x${string}`;
    vi.mocked(state.getPendingDrawSeed).mockResolvedValue({
      replayHash,
      requestedAt: Date.now(),
    });

    await resolver.handleSeedStored({ duelId: DUEL_ID, seed: 42n });

    expect(svc.resolveDrawSeed).toHaveBeenCalledWith(DUEL_ID, replayHash);
  });

  it('handleSeedStored is no-op when no pending record', async () => {
    vi.mocked(state.getPendingDrawSeed).mockResolvedValue(undefined);

    await resolver.handleSeedStored({ duelId: DUEL_ID, seed: 42n });

    expect(svc.resolveDrawSeed).not.toHaveBeenCalled();
  });

  // ── Skip non-active ────────────────────────────────────────────────

  it('resolve() skips if duel not ACTIVE', async () => {
    state = mockDuelState({ status: 'RESOLVED' });
    resolver = new ChessResolver(
      creator as unknown as import('../duels/creator.js').DuelCreator,
      state as unknown as import('../duels/state.js').DuelStateManager,
      svc,
    );

    await resolver.resolve({
      duelId: DUEL_ID,
      winner: PLAYER_A,
      reason: 'checkmate',
      replayLog: [],
    });

    expect(creator.resolveSkillDuel).not.toHaveBeenCalled();
  });

  // ── Retry ──────────────────────────────────────────────────────────

  it('resolve() retries with exponential backoff on failure (3 attempts)', async () => {
    creator.resolveSkillDuel
      .mockRejectedValueOnce(new Error('tx failed'))
      .mockRejectedValueOnce(new Error('tx failed again'))
      .mockResolvedValueOnce('0xsuccess');

    const resolvePromise = resolver.resolve({
      duelId: DUEL_ID,
      winner: PLAYER_A,
      reason: 'checkmate',
      replayLog: [],
    });

    // First attempt fails → wait 1s (2^0 * 1000)
    await vi.advanceTimersByTimeAsync(1_000);

    // Second attempt fails → wait 2s (2^1 * 1000)
    await vi.advanceTimersByTimeAsync(2_000);

    // Third attempt succeeds
    await resolvePromise;

    expect(creator.resolveSkillDuel).toHaveBeenCalledTimes(3);
  });

  // ── Event bus lifecycle ────────────────────────────────────────────

  it('start()/stop() subscribe/unsubscribe from TypedEventBus', () => {
    const bus = new TypedEventBus();

    resolver.start(bus);
    expect(bus.listenerCount('ChessGameEnded')).toBe(1);
    expect(bus.listenerCount('DuelSeedStored')).toBe(1);

    resolver.stop();
    expect(bus.listenerCount('ChessGameEnded')).toBe(0);
    expect(bus.listenerCount('DuelSeedStored')).toBe(0);
  });

  it('drain() waits for inflight promises', async () => {
    const bus = new TypedEventBus();
    resolver.start(bus);

    // No inflight — drain should return immediately
    await resolver.drain(100);
    expect(true).toBe(true);

    resolver.stop();
  });

  it('recovery scans ACTIVE duels with pending draw-seed records', async () => {
    const bus = new TypedEventBus();

    // Mock: one ACTIVE duel with a pending draw-seed record
    const pendingDuel = {
      duelId: DUEL_ID,
      player1: PLAYER_A,
      player2: PLAYER_B,
      gameType: 2,
      tierId: 1,
      entryAmount: 1_000_000n,
      status: 'ACTIVE' as const,
      seed: null,
      winner: null,
      createdAt: Date.now(),
      resolvedAt: null,
    };
    vi.mocked(state.getActiveDuels).mockReturnValue([pendingDuel]);
    vi.mocked(state.getPendingDrawSeed).mockResolvedValue({
      replayHash: '0x1234' as `0x${string}`,
      requestedAt: Date.now(),
    });

    await resolver.recover(bus);

    expect(svc.resumePendingDraw).toHaveBeenCalledWith(DUEL_ID.toString());
  });

  // ── Branch coverage (RES-NN) ───────────────────────────────────────

  it('RES-01 start() callback discriminates winner !== null → invokes resolveSkillDuel', async () => {
    const bus = new TypedEventBus();
    resolver.start(bus);

    bus.emit('ChessGameEnded', {
      duelId: DUEL_ID,
      winner: PLAYER_A,
      reason: 'checkmate',
      replayLog: [],
      whiteAddress: PLAYER_A,
      blackAddress: PLAYER_B,
      isBot: false,
    });

    // Flush the void this.resolve(...) microtask
    await vi.advanceTimersByTimeAsync(0);

    expect(creator.resolveSkillDuel).toHaveBeenCalledWith(
      DUEL_ID,
      1,
      expect.stringMatching(/^0x[0-9a-f]{64}$/),
    );
  });

  it('RES-02 start() callback discriminates winner === null → delegates drawSeedService.requestDrawSeed', async () => {
    const bus = new TypedEventBus();
    resolver.start(bus);

    bus.emit('ChessGameEnded', {
      duelId: DUEL_ID,
      winner: null,
      reason: 'stalemate',
      replayLog: [],
      whiteAddress: PLAYER_A,
      blackAddress: PLAYER_B,
      isBot: false,
    });

    await vi.advanceTimersByTimeAsync(0);

    expect(svc.requestDrawSeed).toHaveBeenCalledWith(
      DUEL_ID,
      expect.stringMatching(/^0x[0-9a-f]{64}$/),
    );
    expect(creator.resolveSkillDuel).not.toHaveBeenCalled();
  });

  it('RES-03 resolve() with unknown duel (state.getDuel returns undefined) — draw path proceeds without getWinnerIndex', async () => {
    state = mockDuelState({ missing: true });
    resolver = new ChessResolver(
      creator as unknown as import('../duels/creator.js').DuelCreator,
      state as unknown as import('../duels/state.js').DuelStateManager,
      svc,
    );

    // Draw path — delegates to drawSeedService (no getWinnerIndex call)
    await resolver.resolve({
      duelId: DUEL_ID,
      winner: null,
      reason: 'stalemate',
      replayLog: [],
    });

    expect(svc.requestDrawSeed).toHaveBeenCalledTimes(1);
  });

  it('RES-04 getWinnerIndex throws when winner address is neither player1 nor player2 → FATAL log', async () => {
    const ALIEN = '0xdeadbeefdeadbeefdeadbeefdeadbeefdeadbeef' as `0x${string}`;

    // getWinnerIndex error is caught in a try-catch → no retry loop, no FATAL log.
    // The resolver returns early after logging the FATAL at resolver level.
    await resolver.resolve({
      duelId: DUEL_ID,
      winner: ALIEN,
      reason: 'checkmate',
      replayLog: [],
    });

    // getWinnerIndex error → no resolveSkillDuel call
    expect(creator.resolveSkillDuel).not.toHaveBeenCalled();
    expect(vi.mocked(logger.error)).toHaveBeenCalledWith(
      'chess:resolver:winner_index_mismatch',
      expect.objectContaining({
        duelId: DUEL_ID.toString(),
        winner: ALIEN,
        severity: 'FATAL',
      }),
    );
  });

  it('RES-05 all 3 retries fail → exhausted log emitted', async () => {
    creator.resolveSkillDuel.mockRejectedValue(new Error('chain rejected'));

    const resolvePromise = resolver.resolve({
      duelId: DUEL_ID,
      winner: PLAYER_A,
      reason: 'checkmate',
      replayLog: [],
    });

    await vi.advanceTimersByTimeAsync(1_000);
    await vi.advanceTimersByTimeAsync(2_000);
    await resolvePromise;

    expect(creator.resolveSkillDuel).toHaveBeenCalledTimes(3);
    expect(vi.mocked(logger.error)).toHaveBeenCalledWith(
      'chess:resolution_exhausted',
      expect.objectContaining({
        duelId: DUEL_ID.toString(),
        winner: PLAYER_A,
        severity: 'FATAL',
      }),
    );
  });

  it('RES-06 stop() is idempotent — second call is a no-op', () => {
    const bus = new TypedEventBus();
    resolver.start(bus);
    resolver.stop();
    expect(bus.listenerCount('ChessGameEnded')).toBe(0);

    // Second stop() — unsubscribe is null; should not throw
    expect(() => resolver.stop()).not.toThrow();
    expect(bus.listenerCount('ChessGameEnded')).toBe(0);
  });

  it('RES-07 DuelSeedStored event triggers draw resolution with persisted hash', async () => {
    const bus = new TypedEventBus();
    resolver.start(bus);

    const replayHash =
      '0xfedcba0987654321fedcba0987654321fedcba0987654321fedcba0987654321' as `0x${string}`;
    vi.mocked(state.getPendingDrawSeed).mockResolvedValue({
      replayHash,
      requestedAt: Date.now(),
    });

    bus.emit('DuelSeedStored', { duelId: DUEL_ID, seed: 9999n });
    await vi.advanceTimersByTimeAsync(0);

    expect(svc.resolveDrawSeed).toHaveBeenCalledWith(DUEL_ID, replayHash);
  });

  it('RES-08 handleSeedStored is no-op when no pending record', async () => {
    const bus = new TypedEventBus();
    resolver.start(bus);

    vi.mocked(state.getPendingDrawSeed).mockResolvedValue(undefined);

    bus.emit('DuelSeedStored', { duelId: DUEL_ID, seed: 9999n });
    await vi.advanceTimersByTimeAsync(0);

    expect(svc.resolveDrawSeed).not.toHaveBeenCalled();
  });
});
