'use client';

import { useCallback, useState } from 'react';
import { usePublicClient, useWriteContract } from 'wagmi';
import { CHAIN_ID, VAULT_ADDRESS } from '@/contracts/addresses';
import { useWallet } from '@/wallet/context/WalletContext';
import { parseIntentError } from './errors';
import { VAULT_INTENT_WRITE_FRAGMENTS } from './vault-abi';

// ── Types ──────────────────────────────────────────────────────────────────

export interface CancelIntentResult {
  /** Whether the cancellation is in progress. */
  isPending: boolean;
  /** Human-readable error, or null. */
  error: string | null;
  /**
   * Cancel the player's own open intent.
   *
   * Only the intent owner may call `cancelDuelIntent`; only while the intent
   * is still open. If the intent has already expired or been cancelled, the
   * call reverts with `IntentNotOpen`.
   *
   * The refund is the full entry amount — the chain returns 100% of the
   * locked balance to the player on cancel/expire.
   */
  cancel: (intentId: bigint) => Promise<void>;
}

/**
 * Hook to cancel an open duel intent.
 *
 * The caller must verify that the intent belongs to the connected player
 * (via `useOpenIntent`'s `readDuelIntent`) before calling `cancel()`.
 */
export function useCancelIntent(): CancelIntentResult {
  const { address } = useWallet();
  const publicClient = usePublicClient({ chainId: CHAIN_ID });
  const { writeContractAsync } = useWriteContract();

  const [isPending, setIsPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const cancel = useCallback(
    async (intentId: bigint) => {
      if (!address || !VAULT_ADDRESS || !publicClient) {
        setError('Billetera no conectada o RPC no disponible.');
        return;
      }

      if (isPending) return;
      setIsPending(true);
      setError(null);

      try {
        // Request user signature.
        const txHash = await writeContractAsync({
          address: VAULT_ADDRESS,
          abi: VAULT_INTENT_WRITE_FRAGMENTS,
          functionName: 'cancelDuelIntent',
          args: [intentId],
          chainId: CHAIN_ID,
        });

        // Wait for confirmation.
        await publicClient.waitForTransactionReceipt({ hash: txHash });
      } catch (err) {
        setError(parseIntentError(err));
      } finally {
        setIsPending(false);
      }
    },
    [address, isPending, publicClient, writeContractAsync],
  );

  return { isPending, error, cancel };
}
