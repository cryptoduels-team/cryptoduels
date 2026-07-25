'use client';

import type { TierConfig } from '@cryptoduels/shared/src/constants/tiers';
import { TIERS } from '@cryptoduels/shared/src/constants/tiers';
import { useReadContracts } from 'wagmi';
import { CHAIN_ID, VAULT_ADDRESS } from '@/contracts/addresses';
import { vaultAbi } from '@/contracts/vault-abi';
import { useErrorLogger } from '@/wallet/lib/error-logger';

/**
 * Reads the `active` flag for each duel tier from the CryptoDuelsVault contract
 * using a single multicall (useReadContracts).
 *
 * Fail-open design:
 *  - While loading, on error, or when VAULT_ADDRESS is empty (mock/dev) → returns
 *    an empty Set so the UI blocks nothing. Only populated on resolved data.
 *
 * Refreshes every 30 seconds so the lobby reflects operator tier changes without
 * requiring a page reload.
 */
export function useActiveTiers(): {
  inactiveTierIds: ReadonlySet<number>;
  isLoading: boolean;
  error: Error | null;
} {
  const contracts = TIERS.map((t: TierConfig) => ({
    address: VAULT_ADDRESS,
    abi: vaultAbi,
    functionName: 'tiers' as const,
    args: [t.id] as [number],
    chainId: CHAIN_ID,
  }));

  const { data, isLoading, error } = useReadContracts({
    contracts,
    allowFailure: false,
    query: {
      enabled: !!VAULT_ADDRESS,
      refetchInterval: 30_000,
    },
  });

  // Fail-open is intentional, but a money-gating UI flying blind on a sustained
  // RPC failure must leave a trace — surface the error once per identity change.
  useErrorLogger(error as Error | null, '[useActiveTiers] tier active-flag read failed');

  // Cast: vaultAbi.tiers outputs [amount: bigint, feeBps: number, active: boolean]
  const resolved = data as readonly (readonly [bigint, number, boolean])[] | undefined;

  // Fail-open: no data yet (loading, error, or disabled) → block nothing
  if (!resolved) {
    return {
      inactiveTierIds: new Set<number>(),
      isLoading,
      error: error as Error | null,
    };
  }

  const inactiveTierIds = new Set<number>();
  for (let i = 0; i < TIERS.length; i++) {
    const tuple = resolved[i];
    if (tuple && tuple[2] === false) {
      inactiveTierIds.add(TIERS[i].id);
    }
  }

  return {
    inactiveTierIds,
    isLoading,
    error: error as Error | null,
  };
}
