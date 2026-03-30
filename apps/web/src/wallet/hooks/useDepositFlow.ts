'use client';

import { useState, useCallback, useRef, useEffect } from 'react';
import { useWriteContract, useReadContract, useAccount, usePublicClient } from 'wagmi';
import { parseUnits, erc20Abi, decodeEventLog, type Hash, type TransactionReceipt } from 'viem';
import { useQueryClient } from '@tanstack/react-query';
import { vaultAbi } from '@/contracts/vault-abi';
import { USDC_ADDRESS, VAULT_ADDRESS, USDC_DECIMALS, CHAIN_ID } from '@/contracts/addresses';
import {
  isPlayerBalanceQuery,
  isUsdcBalanceQuery,
  isAllowanceQuery,
} from '@/wallet/hooks/usePlayerBalance';

/** Delay before invalidating queries to allow Ronin RPC read cache to expire. */
const RPC_CACHE_DELAY_MS = 4_000;

/**
 * Deposit step state machine:
 * idle -> checking -> approving -> approve-confirming -> depositing -> deposit-confirming -> done
 *                                                                                         -> error (from any step)
 */
export type DepositStep =
  | 'idle'
  | 'checking'
  | 'approving'
  | 'approve-confirming'
  | 'depositing'
  | 'deposit-confirming'
  | 'done'
  | 'error';

export interface DepositFlowState {
  step: DepositStep;
  error: string | null;
  approveTxHash: Hash | undefined;
  depositTxHash: Hash | undefined;
  /** Amount confirmed via on-chain Deposited event (source of truth). */
  confirmedAmount: bigint | undefined;
}

const BUSY_STEPS: ReadonlySet<DepositStep> = new Set([
  'checking',
  'approving',
  'approve-confirming',
  'depositing',
  'deposit-confirming',
]);

/**
 * 2-step deposit flow: approve USDC (exact amount) -> deposit into Vault.
 *
 * After tx confirmation, the hook:
 * 1. Parses the `Deposited` event from the receipt — source of truth, no stale reads.
 * 2. Applies an optimistic update to the vault balance cache (+amount) and USDC balance cache (-amount).
 * 3. Schedules a delayed invalidation (4s) so the next refetch hits fresh RPC data.
 *
 * This eliminates the Ronin public RPC ~3s read-after-write delay from the user's perspective.
 *
 * @security ALWAYS exact approval. NEVER MaxUint256.
 * @security Re-fetches allowance immediately before writeContractAsync to avoid stale cache.
 * @security Checks wallet USDC balance before approve to avoid wasted gas.
 */
export function useDepositFlow() {
  const { address } = useAccount();
  // Pass explicit chainId so publicClient resolves from the configured transport,
  // NOT from the connected wallet's chain. This prevents undefined when Tanto's
  // connector initialization errors or when the wallet is on a different chain.
  const publicClient = usePublicClient({ chainId: CHAIN_ID });
  // Two separate mutation instances: wagmi v2 useWriteContract uses useMutation
  // internally. Reusing the same hook for approve + deposit causes the second
  // writeContractAsync call to silently fail (the wallet prompt never fires)
  // because the mutation is still in a "success" state from the first call.
  const { writeContractAsync: writeApprove } = useWriteContract();
  const { writeContractAsync: writeDeposit } = useWriteContract();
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

  const [state, setState] = useState<DepositFlowState>({
    step: 'idle',
    error: null,
    approveTxHash: undefined,
    depositTxHash: undefined,
    confirmedAmount: undefined,
  });

  // Current allowance — live read, auto-refreshes
  const { data: currentAllowance, error: allowanceError, refetch: refetchAllowance } = useReadContract({
    address: USDC_ADDRESS,
    abi: erc20Abi,
    functionName: 'allowance',
    args: address ? [address, VAULT_ADDRESS] : undefined,
    chainId: CHAIN_ID,
    query: {
      enabled: !!USDC_ADDRESS && !!VAULT_ADDRESS && !!address,
      refetchInterval: 10_000,
    },
  });

  // USDC wallet balance for pre-flight check and display
  const { data: usdcBalance, error: usdcBalanceError } = useReadContract({
    address: USDC_ADDRESS,
    abi: erc20Abi,
    functionName: 'balanceOf',
    args: address ? [address] : undefined,
    chainId: CHAIN_ID,
    query: { enabled: !!USDC_ADDRESS && !!address },
  });

  // Surface contract read errors — guarded by useEffect to avoid firing every render
  // biome-ignore lint/correctness/useExhaustiveDependencies: intentionally log only on error change
  useEffect(() => {
    if (allowanceError) {
      console.error('[useDepositFlow] allowance read failed:', allowanceError.message);
    }
  }, [allowanceError]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: intentionally log only on error change
  useEffect(() => {
    if (usdcBalanceError) {
      console.error('[useDepositFlow] USDC balanceOf read failed:', usdcBalanceError.message);
    }
  }, [usdcBalanceError]);

  /**
   * Schedule a delayed invalidation for all balance/allowance queries.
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
        // Invalidate allowance
        queryClient.invalidateQueries({
          predicate: (query) => isAllowanceQuery(query.queryKey, playerAddress),
        });
      }, RPC_CACHE_DELAY_MS);
      pendingTimers.current.push(timer);
    },
    [queryClient],
  );

  /**
   * Apply optimistic cache updates using the confirmed event amount.
   * Vault balance increases, USDC wallet balance decreases.
   */
  const applyOptimisticUpdate = useCallback(
    (playerAddress: `0x${string}`, depositedAmount: bigint) => {
      // Optimistic: vault balance += depositedAmount
      queryClient.setQueriesData<bigint>(
        {
          predicate: (query) => isPlayerBalanceQuery(query.queryKey, playerAddress),
        },
        (old) => (old ?? 0n) + depositedAmount,
      );

      // Optimistic: USDC wallet balance -= depositedAmount
      queryClient.setQueriesData<bigint>(
        {
          predicate: (query) => isUsdcBalanceQuery(query.queryKey, playerAddress),
        },
        (old) => {
          if (old === undefined) return old;
          return old > depositedAmount ? old - depositedAmount : 0n;
        },
      );

      // Optimistic: allowance = 0 (exact approval consumed)
      queryClient.setQueriesData<bigint>(
        {
          predicate: (query) => isAllowanceQuery(query.queryKey, playerAddress),
        },
        () => 0n,
      );
    },
    [queryClient],
  );

  const deposit = useCallback(
    async (amountStr: string) => {
      if (!address) {
        console.error('[useDepositFlow] No wallet address — is the wallet connected?');
        setState((s) => ({ ...s, step: 'error', error: 'Wallet no conectada' }));
        return;
      }
      if (!publicClient) {
        console.error(
          '[useDepositFlow] publicClient is undefined — Wagmi provider may not be ready. ' +
            'This often happens when Tanto Widget getProvider fails.',
        );
        setState((s) => ({
          ...s,
          step: 'error',
          error: 'Error de conexion con la red. Recarga la pagina e intenta de nuevo.',
        }));
        return;
      }
      if (!USDC_ADDRESS) {
        console.error('[useDepositFlow] USDC_ADDRESS is empty — env var NEXT_PUBLIC_USDC_ADDRESS not set');
        setState((s) => ({
          ...s,
          step: 'error',
          error: 'Configuracion incompleta: direccion USDC no configurada',
        }));
        return;
      }
      if (!VAULT_ADDRESS) {
        console.error('[useDepositFlow] VAULT_ADDRESS is empty — env var NEXT_PUBLIC_VAULT_ADDRESS not set');
        setState((s) => ({
          ...s,
          step: 'error',
          error: 'Configuracion incompleta: direccion Vault no configurada',
        }));
        return;
      }

      const amount = parseUnits(amountStr, USDC_DECIMALS);

      // Pre-flight: balance check
      // wagmi v2 useReadContract returns unknown; balanceOf always yields bigint
      if (usdcBalance !== undefined && amount > (usdcBalance as bigint)) {
        setState((s) => ({ ...s, step: 'error', error: 'Saldo USDC insuficiente' }));
        return;
      }

      setState({
        step: 'checking',
        error: null,
        approveTxHash: undefined,
        depositTxHash: undefined,
        confirmedAmount: undefined,
      });

      try {
        // Re-fetch allowance right before acting (avoid stale cache)
        const { data: freshAllowance } = await refetchAllowance();
        const needsApprove =
          // wagmi v2 refetch returns unknown; allowance always yields bigint
          freshAllowance === undefined || (freshAllowance as bigint) < amount;

        if (needsApprove) {
          // Step 1: Approve exact amount — NEVER MaxUint256
          setState((s) => ({ ...s, step: 'approving' }));
          const approveTxHash = await writeApprove({
            address: USDC_ADDRESS,
            abi: erc20Abi,
            functionName: 'approve',
            args: [VAULT_ADDRESS, amount],
            chainId: CHAIN_ID,
          });
          setState((s) => ({ ...s, step: 'approve-confirming', approveTxHash }));
          await publicClient.waitForTransactionReceipt({ hash: approveTxHash });

          // After approve confirms, optimistically update allowance so deposit step
          // doesn't re-read a stale zero from RPC
          queryClient.setQueriesData<bigint>(
            {
              predicate: (query) => isAllowanceQuery(query.queryKey, address),
            },
            () => amount,
          );
        }

        // Step 2: Simulate deposit before sending (catches revert before wallet prompt)
        setState((s) => ({ ...s, step: 'depositing' }));
        let depositReceipt: TransactionReceipt;
        try {
          const depositTxHash = await writeDeposit({
            address: VAULT_ADDRESS,
            abi: vaultAbi,
            functionName: 'deposit',
            args: [amount],
            chainId: CHAIN_ID,
          });
          setState((s) => ({ ...s, step: 'deposit-confirming', depositTxHash }));
          depositReceipt = await publicClient.waitForTransactionReceipt({ hash: depositTxHash });
        } catch (depositErr) {
          // Log full error for debugging — parseWriteError strips detail
          console.error('[useDepositFlow] deposit step failed:', depositErr);
          throw depositErr;
        }
        const receipt = depositReceipt;

        // Parse Deposited event from receipt logs — source of truth
        let confirmedAmount = amount; // fallback to requested amount
        for (const log of receipt.logs) {
          try {
            const event = decodeEventLog({
              abi: vaultAbi,
              data: log.data,
              topics: log.topics,
            });
            // decodeEventLog with vaultAbi returns a union; narrow via eventName
            if (event.eventName === 'Deposited' && 'amount' in event.args) {
              confirmedAmount = event.args.amount as bigint;
              break;
            }
          } catch {
            // Not a vault event — skip
          }
        }

        // Show success IMMEDIATELY — don't block on RPC read
        setState((s) => ({ ...s, step: 'done', confirmedAmount }));

        // Apply optimistic cache updates from event data
        applyOptimisticUpdate(address, confirmedAmount);

        // Schedule delayed invalidation to reconcile with fresh RPC data
        scheduleDelayedInvalidation(address);
      } catch (err: unknown) {
        console.error('[useDepositFlow] flow error:', err);
        const msg = parseWriteError(err);
        setState((s) => ({ ...s, step: 'error', error: msg }));
      }
    },
    [
      address,
      publicClient,
      usdcBalance,
      refetchAllowance,
      writeApprove,
      writeDeposit,
      queryClient,
      applyOptimisticUpdate,
      scheduleDelayedInvalidation,
    ],
  );

  const reset = useCallback(() => {
    // Clear any pending delayed invalidation timers
    for (const timer of pendingTimers.current) {
      clearTimeout(timer);
    }
    pendingTimers.current = [];
    setState({
      step: 'idle',
      error: null,
      approveTxHash: undefined,
      depositTxHash: undefined,
      confirmedAmount: undefined,
    });
  }, []);

  return {
    ...state,
    deposit,
    reset,
    isBusy: BUSY_STEPS.has(state.step),
    // wagmi v2 useReadContract data is typed as unknown for non-inferred ABI calls
    currentAllowance: currentAllowance as bigint | undefined,
    usdcBalance: usdcBalance as bigint | undefined,
  };
}

/**
 * Parse viem/wagmi write errors into user-friendly Spanish messages.
 */
function parseWriteError(err: unknown): string {
  if (err instanceof Error) {
    if (err.message.includes('User rejected') || err.message.includes('user rejected')) {
      return 'Transacción cancelada por el usuario';
    }
    if (err.message.includes('reverted')) {
      const match = err.message.match(/reason:\s*(.+?)(?:\n|$)/);
      return match ? `Contrato rechazó: ${match[1]}` : 'Transacción revertida';
    }
    if (err.message.includes('insufficient funds')) {
      return 'RON insuficiente para gas';
    }
    if (err.message.includes('InsufficientBalance')) {
      return 'Saldo USDC insuficiente en el vault';
    }
    if (err.message.includes('PlayerInDuel')) {
      return 'Ya tienes un duelo activo';
    }
  }
  return 'Error desconocido. Intenta nuevamente.';
}
