'use client';

import { useState, useCallback, useRef, useEffect } from 'react';
import { useWriteContract, useAccount, usePublicClient } from 'wagmi';
import { parseUnits, decodeEventLog, type Hash } from 'viem';
import { useQueryClient } from '@tanstack/react-query';
import { vaultAbi } from '@/contracts/vault-abi';
import { VAULT_ADDRESS, USDC_DECIMALS, CHAIN_ID } from '@/contracts/addresses';
import {
  isPlayerBalanceQuery,
  isUsdcBalanceQuery,
} from '@/wallet/hooks/usePlayerBalance';

/** Delay before invalidating queries to allow Ronin RPC read cache to expire. */
const RPC_CACHE_DELAY_MS = 4_000;

/**
 * Withdraw step state machine:
 * idle -> withdrawing -> confirming -> done
 *                                    -> error (from any step)
 */
export type WithdrawStep = 'idle' | 'withdrawing' | 'confirming' | 'done' | 'error';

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

  const withdraw = useCallback(
    async (amountStr: string) => {
      if (!address) {
        console.error('[useWithdrawFlow] No wallet address — is the wallet connected?');
        setState({ step: 'error', error: 'Wallet no conectada', txHash: undefined, confirmedAmount: undefined });
        return;
      }
      if (!publicClient) {
        console.error(
          '[useWithdrawFlow] publicClient is undefined — Wagmi provider may not be ready. ' +
            'This often happens when Tanto Widget getProvider fails.',
        );
        setState({
          step: 'error',
          error: 'Error de conexion con la red. Recarga la pagina e intenta de nuevo.',
          txHash: undefined,
          confirmedAmount: undefined,
        });
        return;
      }
      if (!VAULT_ADDRESS) {
        console.error('[useWithdrawFlow] VAULT_ADDRESS is empty — env var NEXT_PUBLIC_VAULT_ADDRESS not set');
        setState({
          step: 'error',
          error: 'Configuracion incompleta: direccion Vault no configurada',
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

function parseWithdrawError(err: unknown): string {
  if (err instanceof Error) {
    if (err.message.includes('User rejected') || err.message.includes('user rejected')) {
      return 'Transacción cancelada por el usuario';
    }
    if (err.message.includes('InsufficientBalance')) {
      return 'Saldo insuficiente en el vault';
    }
    if (err.message.includes('insufficient funds')) {
      return 'RON insuficiente para gas';
    }
    if (err.message.includes('reverted')) {
      return 'Transacción revertida por el contrato';
    }
  }
  return 'Error desconocido. Intenta nuevamente.';
}
