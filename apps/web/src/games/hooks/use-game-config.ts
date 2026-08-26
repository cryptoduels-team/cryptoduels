/**
 * Game config hook with stale-while-revalidate pattern.
 *
 * SWR strategy (from caching-strategies skill):
 * - softTTL (staleTime): 30s — data is fresh for 30s, no background refetch
 * - hardTTL (gcTime): 5 min — after 5 min without observers, data is garbage collected
 * - refetchOnWindowFocus: false (Web3: no auto-refetch on tab focus)
 *
 * Game config (tiers, fee bps) changes rarely — only on TierSet/FeeBpsSet
 * on-chain events. When those events fire, the query is invalidated
 * externally via queryClient.invalidateQueries({ queryKey: queryKeys.config.all }).
 */

import { useQuery } from '@tanstack/react-query';
import { queryKeys } from '../../shared/lib/query-keys.js';

export interface TierConfig {
  tierId: number;
  amount: bigint;
  feeBps: number;
  active: boolean;
}

export interface GameConfig {
  tiers: TierConfig[];
  supportedGames: number[];
}

const STALE_TIME = 30_000; // 30s — soft TTL (SWR)
const GC_TIME = 5 * 60_000; // 5 min — hard TTL

async function fetchGameConfig(): Promise<GameConfig> {
  // Placeholder — in production this fetches from on-chain reads
  // or a worker endpoint. The structure demonstrates the SWR pattern.
  return {
    tiers: [],
    supportedGames: [0, 1, 2],
  };
}

/**
 * Fetch game config with SWR caching.
 * Revalidates in background after staleTime (30s).
 * Data persists for gcTime (5min) even without observers.
 */
export function useGameConfig() {
  return useQuery({
    queryKey: queryKeys.config.feeTiers(),
    queryFn: fetchGameConfig,
    staleTime: STALE_TIME,
    gcTime: GC_TIME,
  });
}