'use client';

import { useMemo } from 'react';
import { namehash, type Address } from 'viem';
import { useReadContracts } from 'wagmi';
import { truncateAddress } from '@/shared/lib/format';

// RNS Public Resolver ABI — minimal subset for name() lookup.
// Inline instead of importing from tanto-widget internals (not re-exported from
// the main index — see TS2305).
const RNS_NAME_ABI = [
  {
    inputs: [{ internalType: 'bytes32', name: 'node', type: 'bytes32' }],
    name: 'name',
    outputs: [{ internalType: 'string', name: '', type: 'string' }],
    stateMutability: 'view',
    type: 'function',
  },
] as const;

// RNS Public Resolver address per chain — same values as @sky-mavis/tanto-widget constants
const RNS_RESOLVER_ADDRESSES: Record<number, Address> = {
  2020: '0xa4cb3a487894c9a4b52f9a464067dba5b61c574e', // Ronin Mainnet
  202601: '0xa4cb3a487894c9a4b52f9a464067dba5b61c574e', // Saigon Testnet
};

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

  // Memoize contract array to avoid re-creating on every render
  const contracts = useMemo(
    () =>
      addresses.map((address) => ({
        address: resolverAddress,
        abi: RNS_NAME_ABI,
        functionName: 'name' as const,
        args: [namehash(`${address.toLowerCase().slice(2)}.addr.reverse`)] as const,
        chainId,
      })),
    [addresses, chainId, resolverAddress],
  );

  const { data, isLoading } = useReadContracts({
    contracts,
  });

  // Map results back to address-name pairs
  return addresses.map((address, index) => {
    const result = data?.[index];
    const rnsName = result?.status === 'success' ? result.result : null;
    const isError = result?.status === 'failure' || (data === undefined && !isLoading);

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
