'use client';

import { type Address, namehash } from 'viem';
import { useReadContracts } from 'wagmi';
import { truncateAddress } from '@/shared/lib/format';
import { RNS_NAME_ABI, RNS_RESOLVER_ADDRESSES } from '@/shared/lib/rns';

interface UseBatchRnsNamesOptions {
  /** Array of wallet addresses to resolve */
  addresses: string[];
  /** Chain ID for RNS resolution. Default: 2020 (Ronin Mainnet) */
  chainId?: number;
}

interface RnsNameResult {
  address: string;
  name: string | null;
  isLoading: boolean;
  /** true when the contract read failed (RPC error, contract revert, network issue) */
  isError: boolean;
}

/**
 * Batch resolve multiple wallet addresses to their RNS names (.ron).
 *
 * Uses useReadContracts (Wagmi v2) for efficient multicall batching.
 * Falls back to truncated addresses on failure.
 *
 * @security
 * - RNS names are transferable NFTs — NEVER use as stable player identity
 * - Only for cosmetic display labels
 * - Store players by address, not by .ron name
 */
export function useBatchRnsNames({
  addresses,
  chainId = 2020,
}: UseBatchRnsNamesOptions): RnsNameResult[] {
  const resolverAddress = RNS_RESOLVER_ADDRESSES[chainId];

  // viem's multicall generics require a concrete `Address` per entry (a
  // possibly-`undefined` entry degrades the inferred result to `unknown`).
  // The `enabled` guard below is what keeps a miss from ever reaching the
  // chain — the cast documents that the address is only consumed when the
  // resolver exists.
  const contracts = addresses.map((address) => ({
    address: resolverAddress as Address,
    abi: RNS_NAME_ABI,
    functionName: 'name' as const,
    args: [namehash(`${address.toLowerCase().slice(2)}.addr.reverse`)] as const,
    chainId,
  }));

  const { data, isLoading } = useReadContracts({
    contracts,
    // A miss (non-Ronin chainId) has no resolver — disable the read instead
    // of flowing `undefined` into wagmi.
    query: { enabled: !!resolverAddress },
  });

  // Map results back to address-name pairs
  return addresses.map((address, index) => {
    const result = data?.[index];
    const rnsName = result?.status === 'success' ? result.result : null;
    // Only an actual read failure is an error: `data === undefined` also means
    // the read was disabled (unknown chainId has no resolver), which is a
    // miss, not a mass failure.
    const isError = result?.status === 'failure';

    return {
      address,
      name: rnsName || null,
      isLoading,
      isError,
    };
  });
}

/**
 * Format a batch RNS result for display.
 * Returns the .ron name if available, otherwise truncated address.
 */
export function formatRnsDisplay(result: RnsNameResult): string {
  return result.name || truncateAddress(result.address);
}
