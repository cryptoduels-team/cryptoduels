/**
 * Lightweight in-memory Redis mock for unit tests.
 * Replaces ioredis-mock (requires ioredis@^5, uses fengari for Lua).
 * Backed by plain Maps — no network, no Lua engine, no fengari globals.
 *
 * Usage:
 *   import { createMockRedis } from '../testing/mock-redis-store.js';
 *   const redis = createMockRedis();
 */
import { vi } from 'vitest';
import { createLuaCommands } from './mock-redis-lua.js';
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
  idempotencyCheck: ReturnType<typeof vi.fn>;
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

  const eventHandlers = new Map<string, Array<(...args: unknown[]) => void>>();
  const get = vi.fn(async (key: string): Promise<string | null> => {
    return store.strings.get(key) ?? null;
  });

  const set = vi.fn(async (key: string, value: string, ...args: unknown[]): Promise<string> => {
    store.strings.set(key, value);
    for (let i = 0; i < args.length; i++) {
      if (args[i] === 'EX' && typeof args[i + 1] === 'number') {
        store.ttls.set(key, args[i + 1] as number);
      }
    }
    return 'OK';
  });
  const getdel = vi.fn(async (key: string): Promise<string | null> => {
    const val = store.strings.get(key) ?? null;
    store.strings.delete(key);
    return val;
  });

  const del = vi.fn(async (...keys: string[]): Promise<number> => {
    let count = 0;
    for (const key of keys) {
      if (store.strings.delete(key)) count++;
      else if (store.hashes.delete(key)) count++;
      else if (store.sortedSets.delete(key)) count++;
      else if (store.sets.delete(key)) count++;
      store.ttls.delete(key);
    }
    return count;
  });
  const exists = vi.fn(async (...keys: string[]): Promise<number> => {
    return keys.filter(
      (k) =>
        store.strings.has(k) || store.hashes.has(k) || store.sortedSets.has(k) || store.sets.has(k),
    ).length;
  });

  const incr = vi.fn(async (key: string): Promise<number> => {
    const current = Number(store.strings.get(key) ?? '0');
    const next = current + 1;
    store.strings.set(key, String(next));
    return next;
  });
  const expire = vi.fn(async (key: string, seconds: number): Promise<number> => {
    const hasKey =
      store.strings.has(key) ||
      store.hashes.has(key) ||
      store.sortedSets.has(key) ||
      store.sets.has(key);
    if (seconds <= 0) {
      store.strings.delete(key);
      store.hashes.delete(key);
      store.sortedSets.delete(key);
      store.sets.delete(key);
      store.ttls.delete(key);
      return 1;
    }
    if (hasKey) {
      store.ttls.set(key, seconds);
      return 1;
    }
    return 0;
  });

  const ttl = vi.fn(async (key: string): Promise<number> => {
    const hasKey =
      store.strings.has(key) ||
      store.hashes.has(key) ||
      store.sortedSets.has(key) ||
      store.sets.has(key);
    return hasKey ? (store.ttls.get(key) ?? -1) : -2;
  });
  const hget = vi.fn(async (key: string, field: string): Promise<string | null> => {
    return store.hashes.get(key)?.get(field) ?? null;
  });

  const hset = vi.fn(async (key: string, ...args: unknown[]): Promise<number> => {
    if (!store.hashes.has(key)) store.hashes.set(key, new Map());
    const hash = store.hashes.get(key) as Map<string, string>;
    let count = 0;
    for (let i = 0; i < args.length; i += 2) {
      const field = String(args[i]);
      const value = String(args[i + 1]);
      if (!hash.has(field)) count++;
      hash.set(field, value);
    }
    return count;
  });
  const hgetall = vi.fn(async (key: string): Promise<Record<string, string>> => {
    const hash = store.hashes.get(key);
    if (!hash) return {};
    return Object.fromEntries(hash);
  });

  const hdel = vi.fn(async (key: string, ...fields: string[]): Promise<number> => {
    const hash = store.hashes.get(key);
    if (!hash) return 0;
    let count = 0;
    for (const field of fields) {
      if (hash.delete(field)) count++;
    }
    return count;
  });
  const hexists = vi.fn(async (key: string, field: string): Promise<number> => {
    return store.hashes.get(key)?.has(field) ? 1 : 0;
  });

  const zadd = vi.fn(async (key: string, ...args: unknown[]): Promise<number> => {
    if (!store.sortedSets.has(key)) store.sortedSets.set(key, new Map());
    const zset = store.sortedSets.get(key) as Map<string, number>;
    let count = 0;
    for (let i = 0; i < args.length; i += 2) {
      const score = Number(args[i]);
      const member = String(args[i + 1]);
      if (!zset.has(member)) count++;
      zset.set(member, score);
    }
    return count;
  });
  const zrem = vi.fn(async (key: string, ...members: string[]): Promise<number> => {
    const zset = store.sortedSets.get(key);
    if (!zset) return 0;
    let count = 0;
    for (const member of members) {
      if (zset.delete(member)) count++;
    }
    return count;
  });

  const zcard = vi.fn(async (key: string): Promise<number> => {
    return store.sortedSets.get(key)?.size ?? 0;
  });
  const zscore = vi.fn(async (key: string, member: string): Promise<string | null> => {
    const score = store.sortedSets.get(key)?.get(member);
    return score !== undefined ? String(score) : null;
  });

  const zincrby = vi.fn(async (key: string, increment: number, member: string): Promise<string> => {
    if (!store.sortedSets.has(key)) store.sortedSets.set(key, new Map());
    const zset = store.sortedSets.get(key) as Map<string, number>;
    const current = zset.get(member) ?? 0;
    const next = current + increment;
    zset.set(member, next);
    return String(next);
  });
  const zpopmin = vi.fn(
    async (key: string, count?: number): Promise<Array<{ value: string; score: number }>> => {
      const zset = store.sortedSets.get(key);
      if (!zset || zset.size === 0) return [];
      const entries = [...zset.entries()].sort((a, b) => a[1] - b[1]).slice(0, count ?? 1);
      const result = entries.map(([member, score]) => ({ value: member, score }));
      for (const [member] of entries) {
        zset.delete(member);
      }
      return result;
    },
  );

  const zrevrange = vi.fn(
    async (key: string, start: number, stop: number, ...args: unknown[]): Promise<string[]> => {
      const zset = store.sortedSets.get(key);
      if (!zset) return [];
      const sorted = [...zset.entries()].sort((a, b) => b[1] - a[1]);
      const end = stop === -1 ? undefined : stop + 1;
      const slice = sorted.slice(start, end);
      const withScores = args.includes('WITHSCORES');
      if (withScores) {
        return slice.flatMap(([member, score]) => [member, String(score)]);
      }
      return slice.map(([member]) => member);
    },
  );
  const zrevrank = vi.fn(async (key: string, member: string): Promise<number | null> => {
    const zset = store.sortedSets.get(key);
    if (!zset) return null;
    const sorted = [...zset.entries()].sort((a, b) => b[1] - a[1]);
    const idx = sorted.findIndex(([m]) => m === member);
    return idx >= 0 ? idx : null;
  });

  const sadd = vi.fn(async (key: string, ...members: string[]): Promise<number> => {
    if (!store.sets.has(key)) store.sets.set(key, new Set());
    const set = store.sets.get(key) as Set<string>;
    let count = 0;
    for (const member of members) {
      if (!set.has(member)) count++;
      set.add(member);
    }
    return count;
  });
  const srem = vi.fn(async (key: string, ...members: string[]): Promise<number> => {
    const set = store.sets.get(key);
    if (!set) return 0;
    let count = 0;
    for (const member of members) {
      if (set.delete(member)) count++;
    }
    return count;
  });

  const sismember = vi.fn(async (key: string, member: string): Promise<number> => {
    return store.sets.get(key)?.has(member) ? 1 : 0;
  });
  const scard = vi.fn(async (key: string): Promise<number> => {
    return store.sets.get(key)?.size ?? 0;
  });

  const scan = vi.fn(async (_cursor: string, ...args: unknown[]): Promise<[string, string[]]> => {
    let pattern = '*';
    for (let i = 0; i < args.length; i++) {
      if (args[i] === 'MATCH' && typeof args[i + 1] === 'string') {
        pattern = args[i + 1] as string;
      }
    }
    const allKeys: string[] = [
      ...store.strings.keys(),
      ...store.hashes.keys(),
      ...store.sortedSets.keys(),
      ...store.sets.keys(),
    ];
    const regex = new RegExp(`^${pattern.replace(/\*/g, '.*').replace(/\?/g, '.')}$`);
    const matched = allKeys.filter((k) => regex.test(k));
    return ['0', matched];
  });
  // Pipeline with anti-recursion guard for spy mockImplementation patterns
  let _pipelineNesting = 0;

  const pipeline = vi.fn(() => {
    if (_pipelineNesting > 0) return _createRealPipeline();
    _pipelineNesting++;
    try {
      return _createRealPipeline();
    } finally {
      _pipelineNesting--;
    }
  });
  function _createRealPipeline() {
    const commands: Array<{ method: string; args: unknown[] }> = [];
    let execFn: (() => Promise<Array<[null, unknown] | [Error, null]>>) | null = null;

    const pipeExec = async (): Promise<Array<[null, unknown] | [Error, null]>> => {
      if (execFn) return execFn();
      const results: Array<[null, unknown] | [Error, null]> = [];
      for (const cmd of commands) {
        const fn = (mock as unknown as Record<string, unknown>)[cmd.method] as
          | ((...args: unknown[]) => Promise<unknown>)
          | undefined;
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
    const pipe = {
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
  const on = vi.fn((event: string, handler: (...args: unknown[]) => void) => {
    if (!eventHandlers.has(event)) eventHandlers.set(event, []);
    eventHandlers.get(event)?.push(handler);
    return mock;
  });

  const once = vi.fn((event: string, handler: (...args: unknown[]) => void) => {
    const wrapper = (...args: unknown[]) => {
      handler(...args);
      const h = eventHandlers.get(event);
      if (h) {
        const i = h.indexOf(wrapper);
        if (i >= 0) h.splice(i, 1);
      }
    };
    if (!eventHandlers.has(event)) eventHandlers.set(event, []);
    eventHandlers.get(event)?.push(wrapper);
    return mock;
  });
  const off = vi.fn((event: string, handler?: (...args: unknown[]) => void) => {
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
  });

  const emit = vi.fn((event: string, ...args: unknown[]) => {
    eventHandlers.get(event)?.forEach((h) => {
      h(...args);
    });
    return true;
  });
  const ping = vi.fn(async (): Promise<string> => 'PONG');
  const quit = vi.fn(async (): Promise<string> => 'OK');
  const disconnect = vi.fn(async (): Promise<void> => undefined);
  const flushall = vi.fn(async (): Promise<string> => {
    store.strings.clear();
    store.hashes.clear();
    store.sortedSets.clear();
    store.sets.clear();
    store.ttls.clear();
    return 'OK';
  });
  const flushdb = flushall;

  const defineCommand = vi.fn(
    (_name: string, _options: { numberOfKeys: number; lua: string }) => {},
  );
  const evalFn = vi.fn(
    async (_script: string, _numKeys?: string | number, ...rest: unknown[]): Promise<unknown> => {
      // ioredis eval signature: eval(script, numKeys, key1, ..., arg1, ...)
      // When numKeys is a number, rest[0] is the first key, rest[numKeys] is first arg
      if (typeof _numKeys === 'number' && rest.length > 0) {
        const key = rest[0] as string;
        const ttlArg = rest[_numKeys] as number | undefined;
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
  );

  const { atomicAddPlayer, atomicPair, atomicClearDuel, idempotencyCheck } =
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
    eval: evalFn,
    defineCommand,
    atomicAddPlayer,
    atomicPair,
    atomicClearDuel,
    idempotencyCheck,
    _realPipeline: () => pipeline(),
  } as unknown as MockRedis;
  return mock;
}
