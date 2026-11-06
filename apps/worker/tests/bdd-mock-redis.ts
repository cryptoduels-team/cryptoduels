/**
 * BDD Mock Redis — factory assembling command implementations from
 * `bdd-mock-redis-*.ts` modules into a `BDDMockRedis` instance.
 *
 * Pub/Sub hub lives in bdd-mock-redis-pubsub.ts (module-level Map shared
 * between instances).  EventEmitter helpers are defined inline below (chaining).
 *
 * Pattern: factory function returning a plain object conforming to BDDMockRedis.
 */

import {
  cmdAtomicAddPlayer,
  cmdAtomicClearDuel,
  cmdAtomicPair,
  cmdAtomicRemovePlayer,
} from './bdd-mock-redis-atomic.js';
import { cmdFlushall } from './bdd-mock-redis-flush.js';
import {
  cmdHdel,
  cmdHexists,
  cmdHget,
  cmdHgetall,
  cmdHset,
} from './bdd-mock-redis-hash-commands.js';
import { createRealPipeline } from './bdd-mock-redis-pipeline.js';
import { createPubSubHub } from './bdd-mock-redis-pubsub.js';
import { cmdScan } from './bdd-mock-redis-scan.js';
import { cmdSadd, cmdScard, cmdSismember, cmdSrem } from './bdd-mock-redis-set-commands.js';
import {
  cmdZadd,
  cmdZcard,
  cmdZincrby,
  cmdZpopmin,
  cmdZrangebyscore,
  cmdZrem,
  cmdZrevrange,
  cmdZrevrank,
  cmdZscore,
} from './bdd-mock-redis-sorted-set-commands.js';
import { type BDDMockRedisStore, createStore } from './bdd-mock-redis-store.js';
import {
  cmdDel,
  cmdExists,
  cmdExpire,
  cmdGet,
  cmdGetdel,
  cmdIncr,
  cmdSet,
  cmdTtl,
} from './bdd-mock-redis-string-commands.js';

export interface BDDPipeline {
  exec: () => Promise<Array<[null, unknown] | [Error, null]>>;
  readonly length: number;
  [method: string]: unknown;
}

type MockRedisHandler = (channel: string, message: string) => void;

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
  on: (event: string, handler: (channel: string, message: string) => void) => BDDMockRedis;
  once: (event: string, handler: (channel: string, message: string) => void) => BDDMockRedis;
  off: (event: string, handler?: (channel: string, message: string) => void) => BDDMockRedis;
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
  atomicRemovePlayer: (
    queueKey: string,
    playerKey: string,
    graceKey: string,
    address: string,
    disconnect: string,
    tierId: string,
    gameType: string,
    joinedAt: string,
    graceTtl: string,
  ) => Promise<number>;
  subscribe: (...channels: string[]) => Promise<number>;
  unsubscribe: (channel?: string) => Promise<number>;
  publish: (channel: string, message: string) => Promise<number>;
}

export function createBDDMockRedis(options?: {
  initialStrings?: Record<string, string>;
  initialHashes?: Record<string, Record<string, string>>;
  initialSortedSets?: Record<string, Record<string, number>>;
  initialSets?: Record<string, string[]>;
}): BDDMockRedis {
  const store = createStore(options);
  const eventHandlers = new Map<string, MockRedisHandler[]>();
  const instanceId = ++_instanceCounter;
  const hub = createPubSubHub();

  // ── Command wire-ups ─────────────────────────────────────────────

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

  // ── Pub/Sub hub ──────────────────────────────────────────────────

  const subscribe = async (...channels: string[]): Promise<number> =>
    hub.subscribe(instanceId, channels, (_event, ch, msg) =>
      emit('message', ch as string, msg as string),
    );

  const unsubscribe = async (channel?: string): Promise<number> =>
    hub.unsubscribe(instanceId, channel);

  const publish = async (channel: string, message: string): Promise<number> =>
    hub.publish(channel, message);

  // ── Pipeline ─────────────────────────────────────────────────────

  const pipeline = (): BDDPipeline =>
    createRealPipeline({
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

  // ── EventEmitter ─────────────────────────────────────────────────

  function on(event: string, handler: (channel: string, message: string) => void): BDDMockRedis {
    if (!eventHandlers.has(event)) eventHandlers.set(event, []);
    eventHandlers.get(event)!.push(handler);
    return mock;
  }

  function once(event: string, handler: (channel: string, message: string) => void): BDDMockRedis {
    const wrapper = (channel: string, message: string) => {
      handler(channel, message);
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

  function off(event: string, handler?: (channel: string, message: string) => void): BDDMockRedis {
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
        h(args[0] as string, args[1] as string);
      }
    }
    return true;
  }

  // ── Misc commands ────────────────────────────────────────────────

  const ping = async (): Promise<string> => 'PONG';
  const quit = async (): Promise<string> => 'OK';
  const disconnect = async (): Promise<void> => undefined;
  const flushall = async (): Promise<string> => {
    cmdFlushall(store);
    hub.flushSubscribers(instanceId);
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

  const atomicRemovePlayer = async (
    queueKey: string,
    playerKey: string,
    graceKey: string,
    address: string,
    disconnect: string,
    tierId: string,
    gameType: string,
    joinedAt: string,
    graceTtl: string,
  ): Promise<number> =>
    cmdAtomicRemovePlayer(
      store,
      queueKey,
      playerKey,
      graceKey,
      address,
      disconnect,
      tierId,
      gameType,
      joinedAt,
      graceTtl,
    );

  // ── Assemble mock ────────────────────────────────────────────────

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
    atomicRemovePlayer,
    subscribe,
    unsubscribe,
    publish,
  };

  return mock;
}

let _instanceCounter = 0;
