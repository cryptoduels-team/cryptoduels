import type { ServerMessage } from '@cryptoduels/shared/types/message-server';
import type { Redis } from 'ioredis';
import { describe, expect, it } from 'vitest';
import {
  joinReadyMarkerKey,
  notifyJoinReady,
  notifyJoinReadyFromEvent,
} from './notify-join-ready.js';

const CREATOR = '0xAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA' as const;
const JOINER = '0xBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB' as const;

function createDeps(
  options: { proposal?: boolean; notifyReturns?: boolean; markerTaken?: boolean } = {},
) {
  const { proposal = true, notifyReturns = true, markerTaken = false } = options;
  const sent: Array<{ address: string; message: ServerMessage }> = [];
  const markers = new Set<string>();

  const redis = {
    async hgetall(key: string) {
      if (!proposal) return {};
      if (key.endsWith(CREATOR.toLowerCase()) || key.endsWith(CREATOR)) {
        return { partner: JOINER, gameType: '3', tierId: '1', role: 'creator', roleSince: '100' };
      }
      return {};
    },
    async set(key: string, _value: string, _ex: string, _ttl: number, _nx: string) {
      if (markerTaken || markers.has(key)) return null;
      markers.add(key);
      return 'OK';
    },
  };

  return {
    deps: {
      redis: redis as unknown as Redis,
      notifyPlayer: (address: `0x${string}`, message: ServerMessage) => {
        if (!notifyReturns) return false;
        sent.push({ address, message });
        return true;
      },
    },
    sent,
    markers,
  };
}

const args = { intentId: 42n, creator: CREATOR, gameType: 3, tierId: 1 };

describe('match:join_ready — handing the opponent the id they were missing', () => {
  it('tells the opponent with the intent id, so they can sign joinDuel', async () => {
    const { deps, sent } = createDeps();

    const result = await notifyJoinReady(deps, args);

    expect(result.notified).toBe(true);
    expect(sent).toHaveLength(1);
    expect(sent[0]?.address).toBe(JOINER);
    expect(sent[0]?.message).toMatchObject({
      type: 'match:join_ready',
      payload: { intentId: '42', opponent: CREATOR, gameType: 3, tier: 1 },
    });
  });

  it('says nothing when the intent was not created by a pairing', async () => {
    // A player who opens an intent by hand from the lobby has no proposal, so
    // there is no opponent waiting and nobody to notify.
    const { deps, sent } = createDeps({ proposal: false });

    const result = await notifyJoinReady(deps, args);

    expect(result).toEqual({ notified: false, reason: 'NO_PROPOSAL' });
    expect(sent).toHaveLength(0);
  });

  it('notifies once even when the same log is processed twice', async () => {
    // Production reality: a restart replays, a reorg re-adds. A duplicate notice
    // is noise in the UI, so the intent is claimed before sending.
    const { deps } = createDeps();
    await notifyJoinReady(deps, args);

    const second = await notifyJoinReady(deps, args);

    expect(second).toEqual({ notified: false, reason: 'ALREADY_NOTIFIED' });
  });

  it('claims the intent with a marker that expires with the intent itself', async () => {
    const { deps, markers } = createDeps();

    await notifyJoinReady(deps, args);

    expect([...markers]).toEqual([joinReadyMarkerKey(42n)]);
  });

  it('reports an undelivered notice instead of pretending the opponent knows', async () => {
    const { deps } = createDeps({ notifyReturns: false });

    const result = await notifyJoinReady(deps, args);

    expect(result).toEqual({ notified: false, reason: 'NOTIFY_FAILED' });
  });

  it('never throws, because the event pipeline also resolves duels that move money', async () => {
    const deps = {
      redis: {
        async hgetall() {
          throw new Error('redis down');
        },
        async set() {
          return 'OK';
        },
      } as unknown as Redis,
      notifyPlayer: () => true,
    };

    await expect(notifyJoinReady(deps, args)).resolves.toEqual({
      notified: false,
      reason: 'NOTIFY_FAILED',
    });
  });

  it('is never a duel: the type is match:join_ready, not match:found', async () => {
    const { deps, sent } = createDeps();

    await notifyJoinReady(deps, args);

    expect(sent[0]?.message.type).not.toBe('match:found');
  });
});

describe('notifyJoinReadyFromEvent — the processor-facing wrapper', () => {
  const sessions = () => {
    const sent: string[] = [];
    return {
      sent,
      sessions: {
        notifyPlayer: (address: `0x${string}`) => {
          sent.push(address);
          return true;
        },
      },
    };
  };

  it('does nothing on a reorg, because the log no longer exists', async () => {
    const { deps } = createDeps();
    const spy = sessions();

    await notifyJoinReadyFromEvent(deps.redis, spy.sessions as never, args, true);

    expect(spy.sent).toEqual([]);
  });

  it('does nothing without Redis, instead of guessing an opponent', async () => {
    const spy = sessions();

    await notifyJoinReadyFromEvent(undefined, spy.sessions as never, args, false);

    expect(spy.sent).toEqual([]);
  });

  it('ignores an event without an intent id', async () => {
    const { deps } = createDeps();
    const spy = sessions();

    await notifyJoinReadyFromEvent(deps.redis, spy.sessions as never, {}, false);

    expect(spy.sent).toEqual([]);
  });
});

describe('notifyJoinReadyFromEvent — the path production actually runs', () => {
  const CREATOR = '0xAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA' as const;
  const JOINER = '0xBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB' as const;

  function wired() {
    const sent: Array<{ address: string; message: ServerMessage }> = [];
    const redis = {
      async hgetall(key: string) {
        if (key.includes(CREATOR.toLowerCase())) {
          return { partner: JOINER, gameType: '0', tierId: '2', role: 'creator', roleSince: '7' };
        }
        return {};
      },
      async set() {
        return 'OK';
      },
    };
    const sessions = {
      notifyPlayer: (address: `0x${string}`, message: ServerMessage) => {
        sent.push({ address, message });
        return true;
      },
    };
    return { redis: redis as unknown as Redis, sessions, sent };
  }

  // The event declares `uint8 tier` (CryptoDuelsVaultAdmin.sol:179), not `tierId`.
  // This test pins that reading, because reading the wrong field yields NaN and
  // nothing else fails: the wire format tolerates it and the client would show a
  // broken countdown.
  const eventArgs = {
    intentId: 99n,
    player: CREATOR,
    gameType: 0,
    tier: 2,
    amount: 1_000_000n,
    expiresAt: 1_800_000_000n,
  };

  it('delivers the notice from a real event argument shape', async () => {
    const { redis, sessions, sent } = wired();

    await notifyJoinReadyFromEvent(redis, sessions, eventArgs, false);

    expect(sent).toHaveLength(1);
    expect(sent[0]?.address).toBe(JOINER);
    expect(sent[0]?.message.type).toBe('match:join_ready');
  });

  it('carries a numeric tier, never NaN, and a string intent id for the wire', async () => {
    const { redis, sessions, sent } = wired();

    await notifyJoinReadyFromEvent(redis, sessions, eventArgs, false);

    const first = sent[0] as { message: { payload: Record<string, unknown> } };
    const payload = first.message.payload;
    expect(payload.tier).toBe(2);
    expect(Number.isNaN(payload.tier)).toBe(false);
    expect(payload.intentId).toBe('99');
    expect(payload.opponent).toBe(CREATOR);
  });
});
