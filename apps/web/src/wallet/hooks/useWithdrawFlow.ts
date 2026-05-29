'use client';

import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useRef, useState } from 'react';
import { decodeEventLog, type Hash, parseUnits } from 'viem';
import { useAccount, usePublicClient, useWriteContract } from 'wagmi';
import { CHAIN_ID, USDC_DECIMALS, VAULT_ADDRESS } from '@/contracts/addresses';
import { vaultAbi } from '@/contracts/vault-abi';
import { isPlayerBalanceQuery, isUsdcBalanceQuery } from '@/wallet/hooks/usePlayerBalance';
import { parseWithdrawError } from '@/wallet/lib/parse-errors';

/** Delay before invalidating queries to allow Ronin RPC read cache to expire. */
const RPC_CACHE_DELAY_MS = 4_000;

/**
 * Withdraw step state machine:
 * idle -> withdrawing -> confirming -> done
 *                                    -> error (from any step)
 */
type WithdrawStep = 'idle' | 'withdrawing' | 'confirming' | 'done' | 'error';

export interface WithdrawFlowState {
  step: WithdrawStep;
  error: string | null;
  txHash: Hash | undefined;
  /** Amount confirmed via on-chain Withdrawn event (source of truth). */
  confirmedAmount: bigint | undefined;
}

/**
 * 1-step withdraw from Vault — no approval needed.
 *
 * After tx confirmation, the hook:
 * 1. Parses the `Withdrawn` event from the receipt — source of truth, no stale reads.
 * 2. Applies an optimistic update to the vault balance cache (-amount) and USDC balance cache (+amount).
 * 3. Schedules a delayed invalidation (4s) so the next refetch hits fresh RPC data.
 *
 * This eliminates the Ronin public RPC ~3s read-after-write delay from the user's perspective.
 *
 * @security withdraw() NEVER pauses (contract invariant).
 * Players can always exit, even during platform pause.
 */
export function useWithdrawFlow() {
  const { address } = useAccount();
  // Pass explicit chainId so publicClient resolves from the configured transport,
  // NOT from the connected wallet's chain. This prevents undefined when Tanto's
  // connector initialization errors or when the wallet is on a different chain.
  const publicClient = usePublicClient({ chainId: CHAIN_ID });
  const { writeContractAsync } = useWriteContract();
  const queryClient = useQueryClient();

  // Track pending delayed invalidation timers so we can clean up on reset/unmount
  const pendingTimers = useRef<ReturnType<typeof setTimeout>[]>([]);

  // Cleanup all pending timers on unmount to prevent stale invalidations
  useEffect(() => {
    return () => {
      for (const timer of pendingTimers.current) {
        clearTimeout(timer);
      }
    };
  }, []);

  const [state, setState] = useState<WithdrawFlowState>({
    step: 'idle',
    error: null,
    txHash: undefined,
    confirmedAmount: undefined,
  });

  /**
   * Schedule a delayed invalidation for all balance queries.
   * Ronin public RPC has ~3s read-after-write lag; we wait 4s to be safe.
   */
  // react-doctor-disable-next-line react-doctor/react-compiler-no-manual-memoization -- identity is a dep of the withdraw() money-path callback; removing destabilises withdraw
  const scheduleDelayedInvalidation = useCallback(
    (playerAddress: `0x${string}`) => {
      const timer = setTimeout(() => {
        // Invalidate vault balance
        queryClient.invalidateQueries({
          predicate: (query) => isPlayerBalanceQuery(query.queryKey, playerAddress),
        });
        // Invalidate USDC wallet balance
        queryClient.invalidateQueries({
          predicate: (query) => isUsdcBalanceQuery(query.queryKey, playerAddress),
        });
      }, RPC_CACHE_DELAY_MS);
      pendingTimers.current.push(timer);
    },
    [queryClient],
  );

  /**
   * Apply optimistic cache updates using the confirmed event amount.
   * Vault balance decreases, USDC wallet balance increases.
   */
  // react-doctor-disable-next-line react-doctor/react-compiler-no-manual-memoization -- identity is a dep of the withdraw() money-path callback; removing destabilises withdraw
  const applyOptimisticUpdate = useCallback(
    (playerAddress: `0x${string}`, withdrawnAmount: bigint) => {
      // Optimistic: vault balance -= withdrawnAmount
      queryClient.setQueriesData<bigint>(
        {
          predicate: (query) => isPlayerBalanceQuery(query.queryKey, playerAddress),
        },
        (old) => {
          if (old === undefined) return old;
          return old > withdrawnAmount ? old - withdrawnAmount : 0n;
        },
      );

      // Optimistic: USDC wallet balance += withdrawnAmount
      queryClient.setQueriesData<bigint>(
        {
          predicate: (query) => isUsdcBalanceQuery(query.queryKey, playerAddress),
        },
        (old) => (old ?? 0n) + withdrawnAmount,
      );
    },
    [queryClient],
  );

  // react-doctor-disable-next-line react-doctor/react-compiler-no-manual-memoization -- money-path tx; dep array deliberately narrow (exhaustive-deps suppressed); RC would widen deps and re-create it; stable identity is part of the public API
  const withdraw = useCallback(
    async (amountStr: string) => {
      if (!address) {
        console.error(
          JSON.stringify({
            action: 'withdraw:no_wallet_address',
            error: 'no-wallet-address',
            reason: 'wallet not connected',
          }),
        );
        setState({
          step: 'error',
          error: 'Billetera no conectada',
          txHash: undefined,
          confirmedAmount: undefined,
        });
        return;
      }
      if (!publicClient) {
        console.error(
          JSON.stringify({
            action: 'withdraw:public_client_undefined',
            error: 'public-client-undefined',
            reason: 'Wagmi provider not ready (often Tanto Widget getProvider failure)',
          }),
        );
        setState({
          step: 'error',
          error: 'Error de conexión con la red. Recarga la página e intenta de nuevo.',
          txHash: undefined,
          confirmedAmount: undefined,
        });
        return;
      }
      if (!VAULT_ADDRESS) {
        console.error(
          JSON.stringify({
            action: 'withdraw:vault_address_empty',
            error: 'vault-address-empty',
            reason: 'env var NEXT_PUBLIC_VAULT_ADDRESS not set',
          }),
        );
        setState({
          step: 'error',
          error: 'Configuración incompleta: dirección Vault no configurada',
          txHash: undefined,
          confirmedAmount: undefined,
        });
        return;
      }

      const amount = parseUnits(amountStr, USDC_DECIMALS);

      setState({ step: 'withdrawing', error: null, txHash: undefined, confirmedAmount: undefined });

      try {
        const txHash = await writeContractAsync({
          address: VAULT_ADDRESS,
          abi: vaultAbi,
          functionName: 'withdraw',
          args: [amount],
          chainId: CHAIN_ID,
        });

        setState({ step: 'confirming', error: null, txHash, confirmedAmount: undefined });
        const receipt = await publicClient.waitForTransactionReceipt({ hash: txHash });

        // Parse Withdrawn event from receipt logs — source of truth
        let confirmedAmount = amount; // fallback to requested amount
        for (const log of receipt.logs) {
          try {
            const event = decodeEventLog({
              abi: vaultAbi,
              data: log.data,
              topics: log.topics,
            });
            // decodeEventLog with vaultAbi returns a union; narrow via eventName
            if (event.eventName === 'Withdrawn' && 'amount' in event.args) {
              // safe: vaultAbi.Withdrawn declares `amount: uint256` → bigint at runtime
              confirmedAmount = event.args.amount as bigint;
              break;
            }
          } catch {
            // Not a vault event — skip
          }
        }

        // Show success IMMEDIATELY — don't block on RPC read
        setState({ step: 'done', error: null, txHash, confirmedAmount });

        // Apply optimistic cache updates from event data
        applyOptimisticUpdate(address, confirmedAmount);

        // Schedule delayed invalidation to reconcile with fresh RPC data
        scheduleDelayedInvalidation(address);
      } catch (err: unknown) {
        const msg = parseWithdrawError(err);
        setState((s) => ({ ...s, step: 'error', error: msg }));
      }
    },
    [address, publicClient, writeContractAsync, applyOptimisticUpdate, scheduleDelayedInvalidation],
  );

  // react-doctor-disable-next-line react-doctor/react-compiler-no-manual-memoization -- money-path hook under suppressed exhaustive-deps; keep stable public-API identity (conservative)
  const reset = useCallback(() => {
    // Clear any pending delayed invalidation timers
    for (const timer of pendingTimers.current) {
      clearTimeout(timer);
    }
    pendingTimers.current = [];
    setState({ step: 'idle', error: null, txHash: undefined, confirmedAmount: undefined });
  }, []);

  const isBusy = state.step === 'withdrawing' || state.step === 'confirming';

  return { ...state, withdraw, reset, isBusy };
}
