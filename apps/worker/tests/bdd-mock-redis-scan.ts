/**
 * SCAN command implementation for BDD mock Redis.
 */
import type { BDDMockRedisStore } from './bdd-mock-redis-store.js';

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
  const matched = prefix ? allKeys.filter((k) => k.startsWith(prefix)) : allKeys;
  return ['0', matched];
}
