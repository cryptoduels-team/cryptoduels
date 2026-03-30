'use client';

import { useState, useCallback } from 'react';
import { useWriteContract, useReadContract, useAccount, usePublicClient } from 'wagmi';
import { parseUnits, erc20Abi, type Hash } from 'viem';
import { vaultAbi } from '@/contracts/vault-abi';
import { USDC_ADDRESS, VAULT_ADDRESS, USDC_DECIMALS, CHAIN_ID } from '@/contracts/addresses';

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
 * @security ALWAYS exact approval. NEVER MaxUint256.
 * @security Re-fetches allowance immediately before writeContractAsync to avoid stale cache.
 * @security Checks wallet USDC balance before approve to avoid wasted gas.
 */
export function useDepositFlow() {
  const { address } = useAccount();
  const publicClient = usePublicClient();
  const { writeContractAsync } = useWriteContract();

  const [state, setState] = useState<DepositFlowState>({
    step: 'idle',
    error: null,
    approveTxHash: undefined,
    depositTxHash: undefined,
  });

  // Current allowance — live read, auto-refreshes
  const { data: currentAllowance, refetch: refetchAllowance } = useReadContract({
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

  // USDC wallet balance for pre-flight check
  const { data: usdcBalance } = useReadContract({
    address: USDC_ADDRESS,
    abi: erc20Abi,
    functionName: 'balanceOf',
    args: address ? [address] : undefined,
    chainId: CHAIN_ID,
    query: { enabled: !!USDC_ADDRESS && !!address },
  });

  const deposit = useCallback(
    async (amountStr: string) => {
      if (!address || !publicClient) return;

      const amount = parseUnits(amountStr, USDC_DECIMALS);

      // Pre-flight: balance check
      if (usdcBalance !== undefined && amount > (usdcBalance as bigint)) {
        setState((s) => ({ ...s, step: 'error', error: 'Saldo USDC insuficiente' }));
        return;
      }

      setState({
        step: 'checking',
        error: null,
        approveTxHash: undefined,
        depositTxHash: undefined,
      });

      try {
        // Re-fetch allowance right before acting (avoid stale cache)
        const { data: freshAllowance } = await refetchAllowance();
        const needsApprove =
          freshAllowance === undefined || (freshAllowance as bigint) < amount;

        if (needsApprove) {
          // Step 1: Approve exact amount — NEVER MaxUint256
          setState((s) => ({ ...s, step: 'approving' }));
          const approveTxHash = await writeContractAsync({
            address: USDC_ADDRESS,
            abi: erc20Abi,
            functionName: 'approve',
            args: [VAULT_ADDRESS, amount],
            chainId: CHAIN_ID,
          });
          setState((s) => ({ ...s, step: 'approve-confirming', approveTxHash }));
          await publicClient.waitForTransactionReceipt({ hash: approveTxHash });
        }

        // Step 2: Deposit into vault
        setState((s) => ({ ...s, step: 'depositing' }));
        const depositTxHash = await writeContractAsync({
          address: VAULT_ADDRESS,
          abi: vaultAbi,
          functionName: 'deposit',
          args: [amount],
          chainId: CHAIN_ID,
        });
        setState((s) => ({ ...s, step: 'deposit-confirming', depositTxHash }));
        await publicClient.waitForTransactionReceipt({ hash: depositTxHash });

        setState((s) => ({ ...s, step: 'done' }));
      } catch (err: unknown) {
        const msg = parseWriteError(err);
        setState((s) => ({ ...s, step: 'error', error: msg }));
      }
    },
    [address, publicClient, usdcBalance, refetchAllowance, writeContractAsync],
  );

  const reset = useCallback(() => {
    setState({
      step: 'idle',
      error: null,
      approveTxHash: undefined,
      depositTxHash: undefined,
    });
  }, []);

  return {
    ...state,
    deposit,
    reset,
    isBusy: BUSY_STEPS.has(state.step),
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
      return 'Transaccion cancelada por el usuario';
    }
    if (err.message.includes('reverted')) {
      const match = err.message.match(/reason:\s*(.+?)(?:\n|$)/);
      return match ? `Contrato rechazo: ${match[1]}` : 'Transaccion revertida';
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
