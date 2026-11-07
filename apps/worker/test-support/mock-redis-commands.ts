/**
 * Pure command implementations for the mock Redis store.
 *
 * Each function operates on a `MockRedisStore` directly.  The factory in
 * `mock-redis-store.ts` wraps each one in a vi.fn() spy.
 */

import type { MockRedisStore } from './mock-redis-store.js';

// ── String commands ──────────────────────────────────────────────────

export function cmdGet(store: MockRedisStore, key: string): string | null {
  return store.strings.get(key) ?? null;
}

/**
 * `SET key value [EX seconds]`.
 *
 * The `EX` form is supported because the BDD mock needed it and a second copy
 * of this function without it would drift. Any argument that is not `EX`
 * followed by a number is ignored, matching the previous behaviour of both
 * copies.
 */
export function cmdSet(
  store: MockRedisStore,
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

export function cmdSetEx(store: MockRedisStore, key: string, value: string, seconds: number): 'OK' {
  store.strings.set(key, value);
  store.ttls.set(key, seconds);
  return 'OK';
}

export function cmdGetdel(store: MockRedisStore, key: string): string | null {
  const val = store.strings.get(key) ?? null;
  store.strings.delete(key);
  return val;
}

export function cmdDel(store: MockRedisStore, ...keys: string[]): number {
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

export function cmdExists(store: MockRedisStore, ...keys: string[]): number {
  return keys.filter(
    (k) =>
      store.strings.has(k) || store.hashes.has(k) || store.sortedSets.has(k) || store.sets.has(k),
  ).length;
}

export function cmdIncr(store: MockRedisStore, key: string): number {
  const current = Number(store.strings.get(key) ?? '0');
  const next = current + 1;
  store.strings.set(key, String(next));
  return next;
}

export function cmdExpire(store: MockRedisStore, key: string, seconds: number): number {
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
}

export function cmdTtl(store: MockRedisStore, key: string): number {
  const hasKey =
    store.strings.has(key) ||
    store.hashes.has(key) ||
    store.sortedSets.has(key) ||
    store.sets.has(key);
  return hasKey ? (store.ttls.get(key) ?? -1) : -2;
}

// ── Hash commands ────────────────────────────────────────────────────

export function cmdHget(store: MockRedisStore, key: string, field: string): string | null {
  return store.hashes.get(key)?.get(field) ?? null;
}

export function cmdHset(store: MockRedisStore, key: string, ...args: unknown[]): number {
  let hash = store.hashes.get(key);
  if (!hash) {
    hash = new Map();
    store.hashes.set(key, hash);
  }
  let count = 0;
  for (let i = 0; i < args.length; i += 2) {
    const field = String(args[i]);
    const value = String(args[i + 1]);
    if (!hash.has(field)) count++;
    hash.set(field, value);
  }
  return count;
}

export function cmdHgetall(store: MockRedisStore, key: string): Record<string, string> {
  const hash = store.hashes.get(key);
  if (!hash) return {};
  return Object.fromEntries(hash);
}

export function cmdHdel(store: MockRedisStore, key: string, ...fields: string[]): number {
  const hash = store.hashes.get(key);
  if (!hash) return 0;
  let count = 0;
  for (const field of fields) {
    if (hash.delete(field)) count++;
  }
  return count;
}

export function cmdHexists(store: MockRedisStore, key: string, field: string): number {
  return store.hashes.get(key)?.has(field) ? 1 : 0;
}

// ── Sorted set commands ──────────────────────────────────────────────

export function cmdZadd(store: MockRedisStore, key: string, ...args: unknown[]): number {
  let zset = store.sortedSets.get(key);
  if (!zset) {
    zset = new Map();
    store.sortedSets.set(key, zset);
  }
  let count = 0;
  for (let i = 0; i < args.length; i += 2) {
    const score = Number(args[i]);
    const member = String(args[i + 1]);
    if (!zset.has(member)) count++;
    zset.set(member, score);
  }
  return count;
}

export function cmdZrem(store: MockRedisStore, key: string, ...members: string[]): number {
  const zset = store.sortedSets.get(key);
  if (!zset) return 0;
  let count = 0;
  for (const member of members) {
    if (zset.delete(member)) count++;
  }
  return count;
}

export function cmdZcard(store: MockRedisStore, key: string): number {
  return store.sortedSets.get(key)?.size ?? 0;
}

export function cmdZscore(store: MockRedisStore, key: string, member: string): string | null {
  const score = store.sortedSets.get(key)?.get(member);
  return score !== undefined ? String(score) : null;
}

export function cmdZincrby(
  store: MockRedisStore,
  key: string,
  increment: number,
  member: string,
): string {
  let zset = store.sortedSets.get(key);
  if (!zset) {
    zset = new Map();
    store.sortedSets.set(key, zset);
  }
  const current = zset.get(member) ?? 0;
  const next = current + increment;
  zset.set(member, next);
  return String(next);
}

export function cmdZpopmin(
  store: MockRedisStore,
  key: string,
  count?: number,
): Array<{ value: string; score: number }> {
  const zset = store.sortedSets.get(key);
  if (!zset || zset.size === 0) return [];
  const entries = [...zset.entries()].sort((a, b) => a[1] - b[1]).slice(0, count ?? 1);
  const result = entries.map(([member, score]) => ({ value: member, score }));
  for (const [member] of entries) {
    zset.delete(member);
  }
  return result;
}

export function cmdZrevrange(
  store: MockRedisStore,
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

export function cmdZrevrank(store: MockRedisStore, key: string, member: string): number | null {
  const zset = store.sortedSets.get(key);
  if (!zset) return null;
  const sorted = [...zset.entries()].sort((a, b) => b[1] - a[1]);
  const idx = sorted.findIndex(([m]) => m === member);
  return idx >= 0 ? idx : null;
}

// ── Set commands ────────────────────────────────────────────────────

export function cmdSadd(store: MockRedisStore, key: string, ...members: string[]): number {
  let set = store.sets.get(key);
  if (!set) {
    set = new Set();
    store.sets.set(key, set);
  }
  let count = 0;
  for (const member of members) {
    if (!set.has(member)) count++;
    set.add(member);
  }
  return count;
}

export function cmdSrem(store: MockRedisStore, key: string, ...members: string[]): number {
  const set = store.sets.get(key);
  if (!set) return 0;
  let count = 0;
  for (const member of members) {
    if (set.delete(member)) count++;
  }
  return count;
}

export function cmdSmembers(store: MockRedisStore, key: string): string[] {
  const set = store.sets.get(key);
  return set ? [...set] : [];
}

export function cmdSismember(store: MockRedisStore, key: string, member: string): number {
  return store.sets.get(key)?.has(member) ? 1 : 0;
}

export function cmdScard(store: MockRedisStore, key: string): number {
  return store.sets.get(key)?.size ?? 0;
}

// ── Scan ────────────────────────────────────────────────────────────

export function cmdScan(
  store: MockRedisStore,
  _cursor: string,
  ...args: unknown[]
): [string, string[]] {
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
}

// ── Flush / control ─────────────────────────────────────────────────

export function cmdFlushall(store: MockRedisStore): 'OK' {
  store.strings.clear();
  store.hashes.clear();
  store.sortedSets.clear();
  store.sets.clear();
  store.ttls.clear();
  return 'OK';
}

/**
 * `ZRANGEBYSCORE key min max` — members with `score <= max`.
 *
 * `min` is accepted for signature compatibility and ignored: both call sites
 * only ever filter on the upper bound, and pretending to support a lower bound
 * that nothing tests would be worse than saying so.
 */
export function cmdZrangebyscore(
  store: MockRedisStore,
  key: string,
  _min: string,
  max: string,
): string[] {
  const zset = store.sortedSets.get(key);
  if (!zset) return [];
  const cutoff = Number(max);
  const results: string[] = [];
  for (const [member, score] of zset) {
    if (score <= cutoff) results.push(member);
  }
  return results;
}
