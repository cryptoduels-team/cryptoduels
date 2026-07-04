import { describe, it, expect, vi } from "vitest";
import { createSuspenseQueryOptions } from "./suspense-query-options";

describe("createSuspenseQueryOptions", () => {
  it("returns config with queryKey and queryFn", () => {
    const queryFn = vi.fn();
    const config = createSuspenseQueryOptions(["duels", "detail", "123"], queryFn);
    expect(config).toHaveProperty("queryKey", ["duels", "detail", "123"]);
    expect(config).toHaveProperty("queryFn", queryFn);
  });

  it("does NOT include enabled property (useSuspenseQuery does not support it)", () => {
    const config = createSuspenseQueryOptions(["test"], vi.fn());
    expect(config).not.toHaveProperty("enabled");
  });

  it("accepts staleTime option", () => {
    const config = createSuspenseQueryOptions(["test"], vi.fn(), {
      staleTime: 5_000,
    });
    expect(config).toHaveProperty("staleTime", 5_000);
  });

  it("defaults staleTime to 5 seconds when not provided", () => {
    const config = createSuspenseQueryOptions(["test"], vi.fn());
    expect(config).toHaveProperty("staleTime", 5_000);
  });

  it("preserves generic type parameter for queryFn return", () => {
    interface DuelStatus {
      id: string;
      status: "active" | "resolved";
    }
    const queryFn = vi.fn(async (): Promise<DuelStatus> => ({
      id: "1",
      status: "active",
    }));
    const config = createSuspenseQueryOptions(["duels", "1"], queryFn);
    expect(config.queryFn).toBe(queryFn);
  });

  it("accepts gcTime option", () => {
    const config = createSuspenseQueryOptions(["test"], vi.fn(), {
      gcTime: 60_000,
    });
    expect(config).toHaveProperty("gcTime", 60_000);
  });
});
