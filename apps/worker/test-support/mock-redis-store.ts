/**
 * Lightweight in-memory Redis mock for unit tests.
 *
 * Replaces ioredis-mock (requires ioredis@^5, uses fengari for Lua).
 * Backed by plain Maps — no network, no Lua engine, no fengari globals.
 *
 * Usage:
 *   import { createMockRedis } from '../../test-support/mock-redis-store.js';
 *   // (shown from apps/worker/src/<module>/ -- adjust the depth)
 *   const redis = createMockRedis();
 */

import { vi } from 'vitest';
import {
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
  cmdSetEx,
  cmdSismember,
  cmdSmembers,
  cmdSrem,
  cmdTtl,
  cmdZadd,
  cmdZcard,
  cmdZincrby,
  cmdZpopmin,
  cmdZrem,
  cmdZrevrange,
  cmdZrevrank,
  cmdZscore,
} from './mock-redis-commands.js';
import { createEventEmitter } from './mock-redis-events.js';
import { createLuaCommands } from './mock-redis-lua.js';
import { createRealPipeline } from './mock-redis-pipeline.js';

// Re-export store shape for consumers that need it (e.g. mock-redis-lua.ts)
export interface MockRedisStore {
  strings: Map<string, string>;
  hashes: Map<string, Map<string, string>>;
  sortedSets: Map<string, Map<string, number>>;
  sets: Map<string, Set<string>>;
  ttls: Map<string, number>;
}

export interface MockRedis {
  readonly _store: MockRedisStore;
  get: ReturnType<typeof vi.fn>;
  set: ReturnType<typeof vi.fn>;
  getdel: ReturnType<typeof vi.fn>;
  del: ReturnType<typeof vi.fn>;
  exists: ReturnType<typeof vi.fn>;
  incr: ReturnType<typeof vi.fn>;
  expire: ReturnType<typeof vi.fn>;
  ttl: ReturnType<typeof vi.fn>;
  hget: ReturnType<typeof vi.fn>;
  hset: ReturnType<typeof vi.fn>;
  hgetall: ReturnType<typeof vi.fn>;
  hdel: ReturnType<typeof vi.fn>;
  hexists: ReturnType<typeof vi.fn>;
  zadd: ReturnType<typeof vi.fn>;
  zrem: ReturnType<typeof vi.fn>;
  zcard: ReturnType<typeof vi.fn>;
  zscore: ReturnType<typeof vi.fn>;
  zincrby: ReturnType<typeof vi.fn>;
  zpopmin: ReturnType<typeof vi.fn>;
  zrevrange: ReturnType<typeof vi.fn>;
  zrevrank: ReturnType<typeof vi.fn>;
  sadd: ReturnType<typeof vi.fn>;
  srem: ReturnType<typeof vi.fn>;
  smembers: ReturnType<typeof vi.fn>;
  sismember: ReturnType<typeof vi.fn>;
  scard: ReturnType<typeof vi.fn>;
  scan: ReturnType<typeof vi.fn>;
  pipeline: ReturnType<typeof vi.fn>;
  on: ReturnType<typeof vi.fn>;
  once: ReturnType<typeof vi.fn>;
  off: ReturnType<typeof vi.fn>;
  emit: ReturnType<typeof vi.fn>;
  ping: ReturnType<typeof vi.fn>;
  quit: ReturnType<typeof vi.fn>;
  disconnect: ReturnType<typeof vi.fn>;
  flushall: ReturnType<typeof vi.fn>;
  flushdb: ReturnType<typeof vi.fn>;
  eval: ReturnType<typeof vi.fn>;
  defineCommand: ReturnType<typeof vi.fn>;
  atomicAddPlayer: ReturnType<typeof vi.fn>;
  atomicPair: ReturnType<typeof vi.fn>;
  atomicClearDuel: ReturnType<typeof vi.fn>;
  atomicRemovePlayer: ReturnType<typeof vi.fn>;
}

export interface MockRedisOptions {
  initialStrings?: Record<string, string>;
  initialHashes?: Record<string, Record<string, string>>;
  initialSortedSets?: Record<string, Record<string, number>>;
  initialSets?: Record<string, string[]>;
}

export function createMockRedis(options?: MockRedisOptions): MockRedis {
  const store: MockRedisStore = {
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
    sets: new Map(Object.entries(options?.initialSets ?? {}).map(([k, v]) => [k, new Set(v)])),
    ttls: new Map(),
  };

  const { on, once, off, emit } = createEventEmitter();

  const get = vi.fn(async (key: string): Promise<string | null> => cmdGet(store, key));
  const set = vi.fn(async (key: string, value: string, ...args: unknown[]): Promise<string> => {
    for (let i = 0; i < args.length; i++) {
      if (args[i] === 'EX' && typeof args[i + 1] === 'number') {
        cmdSetEx(store, key, value, args[i + 1] as number);
        return 'OK';
      }
    }
    return cmdSet(store, key, value);
  });
  const getdel = vi.fn(async (key: string): Promise<string | null> => cmdGetdel(store, key));
  const del = vi.fn(async (...keys: string[]): Promise<number> => cmdDel(store, ...keys));
  const exists = vi.fn(async (...keys: string[]): Promise<number> => cmdExists(store, ...keys));
  const incr = vi.fn(async (key: string): Promise<number> => cmdIncr(store, key));
  const expire = vi.fn(
    async (key: string, seconds: number): Promise<number> => cmdExpire(store, key, seconds),
  );
  const ttl = vi.fn(async (key: string): Promise<number> => cmdTtl(store, key));

  const hget = vi.fn(
    async (key: string, field: string): Promise<string | null> => cmdHget(store, key, field),
  );
  const hset = vi.fn(
    async (key: string, ...args: unknown[]): Promise<number> => cmdHset(store, key, ...args),
  );
  const hgetall = vi.fn(
    async (key: string): Promise<Record<string, string>> => cmdHgetall(store, key),
  );
  const hdel = vi.fn(
    async (key: string, ...fields: string[]): Promise<number> => cmdHdel(store, key, ...fields),
  );
  const hexists = vi.fn(
    async (key: string, field: string): Promise<number> => cmdHexists(store, key, field),
  );

  const zadd = vi.fn(
    async (key: string, ...args: unknown[]): Promise<number> => cmdZadd(store, key, ...args),
  );
  const zrem = vi.fn(
    async (key: string, ...members: string[]): Promise<number> => cmdZrem(store, key, ...members),
  );
  const zcard = vi.fn(async (key: string): Promise<number> => cmdZcard(store, key));
  const zscore = vi.fn(
    async (key: string, member: string): Promise<string | null> => cmdZscore(store, key, member),
  );
  const zincrby = vi.fn(
    async (key: string, increment: number, member: string): Promise<string> =>
      cmdZincrby(store, key, increment, member),
  );
  const zpopmin = vi.fn(
    async (key: string, count?: number): Promise<Array<{ value: string; score: number }>> =>
      cmdZpopmin(store, key, count),
  );
  const zrevrange = vi.fn(
    async (key: string, start: number, stop: number, ...args: unknown[]): Promise<string[]> =>
      cmdZrevrange(store, key, start, stop, ...args),
  );
  const zrevrank = vi.fn(
    async (key: string, member: string): Promise<number | null> => cmdZrevrank(store, key, member),
  );

  const sadd = vi.fn(
    async (key: string, ...members: string[]): Promise<number> => cmdSadd(store, key, ...members),
  );
  const srem = vi.fn(
    async (key: string, ...members: string[]): Promise<number> => cmdSrem(store, key, ...members),
  );
  const smembers = vi.fn(async (key: string): Promise<string[]> => cmdSmembers(store, key));

  const sismember = vi.fn(
    async (key: string, member: string): Promise<number> => cmdSismember(store, key, member),
  );
  const scard = vi.fn(async (key: string): Promise<number> => cmdScard(store, key));

  const scan = vi.fn(
    async (cursor: string, ...args: unknown[]): Promise<[string, string[]]> =>
      cmdScan(store, cursor, ...args),
  );

  const pipeline = vi.fn(() => createRealPipeline(mock as unknown as Record<string, unknown>));

  const onMock = vi.fn((event: string, handler: (...args: unknown[]) => void) => {
    on(event, handler);
    return mock;
  });
  const onceMock = vi.fn((event: string, handler: (...args: unknown[]) => void) => {
    once(event, handler);
    return mock;
  });
  const offMock = vi.fn((event: string, handler?: (...args: unknown[]) => void) => {
    if (handler) off(event, handler);
    else off(event);
    return mock;
  });
  const emitMock = vi.fn((event: string, ...args: unknown[]) => emit(event, ...args));

  const ping = vi.fn(async (): Promise<string> => 'PONG');
  const quit = vi.fn(async (): Promise<string> => 'OK');
  const disconnect = vi.fn(async (): Promise<void> => undefined);
  const flushall = vi.fn(async (): Promise<string> => {
    cmdFlushall(store);
    return 'OK';
  });
  const flushdb = flushall;

  const defineCommand = vi.fn(
    (_name: string, _options: { numberOfKeys: number; lua: string }) => {},
  );

  const { atomicAddPlayer, atomicRemovePlayer, atomicPair, atomicClearDuel } =
    createLuaCommands(store);

  const mock: MockRedis = {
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
    sadd,
    srem,
    smembers,
    sismember,
    scard,
    scan,
    pipeline,
    on: onMock,
    once: onceMock,
    off: offMock,
    emit: emitMock,
    ping,
    quit,
    disconnect,
    flushall,
    flushdb,
    eval: vi.fn(
      async (_script: string, numKeys?: string | number, ...rest: unknown[]): Promise<unknown> => {
        // Models exactly ONE real script: the INCR-with-TTL in
        // operator/volume-cap.ts, whose Lua ends with `return c` and therefore
        // yields a bare number — which is what the caller casts to. It does not
        // execute Lua and does not model any other return shape. A caller that
        // expects something else (bot recovery expects `[count, disabled]` from
        // lua/atomic-failure-incr.lua) must use the double that models it:
        // __tests__/factories/recovery-deps.ts for recovery, mock-redis-lua.ts
        // for the queue scripts. Do not widen this stub to guess: a stub that
        // returns a plausible shape for a script it does not model is how a test
        // ends up asserting the mock instead of the code.
        if (typeof numKeys === 'number' && rest.length > 0) {
          const key = rest[0] as string;
          const ttlArg = rest[numKeys] as number | undefined;
          const current = Number(store.strings.get(key) ?? '0');
          const next = current + 1;
          store.strings.set(key, String(next));
          if (next === 1 && typeof ttlArg === 'number') {
            store.ttls.set(key, ttlArg);
          }
          return next;
        }
        return null;
      },
    ),
    defineCommand,
    atomicAddPlayer,
    atomicPair,
    atomicClearDuel,
    atomicRemovePlayer,
  } as unknown as MockRedis;
  return mock;
}
