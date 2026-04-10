/**
 * ChessResolver unit tests — bridges domain events to on-chain settlement.
 *
 * Tests cover: winner resolution, draw resolution, skip non-active duels,
 * retry with exponential backoff, and event bus subscription lifecycle.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PLAYER_A, PLAYER_B } from '../__tests__/factories/constants.js';
import { TypedEventBus } from '../infra/event-bus.js';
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
    resolveSkillDuelDraw: vi.fn().mockResolvedValue('0xtxhash' as `0x${string}`),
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
  };
}

describe('ChessResolver', () => {
  let creator: ReturnType<typeof mockDuelCreator>;
  let state: ReturnType<typeof mockDuelState>;
  let resolver: ChessResolver;

  beforeEach(() => {
    vi.useFakeTimers();
    creator = mockDuelCreator();
    state = mockDuelState();
    resolver = new ChessResolver(creator as unknown as import('../duels/creator.js').DuelCreator, state as unknown as import('../duels/state.js').DuelStateManager);
  });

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

  it('resolve() with draw calls resolveSkillDuelDraw', async () => {
    await resolver.resolve({
      duelId: DUEL_ID,
      winner: null,
      reason: 'stalemate',
      replayLog: [],
    });

    expect(creator.resolveSkillDuelDraw).toHaveBeenCalledWith(
      DUEL_ID,
      expect.stringMatching(/^0x[0-9a-f]{64}$/),
    );
    expect(creator.resolveSkillDuel).not.toHaveBeenCalled();
  });

  it('resolve() skips if duel not ACTIVE', async () => {
    state = mockDuelState({ status: 'RESOLVED' });
    resolver = new ChessResolver(creator as unknown as import('../duels/creator.js').DuelCreator, state as unknown as import('../duels/state.js').DuelStateManager);

    await resolver.resolve({
      duelId: DUEL_ID,
      winner: PLAYER_A,
      reason: 'checkmate',
      replayLog: [],
    });

    expect(creator.resolveSkillDuel).not.toHaveBeenCalled();
    expect(creator.resolveSkillDuelDraw).not.toHaveBeenCalled();
  });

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

  it('start()/stop() subscribe/unsubscribe from TypedEventBus', () => {
    const bus = new TypedEventBus();

    resolver.start(bus);
    expect(bus.listenerCount('ChessGameEnded')).toBe(1);

    resolver.stop();
    expect(bus.listenerCount('ChessGameEnded')).toBe(0);
  });
});
