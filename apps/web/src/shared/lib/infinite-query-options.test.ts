import { describe, expect, it, vi } from "vitest";
import {
  createInfiniteQueryOptions,
  flattenPages,
  hasMorePages,
  getTotalCount,
  type CursorPage,
} from "./infinite-query-options";

describe("createInfiniteQueryOptions", () => {
  it("returns config with queryKey, queryFn, initialPageParam, and getNextPageParam", () => {
    const queryFn = vi.fn();
    const config = createInfiniteQueryOptions(
      ["duels", "history"],
      queryFn,
    );
    expect(config).toHaveProperty("queryKey", ["duels", "history"]);
    expect(config).toHaveProperty("queryFn", queryFn);
    expect(config).toHaveProperty("initialPageParam", undefined);
    expect(config).toHaveProperty("getNextPageParam");
  });

  it("initialPageParam is undefined (cursor-based pagination)", () => {
    const config = createInfiniteQueryOptions(["test"], vi.fn());
    expect(config.initialPageParam).toBeUndefined();
  });

  it("getNextPageParam returns cursor from last page", () => {
    const config = createInfiniteQueryOptions(["test"], vi.fn());
    const page: CursorPage<string> = {
      data: ["duel1", "duel2"],
      nextCursor: "cursor-abc",
    };
    expect(config.getNextPageParam(page)).toBe("cursor-abc");
  });

  it("getNextPageParam returns undefined when no more pages", () => {
    const config = createInfiniteQueryOptions(["test"], vi.fn());
    const page: CursorPage<string> = {
      data: ["duel1"],
      nextCursor: undefined,
    };
    expect(config.getNextPageParam(page)).toBeUndefined();
  });

  it("accepts staleTime option", () => {
    const config = createInfiniteQueryOptions(["test"], vi.fn(), {
      staleTime: 60_000,
    });
    expect(config).toHaveProperty("staleTime", 60_000);
  });
});

describe("flattenPages", () => {
  it("flattens multiple pages into single array", () => {
    const pages: CursorPage<string>[] = [
      { data: ["a", "b"], nextCursor: "1" },
      { data: ["c", "d"], nextCursor: "2" },
      { data: ["e"], nextCursor: undefined },
    ];
    expect(flattenPages(pages)).toEqual(["a", "b", "c", "d", "e"]);
  });

  it("returns empty array for empty pages", () => {
    expect(flattenPages([])).toEqual([]);
  });

  it("handles pages with empty data arrays", () => {
    const pages: CursorPage<number>[] = [
      { data: [], nextCursor: "1" },
      { data: [1, 2], nextCursor: undefined },
    ];
    expect(flattenPages(pages)).toEqual([1, 2]);
  });

  it("preserves order of items across pages", () => {
    const pages: CursorPage<string>[] = [
      { data: ["first"], nextCursor: "1" },
      { data: ["second"], nextCursor: "2" },
      { data: ["third"], nextCursor: undefined },
    ];
    expect(flattenPages(pages)).toEqual(["first", "second", "third"]);
  });
});

describe("hasMorePages", () => {
  it("returns true when nextCursor is defined", () => {
    const page: CursorPage<string> = {
      data: ["duel1"],
      nextCursor: "cursor-abc",
    };
    expect(hasMorePages(page)).toBe(true);
  });

  it("returns false when nextCursor is undefined", () => {
    const page: CursorPage<string> = {
      data: ["duel1"],
      nextCursor: undefined,
    };
    expect(hasMorePages(page)).toBe(false);
  });

  it("returns false when nextCursor is empty string", () => {
    const page: CursorPage<string> = {
      data: ["duel1"],
      nextCursor: "",
    };
    expect(hasMorePages(page)).toBe(false);
  });
});

describe("getTotalCount", () => {
  it("returns sum of all page data lengths", () => {
    const pages: CursorPage<string>[] = [
      { data: ["a", "b"], nextCursor: "1" },
      { data: ["c", "d", "e"], nextCursor: "2" },
      { data: ["f"], nextCursor: undefined },
    ];
    expect(getTotalCount(pages)).toBe(6);
  });

  it("returns 0 for empty pages array", () => {
    expect(getTotalCount([])).toBe(0);
  });

  it("returns 0 when all pages have empty data", () => {
    const pages: CursorPage<string>[] = [
      { data: [], nextCursor: "1" },
      { data: [], nextCursor: undefined },
    ];
    expect(getTotalCount(pages)).toBe(0);
  });
});

describe("createInfiniteQueryOptions — advanced options", () => {
  it("accepts custom initialPageParam", () => {
    const config = createInfiniteQueryOptions(["test"], vi.fn(), {
      initialPageParam: "first-cursor",
    });
    expect(config).toHaveProperty("initialPageParam", "first-cursor");
  });

  it("accepts maxPages to limit stored pages", () => {
    const config = createInfiniteQueryOptions(["test"], vi.fn(), {
      maxPages: 5,
    });
    expect(config).toHaveProperty("maxPages", 5);
  });

  it("accepts getPreviousPageParam for bidirectional pagination", () => {
    const getPreviousPageParam = (page: CursorPage<string>) =>
      page.nextCursor ? page.nextCursor : undefined;
    const config = createInfiniteQueryOptions(["test"], vi.fn(), {
      getPreviousPageParam,
    });
    expect(config).toHaveProperty("getPreviousPageParam");
    expect(typeof config.getPreviousPageParam).toBe("function");
  });

  it("supports both staleTime and maxPages together", () => {
    const config = createInfiniteQueryOptions(["test"], vi.fn(), {
      staleTime: 60_000,
      maxPages: 3,
    });
    expect(config).toHaveProperty("staleTime", 60_000);
    expect(config).toHaveProperty("maxPages", 3);
  });
});
