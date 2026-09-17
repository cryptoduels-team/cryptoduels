/**
 * Set command implementations for BDD mock Redis.
 */
import type { BDDMockRedisStore } from './bdd-mock-redis-store.js';

export function cmdSadd(store: BDDMockRedisStore, key: string, ...members: string[]): number {
  if (!store.sets.has(key)) store.sets.set(key, new Set());
  const set = store.sets.get(key)!;
  let count = 0;
  for (const member of members) {
    if (!set.has(member)) count++;
    set.add(member);
  }
  return count;
}

export function cmdSrem(store: BDDMockRedisStore, key: string, ...members: string[]): number {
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
