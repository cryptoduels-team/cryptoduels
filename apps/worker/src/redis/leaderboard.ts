/**
 * Leaderboard — sorted set backed win counts and earnings.
 *
 * Two sorted sets:
 *   - cryptoduels:leaderboard:wins    — score = win count (integer)
 *   - cryptoduels:leaderboard:earned  — score = USDC base units (Number)
 *
 * Uses ZINCRBY for atomic increments, ZREVRANGE for top-N reads,
 * ZREVRANK for player rank, ZSCORE for player score.
 */

import type { Redis } from 'ioredis';

// Keys (matches redis-patterns §3 key naming registry)
const WINS_KEY = 'cryptoduels:leaderboard:wins';
const EARNED_KEY = 'cryptoduels:leaderboard:earned';

export class Leaderboard {
  constructor(private readonly redis: Redis) {}

  private keyFor(category: 'wins' | 'earned'): string {
    return category === 'wins' ? WINS_KEY : EARNED_KEY;
  }

  /** Increment win count by 1 for a player. */
  async addWin(address: string): Promise<void> {
    await this.redis.zincrby(WINS_KEY, 1, address);
  }

  /**
   * Increment earnings for a player.
   * @param amount - USDC in base units (e.g. 10_000_000 = 10 USDC)
   */
  async addEarnings(address: string, amount: number): Promise<void> {
    await this.redis.zincrby(EARNED_KEY, amount, address);
  }

  /** Top N players by a category (wins or earned), descending. */
  async getTopPlayers(
    category: 'wins' | 'earned',
    count: number,
  ): Promise<Array<{ address: string; score: number }>> {
    const raw = await this.redis.zrevrange(this.keyFor(category), 0, count - 1, 'WITHSCORES');
    const result: Array<{ address: string; score: number }> = [];
    for (let i = 0; i < raw.length; i += 2) {
      result.push({
        address: raw[i]!,
        score: Number(raw[i + 1]),
      });
    }
    return result;
  }

  /** Player's rank (0 = first place). Returns null if player not in set. */
  async getPlayerRank(
    address: string,
    category: 'wins' | 'earned',
  ): Promise<number | null> {
    return this.redis.zrevrank(this.keyFor(category), address);
  }

  /** Player's score. Returns null if player not in set. */
  async getPlayerScore(
    address: string,
    category: 'wins' | 'earned',
  ): Promise<number | null> {
    const score = await this.redis.zscore(this.keyFor(category), address);
    return score === null ? null : Number(score);
  }
}
