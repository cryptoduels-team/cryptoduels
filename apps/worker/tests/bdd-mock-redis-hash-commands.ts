/**
 * Hash command implementations for BDD mock Redis.
 */
import type { BDDMockRedisStore } from './bdd-mock-redis-store.js';

export function cmdHget(store: BDDMockRedisStore, key: string, field: string): string | null {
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
