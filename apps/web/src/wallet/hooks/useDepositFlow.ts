'use client';

import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useReducer, useRef } from 'react';
import { decodeEventLog, erc20Abi, parseUnits, type TransactionReceipt } from 'viem';
import { usePublicClient, useReadContract, useWriteContract } from 'wagmi';
import { CHAIN_ID, USDC_ADDRESS, USDC_DECIMALS, VAULT_ADDRESS } from '@/contracts/addresses';
import { vaultAbi } from '@/contracts/vault-abi';
import { trackEvent } from '@/shared/lib/analytics';
import { logEvent } from '@/shared/lib/log-event';
import { isReceiptWaitTimeout, RECEIPT_WAIT_TIMEOUT_MS } from '@/shared/lib/receipt-wait';
import { computeNextDepositStep, preflightGuard } from '@/wallet/application/deposit-use-case';
import { useWallet } from '@/wallet/context/WalletContext';
import {
  isAllowanceQuery,
  isPlayerBalanceQuery,
  isUsdcBalanceQuery,
} from '@/wallet/hooks/usePlayerBalance';
import {
  BUSY_STEPS,
  type DepositEvent,
  type DepositFlowState,
  type DepositStep,
  depositTransition,
  INITIAL_DEPOSIT_STATE,
} from '@/wallet/lib/deposit-machine';
import { useErrorLogger } from '@/wallet/lib/error-logger';
import { parseWriteError } from '@/wallet/lib/parse-errors';

/** Delay before invalidating queries to allow Ronin RPC read cache to expire. */
const RPC_CACHE_DELAY_MS = 4_000;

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
  const { address } = useWallet();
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

  const [state, dispatch] = useReducer(
    depositTransition,
    INITIAL_DEPOSIT_STATE,
    () => INITIAL_DEPOSIT_STATE,
  );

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

  function dispatchError(error: string) {
    dispatch({ type: 'ERROR', error } as DepositEvent);
  }

  async function deposit(amountStr: string) {
    // Concurrency guard. The button disables on `isBusy`, but that lands a render
    // later: two invocations in the same tick share one wagmi mutation instance,
    // and the second `await writeApprove(...)` can resolve without prompting the
    // wallet — the flow would then send a SECOND deposit. The machine's transition
    // map already rejects the duplicate START; this stops the I/O before it starts.
    if (BUSY_STEPS.has(state.step)) return;

    const amount = parseUnits(amountStr, USDC_DECIMALS);

    // Use-case preflight: pure decision about whether the flow may proceed
    const guard = preflightGuard({
      address: address ?? undefined,
      publicClient,
      usdcAddress: USDC_ADDRESS,
      vaultAddress: VAULT_ADDRESS,
      usdcBalance,
      amount,
    });
    if (!guard.ok) {
      dispatchError(guard.error);
      return;
    }

    const playerAddress = guard.address;
    const rpc = guard.publicClient;

    dispatch({ type: 'START' } as DepositEvent);

    // The hashes of every tx already sent: on a receipt-wait timeout the flow
    // must not report a generic error (whose CTA offers a retry), it must stay
    // in its pending-verifiable step with the hash kept.
    let approveTxHash: `0x${string}` | undefined;
    let depositTxHash: `0x${string}` | undefined;

    try {
      // Re-fetch allowance right before acting (avoid stale cache)
      const { data: freshAllowance } = await refetchAllowance();
      const nextStep = computeNextDepositStep(freshAllowance as bigint | undefined, amount);

      if (nextStep === 'approve') {
        // Step 1: Approve exact amount — NEVER MaxUint256
        dispatch({ type: 'NEEDS_APPROVAL' } as DepositEvent);
        approveTxHash = await writeApprove({
          address: USDC_ADDRESS,
          abi: erc20Abi,
          functionName: 'approve',
          args: [VAULT_ADDRESS, amount],
          chainId: CHAIN_ID,
        });
        dispatch({ type: 'APPROVE_SUBMITTED', approveTxHash } as DepositEvent);
        // Bounded (RECEIPT_WAIT_TIMEOUT_MS): a dropped tx must not pin the flow.
        await rpc.waitForTransactionReceipt({
          hash: approveTxHash,
          timeout: RECEIPT_WAIT_TIMEOUT_MS,
        });

        // After approve confirms, optimistically update allowance so deposit step
        // doesn't re-read a stale zero from RPC
        queryClient.setQueriesData<bigint>(
          {
            predicate: (query) => isAllowanceQuery(query.queryKey, playerAddress),
          },
          () => amount,
        );
      }

      // Step 2: Simulate the deposit before the wallet prompt — catches a
      // revert (vault paused, amount out of range) without paying gas.
      dispatch({ type: 'DEPOSITING' } as DepositEvent);
      let depositReceipt: TransactionReceipt;
      try {
        await rpc.simulateContract({
          address: VAULT_ADDRESS,
          abi: vaultAbi,
          functionName: 'deposit',
          args: [amount],
          account: playerAddress,
        });

        depositTxHash = await writeDeposit({
          address: VAULT_ADDRESS,
          abi: vaultAbi,
          functionName: 'deposit',
          args: [amount],
          chainId: CHAIN_ID,
        });
        dispatch({ type: 'DEPOSIT_SUBMITTED', depositTxHash } as DepositEvent);
        // Bounded (RECEIPT_WAIT_TIMEOUT_MS): a dropped tx must not pin the flow.
        depositReceipt = await rpc.waitForTransactionReceipt({
          hash: depositTxHash,
          timeout: RECEIPT_WAIT_TIMEOUT_MS,
        });
      } catch (depositErr) {
        // A receipt-wait timeout after the deposit tx left the wallet: it may
        // still confirm, so a retry would double-deposit. Stay in
        // deposit-confirming (pending, verifiable, no retry) — the machine
        // already holds the hash. Pre-send failures (simulation, wallet)
        // rethrow into the outer catch as before.
        if (isReceiptWaitTimeout(depositErr) && depositTxHash !== undefined) {
          return;
        }
        // Log full error for debugging — parseWriteError strips detail
        logEvent('ui:deposit_step_failed', { error: String(depositErr) });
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
          // Not a vault event — skip, but report it: a receipt we cannot decode
          // is how an ABI mismatch announces itself, and that is worth knowing in
          // production too.
          logEvent('vault_log_parse_error', { error: String(parseErr) }, 'warn');
        }
      }

      // Show success IMMEDIATELY — don't block on RPC read
      dispatch({ type: 'DEPOSIT_CONFIRMED', confirmedAmount } as DepositEvent);

      // Analytics: fire `deposit_confirmed` after receipt is successfully obtained.
      trackEvent('deposit_confirmed', {
        amount: Number(Number(amountStr).toFixed(2)),
      });

      // Apply optimistic cache updates from event data
      applyOptimisticUpdate(playerAddress, confirmedAmount);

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
        // The record carries its own timestamp; adding one here would be a
        // second, weaker clock.
        logEvent('deposit:approve_revoke_failed', { playerId: playerAddress, error: String(err) });
      }

      // Schedule delayed invalidation to reconcile with fresh RPC data
      scheduleDelayedInvalidation(playerAddress);
    } catch (err: unknown) {
      // A receipt-wait timeout after a tx left the wallet: it may still
      // confirm, so a retry would double-send. Stay in the current
      // pending-verifiable step (approve-confirming, or deposit-confirming via
      // the inner catch above) with the hash kept — no error, no retry.
      if (
        isReceiptWaitTimeout(err) &&
        (approveTxHash !== undefined || depositTxHash !== undefined)
      ) {
        logEvent('ui:deposit_flow_error', { error: String(err) });
        return;
      }
      logEvent('ui:deposit_flow_error', { error: String(err) });
      const msg = parseWriteError(err);
      dispatchError(msg);
    }
  }

  function reset() {
    for (const timer of pendingTimers.current) {
      clearTimeout(timer);
    }
    pendingTimers.current = [];
    dispatch({ type: 'RESET' } as DepositEvent);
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

// ── Backward-compatible re-exports ──────────────────────────────────────────
// These imports/exports must remain on useDepositFlow so that existing import
// sites (e.g. DepositPageInner.tsx) keep working without refactoring.

export { depositTransition } from '@/wallet/lib/deposit-machine';
export {
  BUSY_STEPS,
  type DepositEvent,
  type DepositFlowState,
  type DepositStep,
  INITIAL_DEPOSIT_STATE,
};
