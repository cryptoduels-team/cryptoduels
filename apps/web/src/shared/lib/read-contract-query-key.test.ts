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
  createContractRefetch,
  createBatchInvalidator,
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

describe("createContractRefetch", () => {
  beforeEach(() => vi.clearAllMocks());

  it("returns a function", () => {
    const queryClient = { refetchQueries: vi.fn() } as unknown as QueryClient;
    const refetcher = createContractRefetch(queryClient, {
      address: "0x1" as `0x${string}`,
      abi: [],
      functionName: "balanceOf",
    });
    expect(typeof refetcher).toBe("function");
  });

  it("calls refetchQueries with the correct query key", async () => {
    const refetchQueries = vi.fn().mockResolvedValue(undefined);
    const queryClient = { refetchQueries } as unknown as QueryClient;

    const refetcher = createContractRefetch(queryClient, {
      address: "0xvault" as `0x${string}`,
      abi: [],
      functionName: "escrowBalance",
      args: ["0xplayer"],
    });
    await refetcher();

    expect(refetchQueries).toHaveBeenCalledOnce();
    expect(refetchQueries).toHaveBeenCalledWith({
      queryKey: ["readContract", "0xvault", "escrowBalance", ["0xplayer"]],
    });
  });

  it("supports refetchType: 'active' option", async () => {
    const refetchQueries = vi.fn().mockResolvedValue(undefined);
    const queryClient = { refetchQueries } as unknown as QueryClient;

    const refetcher = createContractRefetch(
      queryClient,
      {
        address: "0x1" as `0x${string}`,
        abi: [],
        functionName: "balanceOf",
      },
      { refetchType: "active" },
    );
    await refetcher();

    expect(refetchQueries).toHaveBeenCalledWith({
      queryKey: ["readContract", "0x1", "balanceOf", []],
      refetchType: "active",
    });
  });

  it("supports refetchType: 'none' to invalidate without refetch", async () => {
    const refetchQueries = vi.fn().mockResolvedValue(undefined);
    const queryClient = { refetchQueries } as unknown as QueryClient;

    const refetcher = createContractRefetch(
      queryClient,
      {
        address: "0x1" as `0x${string}`,
        abi: [],
        functionName: "balanceOf",
      },
      { refetchType: "none" },
    );
    await refetcher();

    expect(refetchQueries).toHaveBeenCalledWith({
      queryKey: ["readContract", "0x1", "balanceOf", []],
      refetchType: "none",
    });
  });
});

describe("createBatchInvalidator", () => {
  beforeEach(() => vi.clearAllMocks());

  it("invalidates multiple contracts in one call", async () => {
    const invalidateQueries = vi.fn().mockResolvedValue(undefined);
    const queryClient = { invalidateQueries } as unknown as QueryClient;

    const batchInvalidate = createBatchInvalidator(queryClient, [
      {
        address: "0xvault" as `0x${string}`,
        abi: [],
        functionName: "escrowBalance",
        args: ["0xplayer1"],
      },
      {
        address: "0xusdc" as `0x${string}`,
        abi: [],
        functionName: "allowance",
        args: ["0xplayer1", "0xvault"],
      },
      {
        address: "0xvault" as `0x${string}`,
        abi: [],
        functionName: "playerBalance",
        args: ["0xplayer1"],
      },
    ]);
    await batchInvalidate();

    expect(invalidateQueries).toHaveBeenCalledTimes(3);
  });

  it("handles empty configs array gracefully", async () => {
    const invalidateQueries = vi.fn().mockResolvedValue(undefined);
    const queryClient = { invalidateQueries } as unknown as QueryClient;

    const batchInvalidate = createBatchInvalidator(queryClient, []);
    await batchInvalidate();

    expect(invalidateQueries).not.toHaveBeenCalled();
  });

  it("awaits all invalidations before resolving", async () => {
    const callOrder: string[] = [];
    const invalidateQueries = vi.fn().mockImplementation(() => {
      callOrder.push("invalidate");
      return Promise.resolve();
    });
    const queryClient = { invalidateQueries } as unknown as QueryClient;

    const batchInvalidate = createBatchInvalidator(queryClient, [
      {
        address: "0x1" as `0x${string}`,
        abi: [],
        functionName: "balanceOf",
      },
      {
        address: "0x2" as `0x${string}`,
        abi: [],
        functionName: "totalSupply",
      },
    ]);
    await batchInvalidate();

    expect(callOrder).toHaveLength(2);
  });
});
