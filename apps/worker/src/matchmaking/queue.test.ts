/**
 * Matchmaking queue tests — FIFO pairing, mutual exclusion, queue management.
 */

import { describe, it, expect, beforeEach } from 'vitest';
import { MatchmakingQueue } from './queue.js';

describe('MatchmakingQueue', () => {
  let queue: MatchmakingQueue;

  beforeEach(() => {
    queue = new MatchmakingQueue();
  });

  describe('addPlayer', () => {
    it('adds a player to the queue and returns position', () => {
      const result = queue.addPlayer('0xaaa', 1, 0);
      expect(result.success).toBe(true);
      expect(result.position).toBe(1);
    });

    it('rejects player already in queue', () => {
      queue.addPlayer('0xaaa', 1, 0);
      const result = queue.addPlayer('0xaaa', 2, 0);
      expect(result.success).toBe(false);
      expect(result.errorCode).toBe('ALREADY_IN_QUEUE');
    });

    it('rejects player in active duel', () => {
      // Simulate being in a duel by matching two players
      queue.addPlayer('0xaaa', 1, 0);
      queue.addPlayer('0xbbb', 1, 0);
      queue.tryMatch(1, 0);

      const result = queue.addPlayer('0xaaa', 1, 0);
      expect(result.success).toBe(false);
      expect(result.errorCode).toBe('ALREADY_IN_DUEL');
    });

    it('tracks total waiting count', () => {
      queue.addPlayer('0xaaa', 1, 0);
      queue.addPlayer('0xbbb', 2, 0);
      expect(queue.totalWaiting).toBe(2);
    });
  });

  describe('removePlayer', () => {
    it('removes a player from the queue', () => {
      queue.addPlayer('0xaaa', 1, 0);
      expect(queue.removePlayer('0xaaa')).toBe(true);
      expect(queue.isInQueue('0xaaa')).toBe(false);
    });

    it('returns false for player not in queue', () => {
      expect(queue.removePlayer('0xnonexistent')).toBe(false);
    });
  });

  describe('tryMatch', () => {
    it('matches first two players in same tier (FIFO)', () => {
      queue.addPlayer('0xaaa', 1, 0);
      queue.addPlayer('0xbbb', 1, 0);
      queue.addPlayer('0xccc', 1, 0);

      const match = queue.tryMatch(1, 0);
      expect(match).not.toBeNull();
      expect(match!.player1).toBe('0xaaa');
      expect(match!.player2).toBe('0xbbb');
    });

    it('returns null when fewer than 2 players', () => {
      queue.addPlayer('0xaaa', 1, 0);
      expect(queue.tryMatch(1, 0)).toBeNull();
    });

    it('marks matched players as in duel', () => {
      queue.addPlayer('0xaaa', 1, 0);
      queue.addPlayer('0xbbb', 1, 0);
      queue.tryMatch(1, 0);

      expect(queue.isInDuel('0xaaa')).toBe(true);
      expect(queue.isInDuel('0xbbb')).toBe(true);
    });

    it('does not cross-match different tiers', () => {
      queue.addPlayer('0xaaa', 1, 0);
      queue.addPlayer('0xbbb', 2, 0);
      expect(queue.tryMatch(1, 0)).toBeNull();
      expect(queue.tryMatch(2, 0)).toBeNull();
    });

    it('does not cross-match different game types', () => {
      queue.addPlayer('0xaaa', 1, 0);
      queue.addPlayer('0xbbb', 1, 1);
      expect(queue.tryMatch(1, 0)).toBeNull();
      expect(queue.tryMatch(1, 1)).toBeNull();
    });
  });

  describe('clearDuel', () => {
    it('allows player to rejoin queue after duel clears', () => {
      queue.addPlayer('0xaaa', 1, 0);
      queue.addPlayer('0xbbb', 1, 0);
      queue.tryMatch(1, 0);

      queue.clearDuel('0xaaa');
      const result = queue.addPlayer('0xaaa', 1, 0);
      expect(result.success).toBe(true);
    });
  });

  describe('queueDepth', () => {
    it('returns correct depth per tier+gameType', () => {
      queue.addPlayer('0xaaa', 1, 0);
      queue.addPlayer('0xbbb', 1, 0);
      queue.addPlayer('0xccc', 2, 0);

      expect(queue.queueDepth(1, 0)).toBe(2);
      expect(queue.queueDepth(2, 0)).toBe(1);
      expect(queue.queueDepth(3, 0)).toBe(0);
    });
  });

  describe('clear', () => {
    it('removes all players from all queues', () => {
      queue.addPlayer('0xaaa', 1, 0);
      queue.addPlayer('0xbbb', 2, 1);
      queue.clear();

      expect(queue.totalWaiting).toBe(0);
      expect(queue.totalInDuel).toBe(0);
    });
  });
});
