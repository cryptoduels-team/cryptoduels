'use client';

import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { decodeEventLog, erc20Abi, type Hash, parseUnits, type TransactionReceipt } from 'viem';
import { useAccount, usePublicClient, useReadContract, useWriteContract } from 'wagmi';
import { CHAIN_ID, USDC_ADDRESS, USDC_DECIMALS, VAULT_ADDRESS } from '@/contracts/addresses';
import { vaultAbi } from '@/contracts/vault-abi';
import { trackEvent } from '@/shared/lib/analytics';
import {
  isAllowanceQuery,
  isPlayerBalanceQuery,
  isUsdcBalanceQuery,
} from '@/wallet/hooks/usePlayerBalance';
import { useErrorLogger } from '@/wallet/lib/error-logger';
import { parseWriteError } from '@/wallet/lib/parse-errors';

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

/**
 * Steps during which the hook is mid-transaction. Exported so test factories
 * can mirror the production isBusy derivation without manual duplication
 * (R3 cross-model MEDIUM on PR feature/deposit-page-coverage — drift risk
 * when adding new busy states).
 */
export const BUSY_STEPS: ReadonlySet<DepositStep> = new Set([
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
  const {
    data: currentAllowance,
    error: allowanceError,
    refetch: refetchAllowance,
  } = useReadContract({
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

  useErrorLogger(allowanceError, '[useDepositFlow] allowance read failed:');
  useErrorLogger(usdcBalanceError, '[useDepositFlow] USDC balanceOf read failed:');

  /**
   * Schedule a delayed invalidation for all balance/allowance queries.
   * Ronin public RPC has ~3s read-after-write lag; we wait 4s to be safe.
   */
  function scheduleDelayedInvalidation(playerAddress: `0x${string}`) {
    const timer = setTimeout(() => {
      queryClient.invalidateQueries({
        predicate: (query) => isPlayerBalanceQuery(query.queryKey, playerAddress),
      });
      queryClient.invalidateQueries({
        predicate: (query) => isUsdcBalanceQuery(query.queryKey, playerAddress),
      });
      queryClient.invalidateQueries({
        predicate: (query) => isAllowanceQuery(query.queryKey, playerAddress),
      });
    }, RPC_CACHE_DELAY_MS);
    pendingTimers.current.push(timer);
  }

  /**
   * Apply optimistic cache updates using the confirmed event amount.
   * Vault balance increases, USDC wallet balance decreases.
   */
  function applyOptimisticUpdate(playerAddress: `0x${string}`, depositedAmount: bigint) {
    queryClient.setQueriesData<bigint>(
      {
        predicate: (query) => isPlayerBalanceQuery(query.queryKey, playerAddress),
      },
      (old) => (old ?? 0n) + depositedAmount,
    );

    queryClient.setQueriesData<bigint>(
      {
        predicate: (query) => isUsdcBalanceQuery(query.queryKey, playerAddress),
      },
      (old) => {
        if (old === undefined) return old;
        return old > depositedAmount ? old - depositedAmount : 0n;
      },
    );

    queryClient.setQueriesData<bigint>(
      {
        predicate: (query) => isAllowanceQuery(query.queryKey, playerAddress),
      },
      () => 0n,
    );
  }

  async function deposit(amountStr: string) {
    if (!address) {
      console.error(JSON.stringify({ event: 'ui:deposit_no_wallet' }));
      setState((s) => ({ ...s, step: 'error', error: 'Wallet no conectada' }));
      return;
    }
    if (!publicClient) {
      console.error(JSON.stringify({ event: 'ui:deposit_no_public_client' }));
      setState((s) => ({
        ...s,
        step: 'error',
        error: 'Error de conexión con la red. Recarga la página e intenta de nuevo.',
      }));
      return;
    }
    if (!USDC_ADDRESS || !VAULT_ADDRESS) {
      console.error(
        JSON.stringify({
          event: 'ui:deposit_missing_config',
          usdc: !!USDC_ADDRESS,
          vault: !!VAULT_ADDRESS,
        }),
      );
      setState((s) => ({
        ...s,
        step: 'error',
        error: 'Configuración incompleta: dirección de contrato no configurada',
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
        console.error(
          JSON.stringify({ event: 'ui:deposit_step_failed', error: String(depositErr) }),
        );
        throw depositErr;
      }

      // Parse Deposited event from receipt logs — source of truth
      let confirmedAmount = amount; // fallback to requested amount
      for (const log of depositReceipt.logs) {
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
        } catch (parseErr) {
          // Not a vault event — skip. In dev: log to catch ABI mismatches early.
          if (process.env.NODE_ENV === 'development') {
            console.error(
              JSON.stringify({ event: 'vault_log_parse_error', error: String(parseErr) }),
            );
          }
        }
      }

      // Show success IMMEDIATELY — don't block on RPC read
      setState((s) => ({ ...s, step: 'done', confirmedAmount }));

      // Analytics: fire `deposit_confirmed` after receipt is successfully obtained.
      trackEvent('deposit_confirmed', {
        amount: Number(Number(amountStr).toFixed(2)),
      });

      // Apply optimistic cache updates from event data
      applyOptimisticUpdate(address, confirmedAmount);

      // Revoke residual approval — silent, never blocks the flow
      try {
        await writeApprove({
          address: USDC_ADDRESS,
          abi: erc20Abi,
          functionName: 'approve',
          args: [VAULT_ADDRESS, 0n],
          chainId: CHAIN_ID,
        });
      } catch (err) {
        console.error(
          JSON.stringify({
            event: 'deposit:approve_revoke_failed',
            playerId: address,
            error: String(err),
            timestamp: new Date().toISOString(),
          }),
        );
      }

      // Schedule delayed invalidation to reconcile with fresh RPC data
      scheduleDelayedInvalidation(address);
    } catch (err: unknown) {
      console.error(JSON.stringify({ event: 'ui:deposit_flow_error', error: String(err) }));
      const msg = parseWriteError(err);
      setState((s) => ({ ...s, step: 'error', error: msg }));
    }
  }

  function reset() {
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
  }

  return {
    ...state,
    deposit,
    reset,
    isBusy: BUSY_STEPS.has(state.step),
    // wagmi v2 useReadContract data is typed as unknown for non-inferred ABI calls
    currentAllowance: currentAllowance as bigint | undefined,
    usdcBalance: usdcBalance as bigint | undefined,
    // Exposed so DepositPage can gate the CTA on wallet-connected state and
    // avoid the "Wallet no conectada" race when wagmi `useAccount()` flips
    // between renders (engram #1640 follow-up — the early guard inside
    // `deposit()` is a last line of defence; the button-disabled guard is the
    // primary one).
    address,
  };
}
