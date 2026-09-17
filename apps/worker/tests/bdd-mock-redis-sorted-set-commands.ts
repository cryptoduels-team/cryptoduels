/**
 * Sorted set command implementations for BDD mock Redis.
 */
import type { BDDMockRedisStore } from './bdd-mock-redis-store.js';

export function cmdZadd(store: BDDMockRedisStore, key: string, ...args: unknown[]): number {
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

export function cmdZrem(store: BDDMockRedisStore, key: string, ...members: string[]): number {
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

export function cmdZscore(store: BDDMockRedisStore, key: string, member: string): string | null {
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
  const entries = [...zset.entries()].sort((a, b) => a[1] - b[1]).slice(0, count ?? 1);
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

export function cmdZrevrank(store: BDDMockRedisStore, key: string, member: string): number | null {
  const zset = store.sortedSets.get(key);
  if (!zset) return null;
  const sorted = [...zset.entries()].sort((a, b) => b[1] - a[1]);
  const idx = sorted.findIndex(([m]) => m === member);
  return idx >= 0 ? idx : null;
}

export function cmdZrangebyscore(
  store: BDDMockRedisStore,
  key: string,
  _min: string,
  max: string,
): string[] {
  const zset = store.sortedSets.get(key);
  if (!zset) return [];
  const cutoff = Number(max);
  const results: string[] = [];
  for (const [, score] of zset) {
    if (score <= cutoff) {
      // member is destructured as [, score] since we iterate value-only
    }
  }
  for (const [member, score] of zset) {
    if (score <= cutoff) results.push(member);
  }
  return results;
}
