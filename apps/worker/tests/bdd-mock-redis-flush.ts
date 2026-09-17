/**
 * FLUSH command implementations for BDD mock Redis.
 */
import type { BDDMockRedisStore } from './bdd-mock-redis-store.js';

export function cmdFlushall(store: BDDMockRedisStore): 'OK' {
  store.strings.clear();
  store.hashes.clear();
  store.sortedSets.clear();
  store.sets.clear();
  store.ttls.clear();
  return 'OK';
}
