/**
 * BDD mock store shape and factory.
 */

export interface BDDMockRedisStore {
  strings: Map<string, string>;
  hashes: Map<string, Map<string, string>>;
  sortedSets: Map<string, Map<string, number>>;
  sets: Map<string, Set<string>>;
  ttls: Map<string, number>;
}

export function createStore(options?: {
  initialStrings?: Record<string, string>;
  initialHashes?: Record<string, Record<string, string>>;
  initialSortedSets?: Record<string, Record<string, number>>;
  initialSets?: Record<string, string[]>;
}): BDDMockRedisStore {
  return {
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
    sets: new Map(Object.entries(options?.initialSets ?? []).map(([k, v]) => [k, new Set(v)])),
    ttls: new Map(),
  };
}
