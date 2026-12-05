/**
 * S4.f — both queue implementations record pairings into the P-BW detector.
 *
 * This is the integration seam of T1: the detector is only as good as its
 * wiring, and the two implementations (in-memory `MatchmakingQueue`, Redis-
 * backed `RedisMatchmakingQueue`) pair through completely different code
 * paths (array shift vs atomic Lua). If either forgets the record call, the
 * report undercounts exactly the pair a fabricator candidates hardest —
 * their own. The design constraint this suite pins: recording MUST NOT be
 * observable in pairing behavior (results identical with the detector
 * empty, filled, or broken).
 */

import type { Redis } from 'ioredis';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { logger } from '../logger.js';
import { recordPairingBestEffort } from './collusion-detector.js';
import { MatchmakingQueue } from './queue.js';
import { RedisMatchmakingQueue } from './redis-queue.js';

const A = '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa' as const;
const B = '0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb' as const;
const C = '0xcccccccccccccccccccccccccccccccccccccccc' as const;

/** Deterministic test clock past PAIR_TTL origin so records stay fresh. */
const _NOW = 1_000_000_000;

describe('tryMatch records into the collusion detector (T1 wiring)', () => {
  beforeEach(() => {
    vi.spyOn(logger, 'info').mockImplementation(() => {});
  });

  it('W.1 — in-memory queue: two joins then tryMatch records the pair', async () => {
    const q = new MatchmakingQueue();
    await q.addPlayer(A, 1, 0);
    await q.addPlayer(B, 1, 0);
    const match = await q.tryMatch(1, 0);
    expect(match).toMatchObject({ player1: A, player2: B });
    const detector = (
      q as unknown as { collusion: { detect(now?: number): { totalObservations: number } } }
    ).collusion;
    expect(detector.detect().totalObservations).toBe(1);
  });

  it('W.2 — in-memory queue: a detector that throws degrades to warn, match survives', async () => {
    const q = new MatchmakingQueue();
    vi.spyOn(logger, 'warn').mockImplementation(() => {});
    // Force the internal detector to throw on record — the wrapper must catch.
    const detector = (q as unknown as { collusion: { record(...args: unknown[]): void } })
      .collusion;
    detector.record = () => {
      throw new Error('injected');
    };
    await q.addPlayer(A, 1, 0);
    await q.addPlayer(B, 1, 0);
    const match = await q.tryMatch(1, 0);
    expect(match).toMatchObject({ player1: A, player2: B });
    const warns = vi
      .mocked(logger.warn)
      .mock.calls.filter((c) => c[0] === 'collusion:record_failed');
    expect(warns).toHaveLength(1);
  });

  it('W.3 — redis queue: atomicPair result records the pair (mocked Lua contract)', async () => {
    const atomicPair = vi.fn().mockResolvedValue([A, 111, B, 222, '0', '1500', '1500']);
    const redis = {
      defineCommand: vi.fn(),
      atomicPair,
    } as unknown as Redis;
    const q = new RedisMatchmakingQueue(redis);
    const match = await q.tryMatch(1, 0);
    expect(match).toMatchObject({ player1: A, player2: B });
    const detector = (
      q as unknown as {
        collusion: {
          detect(now?: number): { topPairs: { count: number }[]; totalObservations: number };
        };
      }
    ).collusion;
    const report = detector.detect();
    // One pairing → one observation; topPairs requires >= 2 (no false positives).
    expect(report.totalObservations).toBe(1);
    expect(report.topPairs).toHaveLength(0);
  });

  it('W.4 — the fail-open wrapper is genuinely swallows-safe against the real logger', () => {
    // Direct: any throw from the record call must not cross this line.
    const broken = {
      record: () => {
        throw new Error('x');
      },
    };
    expect(() => recordPairingBestEffort(broken as never, A, B, 0, logger)).not.toThrow();
  });

  it('W.5 — pairing result is identical whether the detector is fresh or loaded', async () => {
    const fresh = new MatchmakingQueue();
    await fresh.addPlayer(A, 1, 0);
    await fresh.addPlayer(B, 1, 0);
    const m1 = await fresh.tryMatch(1, 0);

    const loaded = new MatchmakingQueue();
    const det = (
      loaded as unknown as { collusion: { record(p1: string, p2: string, at: number): void } }
    ).collusion;
    for (let i = 0; i < 50; i++) {
      det.record(
        `0x${(0x100 + i).toString(16).padStart(40, '0')}` as `0x${string}`,
        `0x${(0x200 + i).toString(16).padStart(40, '0')}` as `0x${string}`,
        0,
      );
    }
    await loaded.addPlayer(A, 1, 0);
    await loaded.addPlayer(B, 1, 0);
    await loaded.addPlayer(C, 1, 0);
    const m2 = await loaded.tryMatch(1, 0);

    // Same FIFO pairing regardless of detector load — no ordering effect (S2).
    expect(m1).toMatchObject({ player1: A, player2: B });
    expect(m2).toMatchObject({ player1: A, player2: B });
  });
});
