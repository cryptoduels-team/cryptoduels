export interface BDDMockRedisStore {
  strings: Map<string, string>;
  hashes: Map<string, Map<string, string>>;
  sortedSets: Map<string, Map<string, number>>;
  sets: Map<string, Set<string>>;
  ttls: Map<string, number>;
}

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
  on: (event: string, handler: (...args: unknown[]) => void) => BDDMockRedis;
  once: (event: string, handler: (...args: unknown[]) => void) => BDDMockRedis;
  off: (event: string, handler?: (...args: unknown[]) => void) => BDDMockRedis;
  emit: (event: string, ...args: unknown[]) => boolean;
  pipeline: () => BDDPipeline;
  defineCommand: (_name: string, _options: { numberOfKeys: number; lua: string }) => void;
  atomicAddPlayer: (
    queueKey: string,
    address: string,
    tierId: number,
    gameType: number,
  ) => Promise<number>;
  atomicPair: (queueKey: string) => Promise<[string, string] | null>;
  atomicClearDuel: (queueKey: string, addresses: string[]) => Promise<number>;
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

function createStore(options?: MockRedisOptions): BDDMockRedisStore {
  return {
    strings: new Map(Object.entries(options?.initialStrings ?? {})),
    hashes: new Map(
      Object.entries(options?.initialHashes ?? {}).map(([k, v]) => [k, new Map(Object.entries(v))]),
    ),
    sortedSets: new Map(
      Object.entries(options?.initialSortedSets ?? {}).map(([k, v]) => [k, new Map(Object.entries(v))]),
    ),
    sets: new Map(
      Object.entries(options?.initialSets ?? {}).map(([k, v]) => [k, new Set(v)]),
    ),
    ttls: new Map(),
  };
}

function createRealPipeline(
  methods: Record<string, unknown>,
): BDDPipeline {
  const commands: Array<{ method: string; args: unknown[] }> = [];
  let execFn: (() => Promise<Array<[null, unknown] | [Error, null]>>) | null = null;

  const pipeExec = async (): Promise<Array<[null, unknown] | [Error, null]>> => {
    if (execFn) return execFn();
    const results: Array<[null, unknown] | [Error, null]> = [];
    for (const cmd of commands) {
      const fn = methods[cmd.method] as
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

  const get = async (key: string): Promise<string | null> =>
    store.strings.get(key) ?? null;

  const set = async (key: string, value: string, ...args: unknown[]): Promise<string> => {
    store.strings.set(key, value);
    for (let i = 0; i < args.length; i++) {
      if (args[i] === 'EX' && typeof args[i + 1] === 'number') {
        store.ttls.set(key, args[i + 1] as number);
      }
    }
    return 'OK';
  };

  const getdel = async (key: string): Promise<string | null> => {
    const val = store.strings.get(key) ?? null;
    store.strings.delete(key);
    return val;
  };

  const del = async (...keys: string[]): Promise<number> => {
    let count = 0;
    for (const key of keys) {
      if (store.strings.delete(key)) count++;
      else if (store.hashes.delete(key)) count++;
      else if (store.sortedSets.delete(key)) count++;
      else if (store.sets.delete(key)) count++;
      store.ttls.delete(key);
    }
    return count;
  };

  const exists = async (...keys: string[]): Promise<number> =>
    keys.filter(
      (k) => store.strings.has(k) || store.hashes.has(k) ||
        store.sortedSets.has(k) || store.sets.has(k),
    ).length;

  const incr = async (key: string): Promise<number> => {
    const current = Number(store.strings.get(key) ?? '0');
    const next = current + 1;
    store.strings.set(key, String(next));
    return next;
  };

  const expire = async (key: string, seconds: number): Promise<number> => {
    const hasKey = store.strings.has(key) || store.hashes.has(key) ||
      store.sortedSets.has(key) || store.sets.has(key);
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
  };

  const ttl = async (key: string): Promise<number> => {
    const hasKey = store.strings.has(key) || store.hashes.has(key) ||
      store.sortedSets.has(key) || store.sets.has(key);
    return hasKey ? (store.ttls.get(key) ?? -1) : -2;
  };

  const hget = async (key: string, field: string): Promise<string | null> =>
    store.hashes.get(key)?.get(field) ?? null;

  const hset = async (key: string, ...args: unknown[]): Promise<number> => {
    if (!store.hashes.has(key)) store.hashes.set(key, new Map());
    const hash = store.hashes.get(key)!;
    let count = 0;
    for (let i = 0; i < args.length; i += 2) {
      const field = String(args[i]);
      const value = String(args[i + 1]);
      if (!hash.has(field)) count++;
      hash.set(field, value);
    }
    return count;
  };

  const hgetall = async (key: string): Promise<Record<string, string>> => {
    const hash = store.hashes.get(key);
    if (!hash) return {};
    return Object.fromEntries(hash);
  };

  const hdel = async (key: string, ...fields: string[]): Promise<number> => {
    const hash = store.hashes.get(key);
    if (!hash) return 0;
    let count = 0;
    for (const field of fields) {
      if (hash.delete(field)) count++;
    }
    return count;
  };

  const hexists = async (key: string, field: string): Promise<number> =>
    store.hashes.get(key)?.has(field) ? 1 : 0;

  const zadd = async (key: string, ...args: unknown[]): Promise<number> => {
    if (!store.sortedSets.has(key)) store.sortedSets.set(key, new Map());
    const zset = store.sortedSets.get(key)!;
    let count = 0;
    for (let i = 0; i < args.length; i += 2) {
      const score = Number(args[i]);
      const member = String(args[i + 1]);
      if (!zset.has(member)) count++;
      zset.set(member, score);
    }
    return count;
  };

  const zrem = async (key: string, ...members: string[]): Promise<number> => {
    const zset = store.sortedSets.get(key);
    if (!zset) return 0;
    let count = 0;
    for (const member of members) {
      if (zset.delete(member)) count++;
    }
    return count;
  };

  const zcard = async (key: string): Promise<number> =>
    store.sortedSets.get(key)?.size ?? 0;

  const zscore = async (key: string, member: string): Promise<string | null> => {
    const score = store.sortedSets.get(key)?.get(member);
    return score !== undefined ? String(score) : null;
  };

  const zincrby = async (key: string, increment: number, member: string): Promise<string> => {
    if (!store.sortedSets.has(key)) store.sortedSets.set(key, new Map());
    const zset = store.sortedSets.get(key)!;
    const current = zset.get(member) ?? 0;
    const next = current + increment;
    zset.set(member, next);
    return String(next);
  };

  const zpopmin = async (
    key: string,
    count?: number,
  ): Promise<Array<{ value: string; score: number }>> => {
    const zset = store.sortedSets.get(key);
    if (!zset || zset.size === 0) return [];
    const entries = [...zset.entries()]
      .sort((a, b) => a[1] - b[1])
      .slice(0, count ?? 1);
    const result = entries.map(([member, score]) => ({ value: member, score }));
    for (const [member] of entries) {
      zset.delete(member);
    }
    return result;
  };

  const zrevrange = async (
    key: string,
    start: number,
    stop: number,
    ...args: unknown[]
  ): Promise<string[]> => {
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
  };

  const zrevrank = async (key: string, member: string): Promise<number | null> => {
    const zset = store.sortedSets.get(key);
    if (!zset) return null;
    const sorted = [...zset.entries()].sort((a, b) => b[1] - a[1]);
    const idx = sorted.findIndex(([m]) => m === member);
    return idx >= 0 ? idx : null;
  };

  const sadd = async (key: string, ...members: string[]): Promise<number> => {
    if (!store.sets.has(key)) store.sets.set(key, new Set());
    const set = store.sets.get(key)!;
    let count = 0;
    for (const member of members) {
      if (!set.has(member)) count++;
      set.add(member);
    }
    return count;
  };

  const srem = async (key: string, ...members: string[]): Promise<number> => {
    const set = store.sets.get(key);
    if (!set) return 0;
    let count = 0;
    for (const member of members) {
      if (set.delete(member)) count++;
    }
    return count;
  };

  const sismember = async (key: string, member: string): Promise<number> =>
    store.sets.get(key)?.has(member) ? 1 : 0;

  const scard = async (key: string): Promise<number> =>
    store.sets.get(key)?.size ?? 0;

  const scan = async (cursor: string, ...args: unknown[]): Promise<[string, string[]]> => {
    let prefix = '';
    for (let i = 0; i < args.length; i++) {
      if (args[i] === 'MATCH' && typeof args[i + 1] === 'string') {
        const p = args[i + 1] as string;
        if (p.endsWith('*')) {
          prefix = p.slice(0, -1);
        } else if (p === '*') {
          prefix = '';
        }
        break;
      }
    }
    const allKeys: string[] = [
      ...store.strings.keys(),
      ...store.hashes.keys(),
      ...store.sortedSets.keys(),
      ...store.sets.keys(),
    ];
    const matched = prefix
      ? allKeys.filter((k) => k.startsWith(prefix))
      : allKeys;
    return ['0', matched];
  };

  const buildMethods = (): Record<string, unknown> => ({
    get, set, getdel, del, exists, incr, expire, ttl,
    hget, hset, hgetall, hdel, hexists,
    zadd, zrem, zcard, zscore, zincrby, zpopmin, zrevrange, zrevrank,
    sadd, srem, sismember, scard, scan,
  });

  let _pipelineNesting = 0;
  const pipeline = (): BDDPipeline => {
    if (_pipelineNesting > 0) return createRealPipeline(buildMethods());
    _pipelineNesting++;
    try {
      return createRealPipeline(buildMethods());
    } finally {
      _pipelineNesting--;
    }
  };

  const on = (event: string, handler: (...args: unknown[]) => void): BDDMockRedis => {
    if (!eventHandlers.has(event)) eventHandlers.set(event, []);
    eventHandlers.get(event)!.push(handler);
    return mock;
  };

  const once = (event: string, handler: (...args: unknown[]) => void): BDDMockRedis => {
    const wrapper = (...args: unknown[]) => {
      handler(...args);
      const h = eventHandlers.get(event);
      if (h) { const i = h.indexOf(wrapper); if (i >= 0) h.splice(i, 1); }
    };
    if (!eventHandlers.has(event)) eventHandlers.set(event, []);
    eventHandlers.get(event)!.push(wrapper);
    return mock;
  };

  const off = (event: string, handler?: (...args: unknown[]) => void): BDDMockRedis => {
    if (!handler) { eventHandlers.delete(event); return mock; }
    const h = eventHandlers.get(event);
    if (h) { const i = h.indexOf(handler); if (i >= 0) h.splice(i, 1); }
    return mock;
  };

  const emit = (event: string, ...args: unknown[]): boolean => {
    const handlers = eventHandlers.get(event);
    if (handlers) {
      for (const h of handlers) {
        h(...args);
      }
    }
    return true;
  };

  const ping = async (): Promise<string> => 'PONG';
  const quit = async (): Promise<string> => 'OK';
  const disconnect = async (): Promise<void> => undefined;
  const flushall = async (): Promise<string> => {
    store.strings.clear();
    store.hashes.clear();
    store.sortedSets.clear();
    store.sets.clear();
    store.ttls.clear();
    return 'OK';
  };
  const flushdb = flushall;

  const defineCommand = (
    _name: string,
    _options: { numberOfKeys: number; lua: string },
  ): void => {};

  // Lua-backed atomic operations (same logic as mock-redis-lua.ts)
  const atomicAddPlayer = async (
    queueKey: string,
    address: string,
    tierId: number,
    gameType: number,
  ): Promise<number> => {
    const value = `${address}:${Date.now()}`;
    if (!store.sortedSets.has(queueKey)) store.sortedSets.set(queueKey, new Map());
    const zset = store.sortedSets.get(queueKey)!;
    zset.set(value, tierId);
    return 1;
  };

  const atomicPair = async (queueKey: string): Promise<[string, string] | null> => {
    const zset = store.sortedSets.get(queueKey);
    if (!zset || zset.size < 2) return null;
    const entries = [...zset.entries()].sort((a, b) => a[1] - b[1]);
    const p1 = entries[0];
    const p2 = entries[1];
    zset.delete(p1[0]);
    zset.delete(p2[0]);
    const addr1 = p1[0].split(':')[0];
    const addr2 = p2[0].split(':')[0];
    return [addr1, addr2];
  };

  const atomicClearDuel = async (
    queueKey: string,
    addresses: string[],
  ): Promise<number> => {
    const zset = store.sortedSets.get(queueKey);
    if (!zset) return 0;
    let count = 0;
    for (const addr of addresses) {
      for (const [member] of zset) {
        if (member.startsWith(addr + ':')) {
          zset.delete(member);
          count++;
          break;
        }
      }
    }
    return count;
  };

  const mock: BDDMockRedis = {
    _store: store,
    get, set, getdel, del, exists, incr, expire, ttl,
    hget, hset, hgetall, hdel, hexists,
    zadd, zrem, zcard, zscore, zincrby, zpopmin, zrevrange, zrevrank,
    sadd, srem, sismember, scard,
    scan, pipeline,
    on, once, off, emit,
    ping, quit, disconnect, flushall, flushdb,
    defineCommand, atomicAddPlayer, atomicPair, atomicClearDuel,
  };

  return mock;
}