import { describe, it, expect, vi, beforeEach } from "vitest";
import { useMutationState } from "@tanstack/react-query";
import { createPendingMutationsHook } from "./use-pending-mutations";

vi.mock("@tanstack/react-query", () => ({
  useMutationState: vi.fn(),
}));

const mockMutations = [
  { state: { variables: "1000000", status: "pending" } },
  { state: { variables: "2000000", status: "pending" } },
  { state: { variables: "500000", status: "success" } },
];

beforeEach(() => {
  vi.mocked(useMutationState).mockImplementation(
    (opts?: { select?: (m: { state: { variables: unknown } }) => unknown }) => {
      const pending = mockMutations.filter((m) => m.state.status === "pending");
      return (opts?.select ? pending.map(opts.select) : pending) as never;
    },
  );
});

describe("createPendingMutationsHook", () => {
  it("creates a hook function that returns pending mutation variables", () => {
    const usePendingDeposits = createPendingMutationsHook<string>({
      mutationKey: ["deposit"],
    });
    const result = usePendingDeposits();
    expect(Array.isArray(result)).toBe(true);
    expect(result).toHaveLength(2);
    expect(result).toContain("1000000");
    expect(result).toContain("2000000");
  });

  it("filters by mutationKey in the options", () => {
    const usePendingWithdraws = createPendingMutationsHook<string>({
      mutationKey: ["withdraw"],
    });
    const result = usePendingWithdraws();
    expect(Array.isArray(result)).toBe(true);
  });

  it("returns typed array of variables", () => {
    const usePendingDeposits = createPendingMutationsHook<string>({
      mutationKey: ["deposit"],
    });
    const result = usePendingDeposits();
    result.forEach((item) => {
      expect(typeof item).toBe("string");
    });
  });

  it("returns empty array when no pending mutations exist", () => {
    vi.mocked(useMutationState).mockReturnValueOnce([] as never);
    const usePendingDeposits = createPendingMutationsHook<string>({
      mutationKey: ["deposit"],
    });
    const result = usePendingDeposits();
    expect(result).toEqual([]);
  });

  it("preserves generic type parameter", () => {
    vi.mocked(useMutationState).mockReturnValueOnce([
      { amount: "1000000", address: "0xabc" },
      { amount: "2000000", address: "0xdef" },
    ] as never);
    interface DepositVars {
      amount: string;
      address: string;
    }
    const usePendingDeposits = createPendingMutationsHook<DepositVars>({
      mutationKey: ["deposit"],
    });
    const result = usePendingDeposits();
    result.forEach((item) => {
      expect(item).toHaveProperty("amount");
      expect(item).toHaveProperty("address");
    });
  });

  it("passes status pending filter to useMutationState", () => {
    const usePendingDeposits = createPendingMutationsHook<string>({
      mutationKey: ["deposit"],
    });
    usePendingDeposits();
    expect(useMutationState).toHaveBeenCalledWith(
      expect.objectContaining({
        filters: expect.objectContaining({ status: "pending" }),
      }),
    );
  });

  it("uses custom select function when provided", () => {
    const customSelect = vi.fn(
      (m: { state: { variables: unknown } }) => m.state.variables as string,
    );
    const usePendingDeposits = createPendingMutationsHook<string>({
      mutationKey: ["deposit"],
      select: customSelect,
    });
    const result = usePendingDeposits();
    expect(customSelect).toHaveBeenCalled();
    expect(result).toHaveLength(2);
  });

  it("passes custom select to useMutationState", () => {
    const customSelect = vi.fn(
      (m: { state: { variables: unknown } }) => m.state.variables as string,
    );
    const usePendingDeposits = createPendingMutationsHook<string>({
      mutationKey: ["deposit"],
      select: customSelect,
    });
    usePendingDeposits();
    expect(useMutationState).toHaveBeenCalledWith(
      expect.objectContaining({
        select: customSelect,
      }),
    );
  });
});
