'use client';

import { useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { formatUnits } from 'viem';
import { useReadContract } from 'wagmi';
import { CHAIN_ID, USDC_ADDRESS, USDC_DECIMALS, VAULT_ADDRESS } from '@/contracts/addresses';
import { vaultAbi } from '@/contracts/vault-abi';

/**
 * Stable query key prefix for the player vault balance.
 *
 * Wagmi's internal key includes chain, address, args, etc. We use a broader
 * invalidation via `predicate` in the flow hooks, but this constant is useful
 * for targeted `setQueryData` optimistic updates.
 */
export const PLAYER_BALANCE_QUERY_KEY_PREFIX = 'readContract' as const;

/** Common shape check for Wagmi v2 readContract query keys. */
function isReadContractParams(
  queryKey: readonly unknown[],
): { params: Record<string, unknown> } | null {
  if (!Array.isArray(queryKey) || queryKey.length < 2) return null;
  if (queryKey[0] !== PLAYER_BALANCE_QUERY_KEY_PREFIX) return null;
  const params = queryKey[1];
  if (!params || typeof params !== 'object') return null;
  return { params: params as Record<string, unknown> };
}

/**
 * Build a predicate that matches any Wagmi readContract query for the
 * vault `balances` function targeting a specific player address.
 */
export function isPlayerBalanceQuery(
  queryKey: readonly unknown[],
  playerAddress: `0x${string}`,
): boolean {
  const probe = isReadContractParams(queryKey);
  if (!probe) return false;
  const { params } = probe;
  return (
    params.functionName === 'balances' &&
    params.address === VAULT_ADDRESS &&
    Array.isArray(params.args) &&
    (params.args as unknown[])[0] === playerAddress
  );
}

/**
 * Build a predicate that matches any Wagmi readContract query for the
 * USDC `balanceOf` function targeting a specific wallet address.
 *
 * The `params.address === USDC_ADDRESS` axis prevents cross-contract pollution:
 * any other ERC-20 cached against the same wallet (e.g. RON token reads) is
 * isolated from USDC cache mutations.
 */
export function isUsdcBalanceQuery(
  queryKey: readonly unknown[],
  walletAddress: `0x${string}`,
): boolean {
  const probe = isReadContractParams(queryKey);
  if (!probe) return false;
  const { params } = probe;
  return (
    params.functionName === 'balanceOf' &&
    params.address === USDC_ADDRESS &&
    Array.isArray(params.args) &&
    (params.args as unknown[])[0] === walletAddress
  );
}

/**
 * Build a predicate that matches any Wagmi readContract query for the
 * USDC `allowance` function targeting a specific owner.
 *
 * Three axes are enforced: the contract is USDC, args[0] is the owner under
 * scope, and args[1] is the Vault as spender. Without the spender axis a
 * future allowance query for a different protocol would be wrongly invalidated
 * after a deposit on the Vault.
 */
export function isAllowanceQuery(
  queryKey: readonly unknown[],
  ownerAddress: `0x${string}`,
): boolean {
  const probe = isReadContractParams(queryKey);
  if (!probe) return false;
  const { params } = probe;
  if (params.functionName !== 'allowance') return false;
  if (params.address !== USDC_ADDRESS) return false;
  if (!Array.isArray(params.args)) return false;
  const args = params.args as unknown[];
  return args[0] === ownerAddress && args[1] === VAULT_ADDRESS;
}

/**
 * Read the player's USDC balance from the Vault contract.
 *
 * Returns raw bigint for calculations and a formatted string for display.
 * Auto-refreshes every 10 seconds to reflect deposits, withdrawals, and duel outcomes.
 *
 * Supports optimistic updates: flow hooks (deposit/withdraw) call `setQueryData`
 * immediately after tx confirmation using receipt events, then schedule a delayed
 * `invalidateQueries` to reconcile against the RPC once Ronin's read cache expires.
 *
 * @param address - Player wallet address. Pass undefined when disconnected.
 */
export function usePlayerBalance(address: `0x${string}` | undefined) {
  const queryClient = useQueryClient();

  const enabled = !!VAULT_ADDRESS && !!address;

  const { data, isLoading, error, refetch } = useReadContract({
    address: VAULT_ADDRESS,
    abi: vaultAbi,
    functionName: 'balances',
    args: address ? [address] : undefined,
    chainId: CHAIN_ID,
    query: {
      enabled,
      refetchInterval: 10_000,
    },
  });

  // Log why the query is disabled — helps diagnose "0 USDC" navbar issues
  useEffect(() => {
    if (!VAULT_ADDRESS && address) {
      console.warn(
        '[usePlayerBalance] Query DISABLED: VAULT_ADDRESS is empty. ' +
          'Set NEXT_PUBLIC_VAULT_ADDRESS in env vars.',
      );
    }
  }, [address]);

  // Surface RPC errors to console — guarded by useEffect to avoid per-render spam
  useEffect(() => {
    if (error) {
      console.error('[usePlayerBalance] vault balances() read failed:', error.message);
    }
  }, [error]);

  const balance = data as bigint | undefined;

  return {
    /** Raw bigint balance (6 decimals). Use for calculations and contract calls. */
    balance,
    /** Human-readable balance string. Use only for display. */
    formatted: balance !== undefined ? formatUnits(balance, USDC_DECIMALS) : '0',
    isLoading,
    error,
    refetch,
    /** Exposed for optimistic updates from deposit/withdraw flow hooks. */
    queryClient,
  };
}
