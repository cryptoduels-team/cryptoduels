/**
 * String command implementations for BDD mock Redis.
 */
import type { BDDMockRedisStore } from './bdd-mock-redis-store.js';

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
    (k) =>
      store.strings.has(k) || store.hashes.has(k) || store.sortedSets.has(k) || store.sets.has(k),
  ).length;
}

export function cmdIncr(store: BDDMockRedisStore, key: string): number {
  const current = Number(store.strings.get(key) ?? '0');
  const next = current + 1;
  store.strings.set(key, String(next));
  return next;
}

export function cmdExpire(store: BDDMockRedisStore, key: string, seconds: number): number {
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

export function cmdTtl(store: BDDMockRedisStore, key: string): number {
  const hasKey =
    store.strings.has(key) ||
    store.hashes.has(key) ||
    store.sortedSets.has(key) ||
    store.sets.has(key);
  return hasKey ? (store.ttls.get(key) ?? -1) : -2;
}
