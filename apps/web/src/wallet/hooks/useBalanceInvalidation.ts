'use client';

/**
 * useBalanceInvalidation — watches for Deposited/Withdrawn events on the Vault
 * and automatically invalidates the balance query cache, so the UI reflects
 * on-chain state without manual refetching.
 *
 * cs-12: Uses useWatchContractEvent from wagmi to subscribe to Vault events.
 * When a Deposited or Withdrawn event is detected for the current user, it
 * invalidates the corresponding useReadContract({ functionName: 'balances' })
 * query via invalidateContractRead from the lib.
 *
 * @security The hook verifies event.args.player matches the connected address
 * before invalidating, preventing cross-player cache poisoning.
 */

import { useQueryClient } from '@tanstack/react-query';
import { useAccount, useWatchContractEvent } from 'wagmi';
import { VAULT_ADDRESS } from '@/contracts/addresses';
import { vaultAbi } from '@/contracts/vault-abi';
import { invalidateContractRead } from '@/wallet/lib/invalidate-contract';

const VAULT = VAULT_ADDRESS as `0x${string}`;

export function useBalanceInvalidation(): void {
  const { address, isConnected } = useAccount();
  const queryClient = useQueryClient();

  const enabled = isConnected && !!address;

  // Watch for Deposited events — invalidate balance after deposit
  useWatchContractEvent({
    address: VAULT,
    abi: vaultAbi,
    eventName: 'Deposited',
    enabled,
    onLogs(logs) {
      for (const log of logs) {
        if (log.args.player === address) {
          invalidateContractRead(queryClient, {
            address: VAULT,
            abi: vaultAbi,
            functionName: 'balances',
            args: [address],
          });
          return; // One invalidation per batch is enough
        }
      }
    },
  });

  // Watch for Withdrawn events — invalidate balance after withdrawal
  useWatchContractEvent({
    address: VAULT,
    abi: vaultAbi,
    eventName: 'Withdrawn',
    enabled,
    onLogs(logs) {
      for (const log of logs) {
        if (log.args.player === address) {
          invalidateContractRead(queryClient, {
            address: VAULT,
            abi: vaultAbi,
            functionName: 'balances',
            args: [address],
          });
          return;
        }
      }
    },
  });
}
