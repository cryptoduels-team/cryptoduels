'use client';

import { erc20Abi } from 'viem';
import { useReadContract } from 'wagmi';
import { CHAIN_ID, USDC_ADDRESS } from '@/contracts/addresses';
import { formatUSDC } from '@/shared/lib/format';
import { useDisabledQueryWarning, useErrorLogger } from '@/wallet/lib/error-logger';

/**
 * Read the player's USDC balance in their connected wallet (NOT the vault).
 *
 * Used by the deposit form to show available funds and validate
 * the user has enough USDC before initiating the approve flow.
 *
 * @param address - Player wallet address. Pass undefined when disconnected.
 */
export function useUsdcBalance(address: `0x${string}` | undefined) {
  const enabled = !!USDC_ADDRESS && !!address;

  const { data, isLoading, error, refetch } = useReadContract({
    address: USDC_ADDRESS,
    abi: erc20Abi,
    functionName: 'balanceOf',
    args: address ? [address] : undefined,
    chainId: CHAIN_ID,
    query: {
      enabled,
      refetchInterval: 15_000,
    },
  });

  useDisabledQueryWarning(
    !USDC_ADDRESS && !!address,
    '[useUsdcBalance]',
    'USDC_ADDRESS is empty. Set NEXT_PUBLIC_USDC_ADDRESS in env vars.',
  );
  useErrorLogger(error, '[useUsdcBalance] USDC balanceOf() read failed:');

  // safe: erc20Abi.balanceOf returns uint256 → bigint at runtime (or undefined while loading)
  const balance = data as bigint | undefined;

  return {
    /** Raw bigint USDC balance in wallet (6 decimals) */
    balance,
    /** Human-readable balance formatted to 2 decimals ("0.00" / "1.00" / "1234.56"). */
    formatted: formatUSDC(balance ?? 0n),
    isLoading,
    error,
    refetch,
  };
}
