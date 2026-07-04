import { type QueryClient } from "@tanstack/react-query";
import { readContractQueryKey } from "wagmi/query";
import { type Abi, type Address } from "viem";

export interface ContractReadConfig {
  address: Address;
  abi: Abi;
  functionName: string;
  args?: readonly unknown[];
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
