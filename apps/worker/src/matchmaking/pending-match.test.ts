import type { Redis } from 'ioredis';
import { describe, expect, it, vi } from 'vitest';
import {
  clearPendingMatch,
  PENDING_MATCH_READ_TIMEOUT_MS,
  PENDING_MATCH_TTL_MS,
  pendingMatchKey,
  readPendingMatch,
} from './pending-match.js';

function createRedis() {
  const hashes = new Map<string, Record<string, string>>();
  const deleted: string[] = [];

  const redis = {
    async hgetall(key: string) {
      return hashes.get(key) ?? {};
    },
    async del(...keys: string[]) {
      for (const key of keys) {
        deleted.push(key);
        hashes.delete(key);
      }
      return keys.length;
    },
  };

  return { redis: redis as unknown as Redis, hashes, deleted };
}

const A = '0xAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA' as const;
const B = '0xBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB' as const;
const C = '0xCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCC' as const;

function propose(
  hashes: Map<string, Record<string, string>>,
  address: string,
  partner: string,
  role: 'creator' | 'joiner',
  roleSince = '1700000000000',
) {
  hashes.set(pendingMatchKey(address), {
    partner,
    gameType: '0',
    tierId: '1',
    role,
    roleSince,
  });
}

describe('pending match — reading', () => {
  it('returns null when the player has no proposal', async () => {
    const { redis } = createRedis();
    expect(await readPendingMatch(redis, A)).toBeNull();
  });

  it('reads the role the pairing script assigned', async () => {
    const { redis, hashes } = createRedis();
    propose(hashes, A, B, 'creator');
    propose(hashes, B, A, 'joiner');

    const mine = await readPendingMatch(redis, A);
    const theirs = await readPendingMatch(redis, B);

    expect(mine?.role).toBe('creator');
    expect(theirs?.role).toBe('joiner');
  });

  it('preserves the queue score, which is the FIFO position to restore on timeout', async () => {
    const { redis, hashes } = createRedis();
    propose(hashes, A, B, 'creator', '1700000000123');

    expect((await readPendingMatch(redis, A))?.roleSince).toBe(1_700_000_000_123n);
  });

  it('is case-insensitive on the address key, because addresses arrive in any case', async () => {
    const { redis, hashes } = createRedis();
    propose(hashes, A.toLowerCase(), B, 'creator');

    expect(await readPendingMatch(redis, A)).not.toBeNull();
  });

  it('treats a hash without a partner as no proposal: a torn write must not look like a match', async () => {
    const { redis, hashes } = createRedis();
    hashes.set(pendingMatchKey(A), { role: 'creator' });

    expect(await readPendingMatch(redis, A)).toBeNull();
  });

  it('defaults an unknown role to joiner instead of inventing a creator', async () => {
    const { redis, hashes } = createRedis();
    hashes.set(pendingMatchKey(A), { partner: B, gameType: '0', tierId: '1', role: 'nonsense' });

    expect((await readPendingMatch(redis, A))?.role).toBe('joiner');
  });
});

describe('pending match — clearing', () => {
  it('removes both sides of the proposal', async () => {
    const { redis, hashes } = createRedis();
    propose(hashes, A, B, 'creator');
    propose(hashes, B, A, 'joiner');

    await clearPendingMatch(redis, A, B);

    expect(await readPendingMatch(redis, A)).toBeNull();
    expect(await readPendingMatch(redis, B)).toBeNull();
  });

  it('does nothing when there is no proposal', async () => {
    const { redis, deleted } = createRedis();
    await clearPendingMatch(redis, A, B);

    expect(deleted).toEqual([]);
  });

  it('refuses to clear a proposal that belongs to a different partner', async () => {
    // The pair timed out, the player was re-paired, and the late cleanup from the
    // old pair must not erase the new proposal: that would strand the new partner.
    const { redis, hashes } = createRedis();
    propose(hashes, A, C, 'creator');

    await clearPendingMatch(redis, A, B);

    expect((await readPendingMatch(redis, A))?.partner).toBe(C);
  });

  it('clears unconditionally when no partner is given, for shutdown cleanup', async () => {
    const { redis, hashes } = createRedis();
    propose(hashes, A, C, 'creator');

    await clearPendingMatch(redis, A);

    expect(await readPendingMatch(redis, A)).toBeNull();
  });
});

describe('pending match — timing', () => {
  it('expires well inside the on-chain queue-entry TTL but past the tier-1 queue timeout', () => {
    // ADR-0040: 90s buys slow RPC clients (and humans) real signing room while
    // staying far inside the vault's QUEUE_TTL (600s, CryptoDuelsVaultQueue.sol)
    // so a stalled pairing dissolves first and the sweeper re-queues both
    // players while their escrowed entries are still live. It also stays well
    // above the tier-1 queue timeout (30s) so the bot-vs-human precedence from
    // odd/tasks/bot-fallback-liveness.md is unchanged.
    expect(PENDING_MATCH_TTL_MS).toBe(90_000);
    expect(PENDING_MATCH_TTL_MS).toBeLessThan(600_000);
    expect(PENDING_MATCH_TTL_MS).toBeGreaterThan(30_000);
  });
});

describe('pending match — read timeout', () => {
  it('rejects a hung hgetall instead of stalling the matchmaking path', async () => {
    vi.useFakeTimers();
    const hangingRedis = {
      // hgetall never settles — a wedged Redis read
      hgetall: () => new Promise<Record<string, string>>(() => {}),
    } as unknown as Redis;

    const pending = readPendingMatch(hangingRedis, A);

    // Register the settlement handler before the production timeout fires,
    // so the timeout rejection is never unhandled. Bounded by a sentinel so a
    // missing timeout settles as 'hung' fast instead of hanging the test.
    const outcomePromise = new Promise<'resolved' | 'rejected' | 'hung'>((resolve) => {
      let settled = false;
      const finish = (value: 'resolved' | 'rejected'): void => {
        if (!settled) {
          settled = true;
          resolve(value);
        }
      };
      pending.then(
        () => finish('resolved'),
        () => finish('rejected'),
      );
      setTimeout(() => {
        if (!settled) {
          settled = true;
          resolve('hung');
        }
      }, PENDING_MATCH_READ_TIMEOUT_MS + 1_000);
    });
    await vi.advanceTimersByTimeAsync(PENDING_MATCH_READ_TIMEOUT_MS);
    await vi.advanceTimersByTimeAsync(1_000);
    const outcome = await outcomePromise;

    expect(outcome).toBe('rejected');
    await expect(pending).rejects.toThrow(/Timeout after \d+ms/);
  });
});
