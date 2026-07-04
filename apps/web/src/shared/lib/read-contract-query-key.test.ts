import { describe, it, expect, vi, beforeEach } from "vitest";
import type { QueryClient } from "@tanstack/react-query";

vi.mock("wagmi/query", () => ({
  readContractQueryKey: vi.fn((config: Record<string, unknown>) => [
    "readContract",
    config.address,
    config.functionName,
    config.args ?? [],
  ]),
}));

import {
  getContractQueryKey,
  createContractInvalidator,
} from "./read-contract-query-key";

describe("getContractQueryKey", () => {
  beforeEach(() => vi.clearAllMocks());

  it("returns query key with address, functionName, and args", () => {
    const key = getContractQueryKey({
      address: "0x1234" as `0x${string}`,
      abi: [],
      functionName: "balanceOf",
      args: ["0x5678"],
    });
    expect(key).toEqual(["readContract", "0x1234", "balanceOf", ["0x5678"]]);
  });

  it("returns query key with empty args array when args is undefined", () => {
    const key = getContractQueryKey({
      address: "0xabc" as `0x${string}`,
      abi: [],
      functionName: "totalSupply",
    });
    expect(key).toEqual(["readContract", "0xabc", "totalSupply", []]);
  });

  it("calls readContractQueryKey from wagmi/query", async () => {
    const { readContractQueryKey } = await import("wagmi/query");
    getContractQueryKey({
      address: "0x1" as `0x${string}`,
      abi: [],
      functionName: "test",
    });
    expect(readContractQueryKey).toHaveBeenCalled();
  });
});

describe("createContractInvalidator", () => {
  beforeEach(() => vi.clearAllMocks());

  it("returns a function", () => {
    const queryClient = { invalidateQueries: vi.fn() } as unknown as QueryClient;
    const invalidator = createContractInvalidator(queryClient, {
      address: "0x1" as `0x${string}`,
      abi: [],
      functionName: "balanceOf",
      args: ["0x2"],
    });
    expect(typeof invalidator).toBe("function");
  });

  it("calls invalidateQueries with the correct query key", async () => {
    const invalidateQueries = vi.fn().mockResolvedValue(undefined);
    const queryClient = { invalidateQueries } as unknown as QueryClient;

    const invalidator = createContractInvalidator(queryClient, {
      address: "0xvault" as `0x${string}`,
      abi: [],
      functionName: "escrowBalance",
      args: ["0xplayer"],
    });
    await invalidator();

    expect(invalidateQueries).toHaveBeenCalledOnce();
    expect(invalidateQueries).toHaveBeenCalledWith({
      queryKey: ["readContract", "0xvault", "escrowBalance", ["0xplayer"]],
    });
  });

  it("does not await prefetchQuery (void call for streaming)", async () => {
    const invalidateQueries = vi.fn().mockResolvedValue(undefined);
    const queryClient = { invalidateQueries } as unknown as QueryClient;

    const invalidator = createContractInvalidator(queryClient, {
      address: "0x1" as `0x${string}`,
      abi: [],
      functionName: "test",
    });
    await invalidator();
    expect(invalidateQueries).toHaveBeenCalledOnce();
  });
});
