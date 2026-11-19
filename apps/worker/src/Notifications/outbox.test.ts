import type { Redis } from 'ioredis';
import { describe, expect, it, vi } from 'vitest';
import { logger } from '../logger.js';
import { type ChainEvent, enqueueNotification } from './outbox.js';

function createMockRedis(): Redis {
  const set = vi.fn().mockResolvedValue('OK');
  const xadd = vi.fn().mockResolvedValue('0');

  const del = vi.fn().mockResolvedValue(1);

  return {
    set,
    xadd,
    del,
  } as unknown as Redis;
}

describe('enqueueNotification', () => {
  describe('happy path — DuelResolved', () => {
    it('enqueue a DuelResolved → SET succeeds → xadd called with correct fields', async () => {
      const redis = createMockRedis();
      const txHash = `0x${'a'.repeat(64)}`;
      const dedupKey = `${txHash}:0`;

      const event = {
        eventType: 'DuelResolved',
        duelId: '42',
        winner: '0x1111111111111111111111111111111111111111' as `0x${string}`,
        loser: '0x2222222222222222222222222222222222222222' as `0x${string}`,
        prize: '1000000',
        seed: '12345',
        gameType: 0,
        transactionHash: txHash as `0x${string}`,
        logIndex: 0,
        timestamp: Date.now(),
        aggregateId: '42',
      } as ChainEvent;

      const result = await enqueueNotification(redis, event);

      expect(result.enqueued).toBe(true);
      expect(result.dedupKey).toBe(dedupKey);

      expect(redis.set).toHaveBeenCalledWith(`ws:processed:${dedupKey}`, '1', 'EX', 86_400, 'NX');

      expect(redis.xadd).toHaveBeenCalledWith(
        'ws:outbox',
        'MAXLEN',
        '~',
        '1000',
        '*',
        expect.objectContaining({
          dedupKey,
          eventType: 'DuelResolved',
          duelId: '42',
          winner: event.winner,
          prize: '1000000',
          loser: event.loser,
          seed: event.seed,
        }),
      );
    });
  });

  describe('stream trim (MAXLEN)', () => {
    it('XADD carries approximate MAXLEN so the un-consumed stream cannot grow without bound', async () => {
      // ws:outbox has no consumer today; without a trim the XADD grows until
      // maxmemory fills (noeviction → the first failed write is a matchmaking
      // ZADD or a dedup claim, not the outbox).
      const redis = createMockRedis();
      const txHash = `0x${'e'.repeat(64)}`;
      const event = {
        eventType: 'DuelCancelled',
        duelId: '15',
        player: '0x3333333333333333333333333333333333333333' as `0x${string}`,
        transactionHash: txHash as `0x${string}`,
        logIndex: 0,
        timestamp: Date.now(),
        aggregateId: '15',
      } as ChainEvent;

      const result = await enqueueNotification(redis, event);

      expect(result.enqueued).toBe(true);
      expect(redis.xadd).toHaveBeenCalledWith(
        'ws:outbox',
        'MAXLEN',
        '~',
        '1000',
        '*',
        expect.any(Object),
      );
    });
  });

  describe('duplicate detection', () => {
    it('same txHash:logIndex → SET fails → xadd NOT called → returns enqueued: false', async () => {
      const redis = createMockRedis();
      (redis.set as ReturnType<typeof vi.fn>).mockResolvedValueOnce(null);

      const txHash = `0x${'b'.repeat(64)}`;
      const event = {
        eventType: 'DuelResolved',
        duelId: '42',
        winner: '0x1111111111111111111111111111111111111111' as `0x${string}`,
        loser: '0x2222222222222222222222222222222222222222' as `0x${string}`,
        prize: '1000000',
        seed: '12345',
        gameType: 0,
        transactionHash: txHash as `0x${string}`,
        logIndex: 1,
        timestamp: Date.now(),
        aggregateId: '42',
      } as ChainEvent;

      const result = await enqueueNotification(redis, event);

      expect(result.enqueued).toBe(false);
      expect(result.dedupKey).toBe(`${txHash}:1`);
      expect(redis.xadd).not.toHaveBeenCalled();
    });
  });

  describe('DuelCreated', () => {
    it('enqueue with correct fields', async () => {
      const redis = createMockRedis();
      const txHash = `0x${'c'.repeat(64)}`;

      const event = {
        eventType: 'DuelCreated',
        duelId: '7',
        player1: '0x1111111111111111111111111111111111111111' as `0x${string}`,
        player2: '0x2222222222222222222222222222222222222222' as `0x${string}`,
        gameType: 1,
        tierId: 2,
        entryAmount: '2000000',
        transactionHash: txHash as `0x${string}`,
        logIndex: 3,
        timestamp: Date.now(),
        aggregateId: '7',
      } as ChainEvent;

      const result = await enqueueNotification(redis, event);

      expect(result.enqueued).toBe(true);
      expect(redis.xadd).toHaveBeenCalledWith(
        'ws:outbox',
        'MAXLEN',
        '~',
        '1000',
        '*',
        expect.objectContaining({
          dedupKey: `${txHash}:3`,
          eventType: 'DuelCreated',
          duelId: '7',
          player1: event.player1,
          player2: event.player2,
          gameType: '1',
          tierId: '2',
          entryAmount: '2000000',
        }),
      );
    });
  });

  describe('DuelCancelled', () => {
    it('enqueue with correct fields', async () => {
      const redis = createMockRedis();
      const txHash = `0x${'d'.repeat(64)}`;

      const event = {
        eventType: 'DuelCancelled',
        duelId: '15',
        player: '0x3333333333333333333333333333333333333333' as `0x${string}`,
        transactionHash: txHash as `0x${string}`,
        logIndex: 2,
        timestamp: Date.now(),
        aggregateId: '15',
      } as ChainEvent;

      const result = await enqueueNotification(redis, event);

      expect(result.enqueued).toBe(true);
      expect(redis.xadd).toHaveBeenCalledWith(
        'ws:outbox',
        'MAXLEN',
        '~',
        '1000',
        '*',
        expect.objectContaining({
          dedupKey: `${txHash}:2`,
          eventType: 'DuelCancelled',
          duelId: '15',
          player: event.player,
        }),
      );
    });
  });

  describe('xadd failure compensation', () => {
    it('xadd rejects → the dedup claim is released (DEL) and the error propagates', async () => {
      // The claim is taken BEFORE the XADD. If the XADD fails (OOM is the
      // documented failure mode), the surviving claim would make every
      // redelivery hit `!claimed` and the notification would be silently
      // dropped — so a failed XADD must release the claim.
      const redis = createMockRedis();
      (redis.xadd as ReturnType<typeof vi.fn>).mockRejectedValueOnce(
        new Error('OOM command not allowed when used memory > maxmemory'),
      );

      const txHash = `0x${'f'.repeat(64)}`;
      const event = {
        eventType: 'DuelCreated',
        duelId: '9',
        player1: '0x1111111111111111111111111111111111111111' as `0x${string}`,
        player2: '0x2222222222222222222222222222222222222222' as `0x${string}`,
        gameType: 1,
        tierId: 2,
        entryAmount: '2000000',
        transactionHash: txHash as `0x${string}`,
        logIndex: 0,
        timestamp: Date.now(),
        aggregateId: '9',
      } as ChainEvent;

      await expect(enqueueNotification(redis, event)).rejects.toThrow('OOM command not allowed');

      expect(redis.del).toHaveBeenCalledTimes(1);
      expect(redis.del).toHaveBeenCalledWith(`ws:processed:${txHash}:0`);
    });

    it('xadd rejects AND del rejects → the claim-release failure is logged, not swallowed', async () => {
      // If the release also fails, a 24 h suppression window opens (the claim
      // survives and every redelivery hits `!claimed`) — that has to be
      // observable, and the original XADD error still propagates.
      const redis = createMockRedis();
      const warnSpy = vi.spyOn(logger, 'warn').mockImplementation(() => {});
      const errorSpy = vi.spyOn(logger, 'error').mockImplementation(() => {});
      (redis.xadd as ReturnType<typeof vi.fn>).mockRejectedValueOnce(
        new Error('OOM command not allowed when used memory > maxmemory'),
      );
      (redis.del as ReturnType<typeof vi.fn>).mockRejectedValueOnce(new Error('connection lost'));

      const txHash = `0x${'1'.repeat(64)}`;
      const event = {
        eventType: 'DuelCancelled',
        duelId: '9',
        player: '0x4444444444444444444444444444444444444444' as `0x${string}`,
        transactionHash: txHash as `0x${string}`,
        logIndex: 1,
        timestamp: Date.now(),
        aggregateId: '9',
      } as ChainEvent;

      // The original XADD error propagates — the del failure does not mask it.
      await expect(enqueueNotification(redis, event)).rejects.toThrow('OOM command not allowed');

      // The silent catch is gone: the failed release is warn-logged, and the
      // error field distinguishes a connection drop from any other release
      // failure (matches the xadd_failed pattern).
      expect(warnSpy).toHaveBeenCalledWith('outbox:claim_release_failed', {
        dedupKey: `${txHash}:1`,
        error: expect.stringContaining('connection lost'),
      });
      // …and the xadd_failed log carries the error, so OOM is distinguishable
      // from a connection drop.
      expect(errorSpy).toHaveBeenCalledWith('outbox:xadd_failed', {
        dedupKey: `${txHash}:1`,
        stream: 'ws:outbox',
        error: expect.stringContaining('OOM command not allowed'),
      });
      warnSpy.mockRestore();
      errorSpy.mockRestore();
    });
  });
});
