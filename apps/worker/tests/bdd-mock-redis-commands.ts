/**
 * Redis command implementations for BDD mock.
 *
 * Each exported function implements a single Redis command (GET, SET, ZADD,
 * etc.) operating on a `BDDMockRedisStore`.  The factory in `bdd-mock-redis.ts`
 * wires these into a `BDDMockRedis` instance.
 *
 * Pattern: pure functions `fn(store, ...args)`.
 *
 * NOTE: BDDMockRedisStore type is redeclared here (interface dedup is
 * structural).  The canonical declaration is in `bdd-mock-redis.ts`.
 */

// ── Store type (canonically declared in bdd-mock-redis.ts) ─────────

export interface BDDMockRedisStore {
  strings: Map<string, string>;
  hashes: Map<string, Map<string, string>>;
  sortedSets: Map<string, Map<string, number>>;
  sets: Map<string, Set<string>>;
  ttls: Map<string, number>;
}

// ── String commands ─────────────────────────────────────────────────

export function cmdGet(store: BDDMockRedisStore, key: string): string | null {
  return store.strings.get(key) ?? null;
}

export function cmdSet(
  store: BDDMockRedisStore,
  key: string,
  value: string,
  ...args: unknown[]
): 'OK' {
  store.strings.set(key, value);
  for (let i = 0; i < args.length; i++) {
    if (args[i] === 'EX' && typeof args[i + 1] === 'number') {
      store.ttls.set(key, args[i + 1] as number);
    }
  }
  return 'OK';
}

export function cmdGetdel(store: BDDMockRedisStore, key: string): string | null {
  const val = store.strings.get(key) ?? null;
  store.strings.delete(key);
  return val;
}

export function cmdDel(store: BDDMockRedisStore, ...keys: string[]): number {
  let count = 0;
  for (const key of keys) {
    if (store.strings.delete(key)) count++;
    else if (store.hashes.delete(key)) count++;
    else if (store.sortedSets.delete(key)) count++;
    else if (store.sets.delete(key)) count++;
    store.ttls.delete(key);
  }
  return count;
}

export function cmdExists(store: BDDMockRedisStore, ...keys: string[]): number {
  return keys.filter(
    (k) => store.strings.has(k) || store.hashes.has(k) ||
      store.sortedSets.has(k) || store.sets.has(k),
  ).length;
}

export function cmdIncr(store: BDDMockRedisStore, key: string): number {
  const current = Number(store.strings.get(key) ?? '0');
  const next = current + 1;
  store.strings.set(key, String(next));
  return next;
}

export function cmdExpire(
  store: BDDMockRedisStore,
  key: string,
  seconds: number,
): number {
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
}

export function cmdTtl(store: BDDMockRedisStore, key: string): number {
  const hasKey = store.strings.has(key) || store.hashes.has(key) ||
    store.sortedSets.has(key) || store.sets.has(key);
  return hasKey ? (store.ttls.get(key) ?? -1) : -2;
}

// ── Hash commands ───────────────────────────────────────────────────

export function cmdHget(
  store: BDDMockRedisStore,
  key: string,
  field: string,
): string | null {
  return store.hashes.get(key)?.get(field) ?? null;
}

export function cmdHset(store: BDDMockRedisStore, key: string, ...args: unknown[]): number {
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
}

export function cmdHgetall(store: BDDMockRedisStore, key: string): Record<string, string> {
  const hash = store.hashes.get(key);
  if (!hash) return {};
  return Object.fromEntries(hash);
}

export function cmdHdel(store: BDDMockRedisStore, key: string, ...fields: string[]): number {
  const hash = store.hashes.get(key);
  if (!hash) return 0;
  let count = 0;
  for (const field of fields) {
    if (hash.delete(field)) count++;
  }
  return count;
}

export function cmdHexists(store: BDDMockRedisStore, key: string, field: string): number {
  return store.hashes.get(key)?.has(field) ? 1 : 0;
}

// ── Sorted set commands ─────────────────────────────────────────────

export function cmdZadd(
  store: BDDMockRedisStore,
  key: string,
  ...args: unknown[]
): number {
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
}

export function cmdZrem(
  store: BDDMockRedisStore,
  key: string,
  ...members: string[]
): number {
  const zset = store.sortedSets.get(key);
  if (!zset) return 0;
  let count = 0;
  for (const member of members) {
    if (zset.delete(member)) count++;
  }
  return count;
}

export function cmdZcard(store: BDDMockRedisStore, key: string): number {
  return store.sortedSets.get(key)?.size ?? 0;
}

export function cmdZscore(
  store: BDDMockRedisStore,
  key: string,
  member: string,
): string | null {
  const score = store.sortedSets.get(key)?.get(member);
  return score !== undefined ? String(score) : null;
}

export function cmdZincrby(
  store: BDDMockRedisStore,
  key: string,
  increment: number,
  member: string,
): string {
  if (!store.sortedSets.has(key)) store.sortedSets.set(key, new Map());
  const zset = store.sortedSets.get(key)!;
  const current = zset.get(member) ?? 0;
  const next = current + increment;
  zset.set(member, next);
  return String(next);
}

export function cmdZpopmin(
  store: BDDMockRedisStore,
  key: string,
  count?: number,
): Array<{ value: string; score: number }> {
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
}

export function cmdZrevrange(
  store: BDDMockRedisStore,
  key: string,
  start: number,
  stop: number,
  ...args: unknown[]
): string[] {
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
}

export function cmdZrevrank(
  store: BDDMockRedisStore,
  key: string,
  member: string,
): number | null {
  const zset = store.sortedSets.get(key);
  if (!zset) return null;
  const sorted = [...zset.entries()].sort((a, b) => b[1] - a[1]);
  const idx = sorted.findIndex(([m]) => m === member);
  return idx >= 0 ? idx : null;
}

// ── Set commands ────────────────────────────────────────────────────

export function cmdSadd(
  store: BDDMockRedisStore,
  key: string,
  ...members: string[]
): number {
  if (!store.sets.has(key)) store.sets.set(key, new Set());
  const set = store.sets.get(key)!;
  let count = 0;
  for (const member of members) {
    if (!set.has(member)) count++;
    set.add(member);
  }
  return count;
}

export function cmdSrem(
  store: BDDMockRedisStore,
  key: string,
  ...members: string[]
): number {
  const set = store.sets.get(key);
  if (!set) return 0;
  let count = 0;
  for (const member of members) {
    if (set.delete(member)) count++;
  }
  return count;
}

export function cmdSismember(store: BDDMockRedisStore, key: string, member: string): number {
  return store.sets.get(key)?.has(member) ? 1 : 0;
}

export function cmdScard(store: BDDMockRedisStore, key: string): number {
  return store.sets.get(key)?.size ?? 0;
}

// ── Scan ────────────────────────────────────────────────────────────

export function cmdScan(
  store: BDDMockRedisStore,
  _cursor: string,
  ...args: unknown[]
): [string, string[]] {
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
}

// ── Flush / control ─────────────────────────────────────────────────

export function cmdFlushall(store: BDDMockRedisStore): 'OK' {
  store.strings.clear();
  store.hashes.clear();
  store.sortedSets.clear();
  store.sets.clear();
  store.ttls.clear();
  return 'OK';
}

// ── Lua-backed atomic operations ────────────────────────────────────

export function cmdAtomicAddPlayer(
  store: BDDMockRedisStore,
  queueKey: string,
  address: string,
  _tierId: number,
  _gameType: number,
): number {
  const value = `${address}:${Date.now()}`;
  if (!store.sortedSets.has(queueKey)) store.sortedSets.set(queueKey, new Map());
  const zset = store.sortedSets.get(queueKey)!;
  zset.set(value, _tierId);
  return 1;
}

export function cmdAtomicPair(
  store: BDDMockRedisStore,
  queueKey: string,
): [string, string] | null {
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
}

export function cmdAtomicClearDuel(
  store: BDDMockRedisStore,
  queueKey: string,
  addresses: string[],
): number {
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
}