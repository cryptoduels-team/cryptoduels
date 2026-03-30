'use client';

import { useState, useCallback } from 'react';
import { useWriteContract, useAccount, usePublicClient } from 'wagmi';
import { parseUnits, type Hash } from 'viem';
import { vaultAbi } from '@/contracts/vault-abi';
import { VAULT_ADDRESS, USDC_DECIMALS, CHAIN_ID } from '@/contracts/addresses';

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
}

/**
 * 1-step withdraw from Vault — no approval needed.
 *
 * @security withdraw() NEVER pauses (contract invariant).
 * Players can always exit, even during platform pause.
 */
export function useWithdrawFlow() {
  const { address } = useAccount();
  const publicClient = usePublicClient();
  const { writeContractAsync } = useWriteContract();

  const [state, setState] = useState<WithdrawFlowState>({
    step: 'idle',
    error: null,
    txHash: undefined,
  });

  const withdraw = useCallback(
    async (amountStr: string) => {
      if (!address || !publicClient) return;

      const amount = parseUnits(amountStr, USDC_DECIMALS);

      setState({ step: 'withdrawing', error: null, txHash: undefined });

      try {
        const txHash = await writeContractAsync({
          address: VAULT_ADDRESS,
          abi: vaultAbi,
          functionName: 'withdraw',
          args: [amount],
          chainId: CHAIN_ID,
        });

        setState({ step: 'confirming', error: null, txHash });
        await publicClient.waitForTransactionReceipt({ hash: txHash });

        setState({ step: 'done', error: null, txHash });
      } catch (err: unknown) {
        const msg = parseWithdrawError(err);
        setState((s) => ({ ...s, step: 'error', error: msg }));
      }
    },
    [address, publicClient, writeContractAsync],
  );

  const reset = useCallback(() => {
    setState({ step: 'idle', error: null, txHash: undefined });
  }, []);

  const isBusy = state.step === 'withdrawing' || state.step === 'confirming';

  return { ...state, withdraw, reset, isBusy };
}

function parseWithdrawError(err: unknown): string {
  if (err instanceof Error) {
    if (err.message.includes('User rejected') || err.message.includes('user rejected')) {
      return 'Transaccion cancelada por el usuario';
    }
    if (err.message.includes('InsufficientBalance')) {
      return 'Saldo insuficiente en el vault';
    }
    if (err.message.includes('insufficient funds')) {
      return 'RON insuficiente para gas';
    }
    if (err.message.includes('reverted')) {
      return 'Transaccion revertida por el contrato';
    }
  }
  return 'Error desconocido. Intenta nuevamente.';
}
