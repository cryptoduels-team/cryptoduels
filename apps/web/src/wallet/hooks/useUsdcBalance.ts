'use client';

import { useReadContract } from 'wagmi';
import { erc20Abi, formatUnits } from 'viem';
import { USDC_ADDRESS, USDC_DECIMALS, CHAIN_ID } from '@/contracts/addresses';

/**
 * Read the player's USDC balance in their connected wallet (NOT the vault).
 *
 * Used by the deposit form to show available funds and validate
 * the user has enough USDC before initiating the approve flow.
 *
 * @param address - Player wallet address. Pass undefined when disconnected.
 */
export function useUsdcBalance(address: `0x${string}` | undefined) {
  const { data, isLoading, error, refetch } = useReadContract({
    address: USDC_ADDRESS,
    abi: erc20Abi,
    functionName: 'balanceOf',
    args: address ? [address] : undefined,
    chainId: CHAIN_ID,
    query: {
      enabled: !!USDC_ADDRESS && !!address,
      refetchInterval: 15_000,
    },
  });

  const balance = data as bigint | undefined;

  return {
    /** Raw bigint USDC balance in wallet (6 decimals) */
    balance,
    /** Human-readable balance for display */
    formatted: balance !== undefined ? formatUnits(balance, USDC_DECIMALS) : '0',
    isLoading,
    error,
    refetch,
  };
}
