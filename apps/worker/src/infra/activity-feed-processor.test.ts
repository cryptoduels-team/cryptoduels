/**
 * Processor wiring test for activity feed — activity-feed integration
 * inside EventProcessor.handleDuelResolved.
 *
 * Verifies:
 *   - recordResolvedDuelActivity is invoked with the right fields
 *   - a rejected-but-swallowed error does not fail duel processing
 */

import type { Redis } from 'ioredis';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DuelStateManager, WorkerDuelStatus } from '../duels/state.js';
import { EventProcessor } from '../events/processor.js';
import {
  COIN_FLIP,
  makeLog,
  PLAYER1,
  PLAYER2,
  TX_HASH,
  VAULT,
} from '../events/processor-test-helpers.js';
import { MatchmakingQueue } from '../matchmaking/queue.js';

// ── Mock activity-feed module (hoisted) ──

vi.mock('../infra/activity-feed.js', async () => {
  const mockFn = vi.fn().mockResolvedValue(undefined);
  return {
    recordResolvedDuelActivity: mockFn,
    readRecentActivity: vi.fn().mockResolvedValue([]),
    ACTIVITY_KEY: 'cryptoduels:activity:recent',
    ACTIVITY_MAX_ENTRIES: 50,
  };
});

// Re-import the mocked module to get the mock handle.
const activityFeedModule = await import('../infra/activity-feed.js');
const recordResolvedDuelActivityMock = activityFeedModule.recordResolvedDuelActivity as ReturnType<
  typeof vi.fn
>;

// ── Fixtures ───────────────────────────────────────────────────────────

function makeRedisMock(): Redis {
  return {
    pipeline: vi.fn(() => ({
      lpush: vi.fn().mockReturnThis(),
      ltrim: vi.fn().mockReturnThis(),
      exec: vi.fn().mockResolvedValue([null, null]),
    })),
    connect: vi.fn().mockResolvedValue(undefined),
    ping: vi.fn().mockResolvedValue('PONG'),
    on: vi.fn(),
    lrange: vi.fn().mockResolvedValue([]),
    lpush: vi.fn().mockResolvedValue(1),
    ltrim: vi.fn().mockResolvedValue(1),
  } as unknown as Redis;
}

function makeDuel(duelId: bigint, player1: `0x${string}`, player2: `0x${string}`) {
  return {
    duelId,
    player1,
    player2,
    gameType: COIN_FLIP,
    tierId: 1,
    entryAmount: 1_000000n,
    status: WorkerDuelStatus.ACTIVE,
    seed: null,
    winner: null,
    createdAt: Date.now(),
    resolvedAt: null,
  };
}

// ── Tests ──────────────────────────────────────────────────────────────

describe('EventProcessor — activity feed wiring', () => {
  let duelState: DuelStateManager;
  let redis: Redis;

  beforeEach(() => {
    duelState = new DuelStateManager();
    redis = makeRedisMock();
    vi.clearAllMocks();
  });

  function makeProcessor() {
    return new EventProcessor(
      duelState,
      {
        notifyPlayer: vi.fn().mockReturnValue(true),
        notifyPlayers: vi.fn(),
        register: vi.fn(),
        remove: vi.fn(),
        get: vi.fn(),
        onlineCount: 0,
        values: vi.fn().mockReturnValue([]),
        entries: vi.fn().mockReturnValue([]),
        closeAll: vi.fn(),
      } as unknown as import('../ws/sessions.js').SessionManager,
      new MatchmakingQueue(),
      {
        emit: vi.fn(),
        on: vi.fn(),
        off: vi.fn(),
      } as unknown as import('../infra/event-bus.js').TypedEventBus,
      undefined, // publicClient
      VAULT,
      undefined, // deliveryManager
      undefined, // chess
      undefined, // pong
      undefined, // pongEndedGames
      redis,
    );
  }

  it('invokes recordResolvedDuelActivity with correct fields on duel resolved', async () => {
    const processor = makeProcessor();

    // Seed an active duel so the resolver finds player info
    duelState.addDuel(makeDuel(1n, PLAYER1, PLAYER2));

    const log = makeLog(
      'DuelResolved',
      {
        duelId: 1n,
        winner: PLAYER1,
        seed: 42n,
        gameType: 0,
        prize: 1_900000n,
        fee: 100000n,
      },
      // viem returns blockTimestamp as bigint Unix seconds; the feed must
      // normalize it to Unix ms exactly once (regression: double/skip conversion).
      { blockTimestamp: 1_700_000_000n },
    );

    await processor.processLogs([log]);

    // recordResolvedDuelActivity was called
    expect(recordResolvedDuelActivityMock).toHaveBeenCalledTimes(1);

    const entry = recordResolvedDuelActivityMock.mock.calls[0][1] as {
      duelId: string;
      gameType: number;
      winner: `0x${string}`;
      loser?: `0x${string}`;
      prize: string;
      blockNumber: string;
      resolvedAt: number;
      txHash: string;
    };

    expect(entry.duelId).toBe('1');
    expect(entry.gameType).toBe(COIN_FLIP);
    expect(entry.winner.toLowerCase()).toBe(PLAYER1.toLowerCase());
    // Winner is player1 -> loser must be player2 (captured before the command
    // removes the duel from state).
    expect(entry.loser?.toLowerCase()).toBe(PLAYER2.toLowerCase());
    expect(entry.resolvedAt).toBe(1_700_000_000_000);
    expect(entry.prize).toBe('1900000');
    expect(entry.blockNumber).toBe('100');
    expect(entry.txHash).toBe(TX_HASH);
  });

  it('derives loser correctly when player2 is the winner', async () => {
    const processor = makeProcessor();
    duelState.addDuel(makeDuel(1n, PLAYER1, PLAYER2));

    const log = makeLog('DuelResolved', {
      duelId: 1n,
      winner: PLAYER2,
      seed: 42n,
      gameType: 0,
      prize: 1_900000n,
      fee: 100000n,
    });

    await processor.processLogs([log]);

    expect(recordResolvedDuelActivityMock).toHaveBeenCalledTimes(1);
    const entry = recordResolvedDuelActivityMock.mock.calls[0][1] as {
      winner: `0x${string}`;
      loser?: `0x${string}`;
    };
    // Regression: the first implementation never returned player1 as loser.
    expect(entry.loser?.toLowerCase()).toBe(PLAYER1.toLowerCase());
  });

  it('does not crash when redis is null (no-op)', async () => {
    const processor = makeProcessor();
    // Replace redis with null — the field is private so we use unknown cast.
    Object.assign(processor, { redis: undefined });

    duelState.addDuel(makeDuel(1n, PLAYER1, PLAYER2));

    const log = makeLog('DuelResolved', {
      duelId: 1n,
      winner: PLAYER2,
      seed: 99n,
      gameType: 0,
      prize: 1_900000n,
      fee: 100000n,
    });

    // Must NOT throw even without redis.
    await expect(processor.processLogs([log])).resolves.toBeUndefined();
  });

  it('does not fail duel processing when recordResolvedDuelActivity rejects', async () => {
    recordResolvedDuelActivityMock.mockRejectedValueOnce(new Error('Redis down'));

    const processor = makeProcessor();
    duelState.addDuel(makeDuel(1n, PLAYER1, PLAYER2));

    const log = makeLog('DuelResolved', {
      duelId: 1n,
      winner: PLAYER1,
      seed: 42n,
      gameType: 0,
      prize: 1_900000n,
      fee: 100000n,
    });

    // The processor's outer try/catch swallows this — duel processing continues.
    await expect(processor.processLogs([log])).resolves.toBeUndefined();

    // The duel was still resolved despite the feed error.
    const duel = duelState.getDuel('1');
    expect(duel?.status).toBe(WorkerDuelStatus.RESOLVED);
  });
});
