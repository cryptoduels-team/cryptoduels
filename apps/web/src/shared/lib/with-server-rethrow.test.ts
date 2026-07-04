import { describe, it, expect, vi } from "vitest";

vi.mock("next/navigation", () => ({
  unstable_rethrow: vi.fn((error: unknown) => {
    if (
      error instanceof Error &&
      (error.message === "NEXT_NOT_FOUND" ||
        error.message === "NEXT_REDIRECT" ||
        error.message === "NEXT_UNAUTHORIZED")
    ) {
      throw error;
    }
  }),
}));

import { withServerRethrow } from "./with-server-rethrow";
import { unstable_rethrow } from "next/navigation";

describe("withServerRethrow", () => {
  it("re-throws Next.js navigation errors (notFound)", async () => {
    const navError = new Error("NEXT_NOT_FOUND");
    const fn = vi.fn(async () => {
      throw navError;
    });
    const wrapped = withServerRethrow(fn, "Failed to load data");
    await expect(wrapped()).rejects.toThrow("NEXT_NOT_FOUND");
    expect(unstable_rethrow).toHaveBeenCalledWith(navError);
  });

  it("re-throws Next.js redirect errors", async () => {
    const redirectError = new Error("NEXT_REDIRECT");
    const fn = vi.fn(async () => {
      throw redirectError;
    });
    const wrapped = withServerRethrow(fn, "Failed to load");
    await expect(wrapped()).rejects.toThrow("NEXT_REDIRECT");
  });

  it("wraps non-navigation errors with custom message", async () => {
    const dbError = new Error("Database connection failed");
    const fn = vi.fn(async () => {
      throw dbError;
    });
    const wrapped = withServerRethrow(fn, "Failed to load wallet data");
    await expect(wrapped()).rejects.toThrow("Failed to load wallet data");
  });

  it("preserves original error as cause in wrapped error", async () => {
    const originalError = new Error("Network timeout");
    const fn = vi.fn(async () => {
      throw originalError;
    });
    const wrapped = withServerRethrow(fn, "Failed to fetch");
    try {
      await wrapped();
      expect.fail("Should have thrown");
    } catch (err) {
      expect((err as Error).message).toBe("Failed to fetch");
      expect((err as Error).cause).toBe(originalError);
    }
  });

  it("returns result when function succeeds", async () => {
    const fn = vi.fn(async () => "success data");
    const wrapped = withServerRethrow(fn, "Failed");
    const result = await wrapped();
    expect(result).toBe("success data");
  });

  it("passes arguments to the wrapped function", async () => {
    const fn = vi.fn(async (id: string, count: number) => `${id}-${count}`);
    const wrapped = withServerRethrow(fn, "Failed");
    const result = await wrapped("duel-123", 5);
    expect(result).toBe("duel-123-5");
    expect(fn).toHaveBeenCalledWith("duel-123", 5);
  });
});
