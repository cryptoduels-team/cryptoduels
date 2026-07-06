import { type QueryClient } from "@tanstack/react-query";
import { readContractQueryKey } from "wagmi/query";
import { type Abi, type Address } from "viem";

export interface ContractReadConfig {
  address: Address;
  abi: Abi;
  functionName: string;
  args?: readonly unknown[];
}

export type RefetchType = "active" | "inactive" | "all" | "none";

export interface RefetchOptions {
  refetchType?: RefetchType;
}

export function getContractQueryKey(
  config: ContractReadConfig,
): readonly unknown[] {
  return readContractQueryKey(config);
}

export function createContractInvalidator(
  queryClient: QueryClient,
  config: ContractReadConfig,
): () => Promise<void> {
  return async () => {
    await queryClient.invalidateQueries({
      queryKey: getContractQueryKey(config),
    });
  };
}

export function createContractRefetch(
  queryClient: QueryClient,
  config: ContractReadConfig,
  options?: RefetchOptions,
): () => Promise<void> {
  return async () => {
    await queryClient.refetchQueries({
      queryKey: getContractQueryKey(config),
      ...options,
    });
  };
}

export function createBatchInvalidator(
  queryClient: QueryClient,
  configs: readonly ContractReadConfig[],
): () => Promise<void> {
  return async () => {
    await Promise.all(
      configs.map((config) =>
        queryClient.invalidateQueries({
          queryKey: getContractQueryKey(config),
        }),
      ),
    );
  };
}
