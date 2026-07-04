interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

interface CancellableCacheOptions {
  ttl: number;
  signal?: AbortSignal;
}

export function createCancellableCache<T>({
  ttl,
  signal,
}: CancellableCacheOptions) {
  const cache = new Map<string, CacheEntry<T>>();

  return {
    async get(
      key: string,
      fetcher: (signal?: AbortSignal) => Promise<T>,
    ): Promise<T> {
      const now = Date.now();
      const existing = cache.get(key);
      if (existing && existing.expiresAt > now) {
        return existing.value;
      }

      const activeSignal = signal ?? undefined;
      const value = await fetcher(activeSignal);
      cache.set(key, { value, expiresAt: now + ttl });
      return value;
    },
    clear(): void {
      cache.clear();
    },
  };
}
