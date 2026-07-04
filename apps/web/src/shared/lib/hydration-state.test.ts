import { describe, it, expect, vi, beforeEach } from "vitest";
import { QueryClient } from "@tanstack/react-query";
import { createHydrationState } from "./hydration-state";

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

  it("returns dehydrated state object", () => {
    const options = [
      {
        queryKey: ["test", "key"],
        queryFn: async () => "value",
      },
    ];
    const state = createHydrationState(queryClient, options);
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

  it("handles empty options array", () => {
    const state = createHydrationState(queryClient, []);
    expect(state).toHaveProperty("queries");
  });
});
