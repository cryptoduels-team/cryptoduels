/**
 * Shared helpers and fixtures for createDuelSaga test files.
 * NOT a test file — no .test. suffix.
 */

import type { GameType } from '@cryptoduels/shared/types/duel';
import type { Redis } from 'ioredis';
import { vi } from 'vitest';
import {
  COIN_FLIP,
  PLAYER_1 as PLAYER1,
  PLAYER_2 as PLAYER2,
  TIER_1,
} from '../../__tests__/factories/constants.js';
import { MatchmakingQueue } from '../../matchmaking/queue.js';
import type { HandlerDeps } from '../types.js';

export function makeMatch(
  p1 = PLAYER1,
  p2 = PLAYER2,
  tierId = TIER_1,
  gameType: GameType = COIN_FLIP,
) {
  return { player1: p1, player2: p2, tierId, gameType };
}

/**
 * Create a mock Redis that tracks Sets in-memory.
 * Required because saga idempotency uses SISMEMBER/SADD/SREM/pipeline.
 */
function createMockRedis() {
  const sets = new Map<string, Set<string>>();
  const getSet = (key: string) => {
    let set = sets.get(key);
    if (!set) {
      set = new Set();
      sets.set(key, set);
    }
    return set;
  };

  return {
    sismember: vi
      .fn()
      .mockImplementation(async (key: string, member: string) => (getSet(key).has(member) ? 1 : 0)),
    sadd: vi.fn().mockImplementation(async (key: string, member: string) => {
      const set = getSet(key);
      const had = set.has(member);
      set.add(member);
      return had ? 0 : 1;
    }),
    expire: vi.fn().mockResolvedValue(1),
    pipeline: vi.fn().mockReturnValue({
      sadd: vi.fn().mockImplementation((key: string, member: string) => {
        getSet(key).add(member);
        return { expire: vi.fn().mockReturnThis(), exec: vi.fn().mockResolvedValue([]) };
      }),
      expire: vi.fn().mockReturnThis(),
      exec: vi.fn().mockResolvedValue([]),
    }),
    srem: vi.fn().mockImplementation(async (key: string, member: string) => {
      const s = getSet(key);
      const had = s.delete(member);
      return had ? 1 : 0;
    }),
  };
}

/** Saga tests use a simpler deps with empty config/publicClient/duelState. */
export function makeDeps(
  overrides?: Partial<HandlerDeps> & {
    onChainDuelCheck?: (address: `0x${string}`) => Promise<boolean>;
  },
): HandlerDeps & {
  onChainDuelCheck?: (address: `0x${string}`) => Promise<boolean>;
} {
  const queue = new MatchmakingQueue();
  return {
    onChainDuelCheck: overrides?.onChainDuelCheck,
    redis: createMockRedis() as unknown as Redis,
    matchmaking: overrides?.matchmaking ?? queue,
    duelCreator: {
      createDuel: vi.fn().mockResolvedValue(undefined),
    } as unknown as HandlerDeps['duelCreator'],
    sessions: {
      notifyPlayers: vi.fn(),
      notifyPlayer: vi.fn().mockReturnValue(true),
      get: vi.fn(),
    } as unknown as HandlerDeps['sessions'],
    siweVerifier: {} as unknown as HandlerDeps['siweVerifier'],
    duelState: {} as unknown as HandlerDeps['duelState'],
    config: {} as unknown as HandlerDeps['config'],
    publicClient: {} as unknown as HandlerDeps['publicClient'],
    ...overrides,
  };
}
