'use client';

import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useReducer, useRef } from 'react';
import { decodeEventLog, parseUnits } from 'viem';
import { usePublicClient, useWriteContract } from 'wagmi';
import { CHAIN_ID, USDC_DECIMALS, VAULT_ADDRESS } from '@/contracts/addresses';
import { vaultAbi } from '@/contracts/vault-abi';
import { trackEvent } from '@/shared/lib/analytics';
import { isReceiptWaitTimeout, RECEIPT_WAIT_TIMEOUT_MS } from '@/shared/lib/receipt-wait';
import { preflightGuard } from '@/wallet/application/withdraw-use-case';
import { useWallet } from '@/wallet/context/WalletContext';
import { isPlayerBalanceQuery, isUsdcBalanceQuery } from '@/wallet/hooks/usePlayerBalance';
import { parseWithdrawError } from '@/wallet/lib/parse-errors';
import {
  INITIAL_WITHDRAW_STATE,
  WITHDRAW_BUSY_STEPS,
  type WithdrawEvent,
  withdrawTransition,
} from '@/wallet/lib/withdraw-machine';

/** Delay before invalidating queries to allow Ronin RPC read cache to expire. */
const RPC_CACHE_DELAY_MS = 4_000;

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
  const { address } = useWallet();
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

  const [state, dispatch] = useReducer(
    withdrawTransition,
    INITIAL_WITHDRAW_STATE,
    () => INITIAL_WITHDRAW_STATE,
  );

  /**
   * Schedule a delayed invalidation for all balance queries.
   * Ronin public RPC has ~3s read-after-write lag; we wait 4s to be safe.
   */
  const scheduleDelayedInvalidation = (playerAddress: `0x${string}`) => {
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
  };

  /**
   * Apply optimistic cache updates using the confirmed event amount.
   * Vault balance decreases, USDC wallet balance increases.
   */
  const applyOptimisticUpdate = (playerAddress: `0x${string}`, withdrawnAmount: bigint) => {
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
  };

  function dispatchError(error: string) {
    dispatch({ type: 'ERROR', error } as WithdrawEvent);
  }

  const withdraw = async (amountStr: string) => {
    // Concurrency guard — see useDepositFlow's deposit() for the reasoning: the
    // button's disabled state lands a render late, and a second in-flight call
    // would send a second withdrawal.
    if (WITHDRAW_BUSY_STEPS.has(state.step)) return;

    // Use-case preflight: pure decision about whether the flow may proceed
    const preflight = preflightGuard({
      address: address ?? undefined,
      publicClient,
      vaultAddress: VAULT_ADDRESS,
    });
    if (!preflight.ok) {
      dispatchError(preflight.error);
      return;
    }

    const playerAddress = preflight.address;
    const rpc = preflight.publicClient;

    const amount = parseUnits(amountStr, USDC_DECIMALS);

    dispatch({ type: 'WITHDRAW' } as WithdrawEvent);

    let txHash: `0x${string}` | undefined;
    try {
      txHash = await writeContractAsync({
        address: VAULT_ADDRESS,
        abi: vaultAbi,
        functionName: 'withdraw',
        args: [amount],
        chainId: CHAIN_ID,
      });

      dispatch({ type: 'TX_SUBMITTED', txHash } as WithdrawEvent);
      // Bounded (RECEIPT_WAIT_TIMEOUT_MS): a dropped tx must not pin the flow.
      const receipt = await rpc.waitForTransactionReceipt({
        hash: txHash,
        timeout: RECEIPT_WAIT_TIMEOUT_MS,
      });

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
      dispatch({ type: 'TX_CONFIRMED', confirmedAmount } as WithdrawEvent);

      // Analytics: fire `withdraw_confirmed` after receipt is successfully obtained.
      trackEvent('withdraw_confirmed', {
        amount: Number(Number(amountStr).toFixed(2)),
      });

      // Apply optimistic cache updates from event data
      applyOptimisticUpdate(playerAddress, confirmedAmount);

      // Schedule delayed invalidation to reconcile with fresh RPC data
      scheduleDelayedInvalidation(playerAddress);
    } catch (err: unknown) {
      // A receipt-wait timeout after the tx left the wallet: it may still
      // confirm, so a retry would double-pay. Stay in 'confirming' — pending,
      // verifiable on-chain, and no retry — instead of 'error', whose CTA
      // offers "Reintentar". The machine already holds the hash (TX_SUBMITTED).
      if (isReceiptWaitTimeout(err) && txHash !== undefined) {
        return;
      }
      const msg = parseWithdrawError(err);
      dispatchError(msg);
    }
  };

  const reset = () => {
    // Clear any pending delayed invalidation timers
    for (const timer of pendingTimers.current) {
      clearTimeout(timer);
    }
    pendingTimers.current = [];
    dispatch({ type: 'RESET' } as WithdrawEvent);
  };

  const isBusy = state.step === 'withdrawing' || state.step === 'confirming';

  return { ...state, withdraw, reset, isBusy };
}
