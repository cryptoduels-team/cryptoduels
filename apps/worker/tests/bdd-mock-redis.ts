/**
 * BDD Mock Redis — factory that assembles command implementations
 * from `bdd-mock-redis-commands.ts` into a full `BDDMockRedis` instance.
 *
 * The store interfaces live here so test files can type the mock without
 * pulling in command implementations.
 *
 * Pub/Sub: module-level hub shared between instances (simulates ioredis-mock
 * in-process pub/sub cross-instance behavior). Each instance registers its
 * own handler set keyed by instance identity; publish fires all handlers
 * registered for the target channel.
 *
 * Pattern: factory function returning a plain object conforming to BDDMockRedis.
 */

import {
  cmdAtomicAddPlayer,
  cmdAtomicClearDuel,
  cmdAtomicPair,
  cmdDel,
  cmdExists,
  cmdExpire,
  cmdFlushall,
  cmdGet,
  cmdGetdel,
  cmdHdel,
  cmdHexists,
  cmdHget,
  cmdHgetall,
  cmdHset,
  cmdIncr,
  cmdSadd,
  cmdScan,
  cmdScard,
  cmdSet,
  cmdSismember,
  cmdSrem,
  cmdTtl,
  cmdZadd,
  cmdZcard,
  cmdZincrby,
  cmdZpopmin,
  cmdZrangebyscore,
  cmdZrem,
  cmdZrevrange,
  cmdZrevrank,
  cmdZscore,
} from './bdd-mock-redis-commands.js';

export interface BDDMockRedisStore {
  strings: Map<string, string>;
  hashes: Map<string, Map<string, string>>;
  sortedSets: Map<string, Map<string, number>>;
  sets: Map<string, Set<string>>;
  ttls: Map<string, number>;
}

/** Per-subscriber entry on the module-level pub/sub hub. */
interface ChannelSub {
  instanceId: number;
  handler: (channel: string, message: string) => void;
}

/** Module-level pub/sub hub: channel → per-instance subscriber entries. */
const channelSubs = new Map<string, ChannelSub[]>();

let _instanceCounter = 0;

export interface BDDMockRedis {
  readonly _store: BDDMockRedisStore;
  get: (key: string) => Promise<string | null>;
  set: (key: string, value: string, ...args: unknown[]) => Promise<string>;
  getdel: (key: string) => Promise<string | null>;
  del: (...keys: string[]) => Promise<number>;
  exists: (...keys: string[]) => Promise<number>;
  incr: (key: string) => Promise<number>;
  expire: (key: string, seconds: number) => Promise<number>;
  ttl: (key: string) => Promise<number>;
  hget: (key: string, field: string) => Promise<string | null>;
  hset: (key: string, ...args: unknown[]) => Promise<number>;
  hgetall: (key: string) => Promise<Record<string, string>>;
  hdel: (key: string, ...fields: string[]) => Promise<number>;
  hexists: (key: string, field: string) => Promise<number>;
  zadd: (key: string, ...args: unknown[]) => Promise<number>;
  zrem: (key: string, ...members: string[]) => Promise<number>;
  zcard: (key: string) => Promise<number>;
  zscore: (key: string, member: string) => Promise<string | null>;
  zincrby: (key: string, increment: number, member: string) => Promise<string>;
  zpopmin: (key: string, count?: number) => Promise<Array<{ value: string; score: number }>>;
  zrangebyscore: (key: string, min: string, max: string) => Promise<string[]>;
  zrevrange: (key: string, start: number, stop: number, ...args: unknown[]) => Promise<string[]>;
  zrevrank: (key: string, member: string) => Promise<number | null>;
  sadd: (key: string, ...members: string[]) => Promise<number>;
  srem: (key: string, ...members: string[]) => Promise<number>;
  sismember: (key: string, member: string) => Promise<number>;
  scard: (key: string) => Promise<number>;
  scan: (cursor: string, ...args: unknown[]) => Promise<[string, string[]]>;
  ping: () => Promise<string>;
  quit: () => Promise<string>;
  disconnect: () => Promise<void>;
  flushall: () => Promise<string>;
  flushdb: () => Promise<string>;
  on:
    & ((event: 'message', handler: (channel: string, message: string) => void) => BDDMockRedis)
    & ((event: string, handler: (...args: unknown[]) => void) => BDDMockRedis);
  once:
    & ((event: 'message', handler: (channel: string, message: string) => void) => BDDMockRedis)
    & ((event: string, handler: (...args: unknown[]) => void) => BDDMockRedis);
  off:
    & ((event: 'message', handler?: (channel: string, message: string) => void) => BDDMockRedis)
    & ((event: string, handler?: (...args: unknown[]) => void) => BDDMockRedis);
  emit: (event: string, ...args: unknown[]) => boolean;
  pipeline: () => BDDPipeline;
  defineCommand: (_name: string, _options: { numberOfKeys: number; lua: string }) => void;
  atomicAddPlayer: (
    playerKey: string,
    induelKey: string,
    queueKey: string,
    joinedAt: string,
    tierId: string,
    gameType: string,
    address: string,
    ttl: string,
  ) => Promise<[number, number | string]>;
  atomicPair: (
    queueKey: string,
    induelKey: string,
    tierId: string,
    gameType: string,
    playerKeyPrefix: string,
    duelKeyPrefix: string,
  ) => Promise<string[]>;
  atomicClearDuel: (induelKey: string, address: string, duelKeyPrefix: string) => Promise<number>;

  // Pub/sub methods (module-level hub)
  subscribe: (...channels: string[]) => Promise<number>;
  unsubscribe: (channel?: string) => Promise<number>;
  publish: (channel: string, message: string) => Promise<number>;
}

export interface BDDPipeline {
  exec: () => Promise<Array<[null, unknown] | [Error, null]>>;
  readonly length: number;
  [method: string]: unknown;
}

interface MockRedisOptions {
  initialStrings?: Record<string, string>;
  initialHashes?: Record<string, Record<string, string>>;
  initialSortedSets?: Record<string, Record<string, number>>;
  initialSets?: Record<string, string[]>;
}

export function createStore(options?: MockRedisOptions): BDDMockRedisStore {
  return {
    strings: new Map(Object.entries(options?.initialStrings ?? {})),
    hashes: new Map(
      Object.entries(options?.initialHashes ?? {}).map(([k, v]) => [k, new Map(Object.entries(v))]),
    ),
    sortedSets: new Map(
      Object.entries(options?.initialSortedSets ?? {}).map(([k, v]) => [
        k,
        new Map(Object.entries(v)),
      ]),
    ),
    sets: new Map(Object.entries(options?.initialSets ?? []).map(([k, v]) => [k, new Set(v)])),
    ttls: new Map(),
  };
}

function createRealPipeline(methods: Record<string, unknown>): BDDPipeline {
  const commands: Array<{ method: string; args: unknown[] }> = [];
  let execFn: (() => Promise<Array<[null, unknown] | [Error, null]>>) | null = null;

  const pipeExec = async (): Promise<Array<[null, unknown] | [Error, null]>> => {
    if (execFn) return execFn();
    const results: Array<[null, unknown] | [Error, null]> = [];
    for (const cmd of commands) {
      const fn = methods[cmd.method] as ((...args: unknown[]) => Promise<unknown>) | undefined;
      if (fn) {
        try {
          const result = await fn(...cmd.args);
          results.push([null, result]);
        } catch (err) {
          results.push([err as Error, null]);
        }
      } else {
        results.push([null, null]);
      }
    }
    return results;
  };

  const pipe: BDDPipeline = {
    exec: pipeExec,
    get length() {
      return commands.length;
    },
  };

  return new Proxy(pipe, {
    get(target, prop, receiver) {
      if (prop === 'exec') return target.exec;
      if (prop === 'length') return target.length;
      return (...args: unknown[]) => {
        commands.push({ method: String(prop), args });
        return receiver;
      };
    },
    set(_target, prop, value) {
      if (prop === 'exec' && typeof value === 'function') {
        execFn = value;
        return true;
      }
      return false;
    },
  });
}

export function createBDDMockRedis(options?: MockRedisOptions): BDDMockRedis {
  const store = createStore(options);
  const eventHandlers = new Map<string, Array<(...args: unknown[]) => void>>();

  // Unique instance identity for pub/sub subscriber isolation
  const instanceId = ++_instanceCounter;

  const get = async (key: string): Promise<string | null> => cmdGet(store, key);
  const set = async (key: string, value: string, ...args: unknown[]): Promise<string> => {
    const r = cmdSet(store, key, value, ...args);
    return r as unknown as string;
  };
  const getdel = async (key: string): Promise<string | null> => cmdGetdel(store, key);
  const del = async (...keys: string[]): Promise<number> => cmdDel(store, ...keys);
  const exists = async (...keys: string[]): Promise<number> => cmdExists(store, ...keys);
  const incr = async (key: string): Promise<number> => cmdIncr(store, key);
  const expire = async (key: string, seconds: number): Promise<number> =>
    cmdExpire(store, key, seconds);
  const ttl = async (key: string): Promise<number> => cmdTtl(store, key);
  const hget = async (key: string, field: string): Promise<string | null> =>
    cmdHget(store, key, field);
  const hset = async (key: string, ...args: unknown[]): Promise<number> =>
    cmdHset(store, key, ...args);
  const hgetall = async (key: string): Promise<Record<string, string>> => cmdHgetall(store, key);
  const hdel = async (key: string, ...fields: string[]): Promise<number> =>
    cmdHdel(store, key, ...fields);
  const hexists = async (key: string, field: string): Promise<number> =>
    cmdHexists(store, key, field);
  const zadd = async (key: string, ...args: unknown[]): Promise<number> =>
    cmdZadd(store, key, ...args);
  const zrem = async (key: string, ...members: string[]): Promise<number> =>
    cmdZrem(store, key, ...members);
  const zcard = async (key: string): Promise<number> => cmdZcard(store, key);
  const zscore = async (key: string, member: string): Promise<string | null> =>
    cmdZscore(store, key, member);
  const zincrby = async (key: string, increment: number, member: string): Promise<string> =>
    cmdZincrby(store, key, increment, member);
  const zpopmin = async (
    key: string,
    count?: number,
  ): Promise<Array<{ value: string; score: number }>> => cmdZpopmin(store, key, count);
  const zrevrange = async (
    key: string,
    start: number,
    stop: number,
    ...args: unknown[]
  ): Promise<string[]> => cmdZrevrange(store, key, start, stop, ...args);
  const zrevrank = async (key: string, member: string): Promise<number | null> =>
    cmdZrevrank(store, key, member);
  const zrangebyscore = async (key: string, min: string, max: string): Promise<string[]> =>
    cmdZrangebyscore(store, key, min, max);
  const sadd = async (key: string, ...members: string[]): Promise<number> =>
    cmdSadd(store, key, ...members);
  const srem = async (key: string, ...members: string[]): Promise<number> =>
    cmdSrem(store, key, ...members);
  const sismember = async (key: string, member: string): Promise<number> =>
    cmdSismember(store, key, member);
  const scard = async (key: string): Promise<number> => cmdScard(store, key);
  const scan = async (cursor: string, ...args: unknown[]): Promise<[string, string[]]> =>
    cmdScan(store, cursor, ...args);

  // ── Pub/Sub hub methods ────────────────────────────────────────────

  /**
   * Subscribe to one or more channels on the module-level hub.
   * Returns the number of channels subscribed.
   */
  const subscribe = async (...channels: string[]): Promise<number> => {
    for (const channel of channels) {
      if (!channelSubs.has(channel)) {
        channelSubs.set(channel, []);
      }
      const subs = channelSubs.get(channel)!;
      // Idempotent: never register the same instance twice on a channel.
      if (subs.some((s) => s.instanceId === instanceId)) continue;
      subs.push({
        instanceId,
        handler: (ch: string, msg: string) => {
          emit('message', ch, msg);
        },
      });
    }
    return channels.length;
  };

  /**
   * Unsubscribe from a channel, or all channels if no argument.
   * Returns the number of subscriptions removed.
   */
  const unsubscribe = async (channel?: string): Promise<number> => {
    if (channel) {
      const subs = channelSubs.get(channel);
      if (subs) {
        const before = subs.length;
        const filtered = subs.filter((s) => s.instanceId !== instanceId);
        channelSubs.set(channel, filtered);
        return before - filtered.length;
      }
    } else {
      // Unsubscribe from all: remove this instance's entries everywhere
      let removed = 0;
      for (const [ch, subs] of channelSubs) {
        const filtered = subs.filter((s) => s.instanceId !== instanceId);
        removed += subs.length - filtered.length;
        if (filtered.length === 0) {
          channelSubs.delete(ch);
        } else {
          channelSubs.set(ch, filtered);
        }
      }
      return removed;
    }
    return 0;
  };

  /**
   * Publish a message to a channel on the module-level hub.
   * Returns the number of subscribers that received the message.
   */
  const publish = async (channel: string, message: string): Promise<number> => {
    const subs = channelSubs.get(channel);
    if (!subs || subs.length === 0) return 0;
    for (const sub of subs) {
      sub.handler(channel, message);
    }
    return subs.length;
  };

  let _pipelineNesting = 0;
  const pipeline = (): BDDPipeline => {
    _pipelineNesting++;
    try {
      return createRealPipeline({
        get,
        set,
        getdel,
        del,
        exists,
        incr,
        expire,
        ttl,
        hget,
        hset,
        hgetall,
        hdel,
        hexists,
        zadd,
        zrem,
        zcard,
        zscore,
        zincrby,
        zpopmin,
        zrevrange,
        zrevrank,
        zrangebyscore,
        sadd,
        srem,
        sismember,
        scard,
        scan,
        flushall,
        flushdb,
      } as unknown as Record<string, unknown>);
    } finally {
      _pipelineNesting--;
    }
  };

  function on(
    event: 'message',
    handler: (channel: string, message: string) => void,
  ): BDDMockRedis;
  function on(event: string, handler: (...args: unknown[]) => void): BDDMockRedis;
  function on(event: string, handler: (...args: any[]) => void): BDDMockRedis {
    if (!eventHandlers.has(event)) eventHandlers.set(event, []);
    eventHandlers.get(event)!.push(handler);
    return mock;
  }

  function once(
    event: 'message',
    handler: (channel: string, message: string) => void,
  ): BDDMockRedis;
  function once(event: string, handler: (...args: unknown[]) => void): BDDMockRedis;
  function once(event: string, handler: (...args: any[]) => void): BDDMockRedis {
    const wrapper = (...args: unknown[]) => {
      handler(...args);
      const h = eventHandlers.get(event);
      if (h) {
        const i = h.indexOf(wrapper);
        if (i >= 0) h.splice(i, 1);
      }
    };
    if (!eventHandlers.has(event)) eventHandlers.set(event, []);
    eventHandlers.get(event)!.push(wrapper);
    return mock;
  }

  function off(
    event: 'message',
    handler?: (channel: string, message: string) => void,
  ): BDDMockRedis;
  function off(event: string, handler?: (...args: unknown[]) => void): BDDMockRedis;
  function off(event: string, handler?: (...args: any[]) => void): BDDMockRedis {
    if (!handler) {
      eventHandlers.delete(event);
      return mock;
    }
    const h = eventHandlers.get(event);
    if (h) {
      const i = h.indexOf(handler);
      if (i >= 0) h.splice(i, 1);
    }
    return mock;
  }

  function emit(event: string, ...args: unknown[]): boolean {
    const handlers = eventHandlers.get(event);
    if (handlers) {
      for (const h of handlers) {
        h(...args);
      }
    }
    return true;
  }

  const ping = async (): Promise<string> => 'PONG';
  const quit = async (): Promise<string> => 'OK';
  const disconnect = async (): Promise<void> => undefined;
  const flushall = async (): Promise<string> => {
    cmdFlushall(store);
    // Clear pub/sub hub subscribers for this instance (test isolation)
    for (const [ch, subs] of channelSubs) {
      const filtered = subs.filter((s) => s.instanceId !== instanceId);
      if (filtered.length === 0) {
        channelSubs.delete(ch);
      } else {
        channelSubs.set(ch, filtered);
      }
    }
    return 'OK';
  };
  const flushdb = flushall;

  const defineCommand = (
    _name: string,
    _options: { numberOfKeys: number; lua: string },
  ): void => {};

  const atomicAddPlayer = async (
    playerKey: string,
    induelKey: string,
    queueKey: string,
    joinedAt: string,
    tierId: string,
    gameType: string,
    address: string,
    ttl: string,
  ): Promise<[number, number | string]> =>
    cmdAtomicAddPlayer(
      store,
      playerKey,
      induelKey,
      queueKey,
      joinedAt,
      tierId,
      gameType,
      address,
      ttl,
    );

  const atomicPair = async (
    queueKey: string,
    induelKey: string,
    _tierId: string,
    _gameType: string,
    playerKeyPrefix: string,
    duelKeyPrefix: string,
  ): Promise<string[]> => {
    const result = cmdAtomicPair(store, queueKey, induelKey, playerKeyPrefix, duelKeyPrefix);
    return result ?? [];
  };

  const atomicClearDuel = async (
    induelKey: string,
    address: string,
    duelKeyPrefix: string,
  ): Promise<number> => cmdAtomicClearDuel(store, induelKey, address, duelKeyPrefix);

  const mock: BDDMockRedis = {
    _store: store,
    get,
    set,
    getdel,
    del,
    exists,
    incr,
    expire,
    ttl,
    hget,
    hset,
    hgetall,
    hdel,
    hexists,
    zadd,
    zrem,
    zcard,
    zscore,
    zincrby,
    zpopmin,
    zrevrange,
    zrevrank,
    zrangebyscore,
    sadd,
    srem,
    sismember,
    scard,
    scan,
    pipeline,
    on,
    once,
    off,
    emit,
    ping,
    quit,
    disconnect,
    flushall,
    flushdb,
    defineCommand,
    atomicAddPlayer,
    atomicPair,
    atomicClearDuel,
    subscribe,
    unsubscribe,
    publish,
  };

  return mock;
}