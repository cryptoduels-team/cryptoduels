import { describe, it, expect, vi } from "vitest";
import { createCancellableCache } from "./cancellable-cache";

describe("createCancellableCache", () => {
  it("returns cached value when key exists and is not expired", async () => {
    const fetcher = vi.fn(async () => "fresh data");
    const cache = createCancellableCache<string>({ ttl: 60_000 });

    const result1 = await cache.get("key1", fetcher);
    expect(result1).toBe("fresh data");
    expect(fetcher).toHaveBeenCalledTimes(1);

    const result2 = await cache.get("key1", fetcher);
    expect(result2).toBe("fresh data");
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("fetches fresh value when key does not exist", async () => {
    const fetcher = vi.fn(async () => "new data");
    const cache = createCancellableCache<string>({ ttl: 60_000 });

    const result = await cache.get("newKey", fetcher);
    expect(result).toBe("new data");
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("re-fetches when entry is expired", async () => {
    vi.useFakeTimers();
    const fetcher = vi.fn(async () => `data-${Date.now()}`);
    const cache = createCancellableCache<string>({ ttl: 1_000 });

    await cache.get("key", fetcher);
    expect(fetcher).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(1_500);

    await cache.get("key", fetcher);
    expect(fetcher).toHaveBeenCalledTimes(2);
    vi.useRealTimers();
  });

  it("supports AbortSignal to cancel pending fetches", async () => {
    const controller = new AbortController();
    const fetcher = vi.fn(
      async (signal: AbortSignal) => {
        return new Promise<string>((resolve, reject) => {
          signal.addEventListener("abort", () =>
            reject(new DOMException("Aborted", "AbortError")),
          );
          setTimeout(() => resolve("data"), 100);
        });
      },
    );
    const cache = createCancellableCache<string>({
      ttl: 60_000,
      signal: controller.signal,
    });

    const promise = cache.get("cancelKey", fetcher);
    controller.abort();

    await expect(promise).rejects.toThrow("Aborted");
  });

  it("clears all cached entries", async () => {
    const fetcher = vi.fn(async (key: string) => `data-${key}`);
    const cache = createCancellableCache<string>({ ttl: 60_000 });

    await cache.get("a", () => fetcher("a"));
    await cache.get("b", () => fetcher("b"));
    cache.clear();

    await cache.get("a", () => fetcher("a"));
    expect(fetcher).toHaveBeenCalledTimes(3);
  });

  it("preserves generic type parameter", async () => {
    interface DuelData {
      id: string;
      prize: string;
    }
    const fetcher = vi.fn(async (): Promise<DuelData> => ({
      id: "1",
      prize: "1000000",
    }));
    const cache = createCancellableCache<DuelData>({ ttl: 60_000 });

    const result = await cache.get("duel-1", fetcher);
    expect(result).toHaveProperty("id", "1");
    expect(result).toHaveProperty("prize", "1000000");
  });
});
