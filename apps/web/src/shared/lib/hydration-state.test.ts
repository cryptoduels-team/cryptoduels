import { describe, it, expect, vi, beforeEach } from "vitest";
import { QueryClient } from "@tanstack/react-query";
import { createHydrationState, createHydrationBoundary } from "./hydration-state";

describe("createHydrationState", () => {
  let queryClient: QueryClient;

  beforeEach(() => {
    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
  });

  it("calls prefetchQuery for each option", () => {
    const spy = vi.spyOn(queryClient, "prefetchQuery");
    const options = [
      {
        queryKey: ["duels", "active"],
        queryFn: async () => "data1",
      },
      {
        queryKey: ["wallet", "balance"],
        queryFn: async () => "data2",
      },
    ];
    createHydrationState(queryClient, options);
    expect(spy).toHaveBeenCalledTimes(2);
  });

  it("does not await prefetchQuery (void call for streaming)", () => {
    const spy = vi.spyOn(queryClient, "prefetchQuery");
    const options = [
      {
        queryKey: ["test"],
        queryFn: async () => {
          await new Promise((r) => setTimeout(r, 100));
          return "slow";
        },
      },
    ];
    const result = createHydrationState(queryClient, options);
    expect(result).toBeDefined();
    expect(spy).toHaveBeenCalledOnce();
  });

  it("returns dehydrated state object", async () => {
    const options = [
      {
        queryKey: ["test", "key"],
        queryFn: async () => "value",
      },
    ];
    const state = await createHydrationState(queryClient, options);
    expect(state).toHaveProperty("queries");
  });

  it("works with multiple queries", () => {
    const spy = vi.spyOn(queryClient, "prefetchQuery");
    const options = [
      { queryKey: ["a"], queryFn: async () => 1 },
      { queryKey: ["b"], queryFn: async () => 2 },
      { queryKey: ["c"], queryFn: async () => 3 },
    ];
    createHydrationState(queryClient, options);
    expect(spy).toHaveBeenCalledTimes(3);
  });

  it("handles empty options array", async () => {
    const state = await createHydrationState(queryClient, []);
    expect(state).toHaveProperty("queries");
  });

  it("awaits all prefetches before dehydrating (race condition fix)", async () => {
    const prefetchOrder: string[] = [];
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    const slowQueryFn = async () => {
      await new Promise((r) => setTimeout(r, 50));
      prefetchOrder.push("resolved");
      return "slow-data";
    };

    const options = [
      { queryKey: ["slow"], queryFn: slowQueryFn },
    ];

    const state = await createHydrationState(queryClient, options);
    expect(prefetchOrder).toContain("resolved");
    expect(state).toHaveProperty("queries");
  });

  it("handles prefetch errors gracefully (does not throw)", async () => {
    const options = [
      {
        queryKey: ["failing"],
        queryFn: async () => {
          throw new Error("fetch failed");
        },
      },
      {
        queryKey: ["ok"],
        queryFn: async () => "ok-data",
      },
    ];

    await expect(
      createHydrationState(queryClient, options),
    ).resolves.not.toThrow();
  });

  it("supports shouldDehydrateQuery option for filtering", async () => {
    const options = [
      { queryKey: ["a"], queryFn: async () => 1 },
      { queryKey: ["b"], queryFn: async () => 2 },
    ];

    const state = await createHydrationState(queryClient, options, {
      shouldDehydrateQuery: (query: { queryKey: readonly unknown[] }) =>
        query.queryKey[0] === "a",
    });

    const queryKeys = state.queries.map(
      (q: { queryKey: readonly unknown[] }) => q.queryKey[0],
    );
    expect(queryKeys).toContain("a");
    expect(queryKeys).not.toContain("b");
  });
});

describe("createHydrationBoundary", () => {
  it("returns an object with state property", async () => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    const options = [
      { queryKey: ["test"], queryFn: async () => "data" },
    ];

    const boundary = await createHydrationBoundary(queryClient, options);
    expect(boundary).toHaveProperty("state");
  });

  it("state contains dehydrated queries", async () => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    const options = [
      { queryKey: ["duels", "active"], queryFn: async () => "duel1" },
    ];

    const boundary = await createHydrationBoundary(queryClient, options);
    expect(boundary.state).toHaveProperty("queries");
  });

  it("works with empty options array", async () => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    const boundary = await createHydrationBoundary(queryClient, []);
    expect(boundary).toHaveProperty("state");
  });
});
