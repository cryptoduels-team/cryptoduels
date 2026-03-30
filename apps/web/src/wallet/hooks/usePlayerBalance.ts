'use client';

import { useReadContract } from 'wagmi';
import { formatUnits } from 'viem';
import { vaultAbi } from '@/contracts/vault-abi';
import { VAULT_ADDRESS, USDC_DECIMALS, CHAIN_ID } from '@/contracts/addresses';

/**
 * Read the player's USDC balance from the Vault contract.
 *
 * Returns raw bigint for calculations and a formatted string for display.
 * Auto-refreshes every 10 seconds to reflect deposits, withdrawals, and duel outcomes.
 *
 * @param address - Player wallet address. Pass undefined when disconnected.
 */
export function usePlayerBalance(address: `0x${string}` | undefined) {
  const { data, isLoading, error, refetch } = useReadContract({
    address: VAULT_ADDRESS,
    abi: vaultAbi,
    functionName: 'balances',
    args: address ? [address] : undefined,
    chainId: CHAIN_ID,
    query: {
      enabled: !!VAULT_ADDRESS && !!address,
      refetchInterval: 10_000,
    },
  });

  const balance = data as bigint | undefined;

  return {
    /** Raw bigint balance (6 decimals). Use for calculations and contract calls. */
    balance,
    /** Human-readable balance string. Use only for display. */
    formatted: balance !== undefined ? formatUnits(balance, USDC_DECIMALS) : '0',
    isLoading,
    error,
    refetch,
  };
}
