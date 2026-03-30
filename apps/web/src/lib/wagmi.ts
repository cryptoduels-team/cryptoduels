/**
 * Wagmi configuration for CryptoDuels.
 *
 * Uses @sky-mavis/tanto-widget getDefaultConfig which pre-configures
 * Ronin + Saigon chains, Ronin Wallet connector, and optional Waypoint/WalletConnect.
 *
 * @security Pin wagmi@^2 — tanto-widget requires v2. Do NOT upgrade to v3.
 *
 * This module is loaded ONLY on the client via dynamic import with { ssr: false }
 * in WalletShell.tsx. The getDefaultConfig call accesses browser APIs internally,
 * so it MUST NOT execute during SSR.
 */
import { getDefaultConfig } from '@sky-mavis/tanto-widget';
import { ronin, saigon } from 'viem/chains';
import { defineChain } from 'viem';
import { CHAIN_ID } from '@/contracts/addresses';

/**
 * Saigon testnet with multicall3 disabled.
 *
 * After the OP Stack migration (Feb 2026), Saigon's Multicall3 contract at the
 * standard address (0xcA11bde05977b3631167028862bE2a173976CA11) is not available.
 * Wagmi v2 uses multicall by default for batched reads — when the contract doesn't
 * exist, ALL readContract calls fail with "Failed to fetch".
 */
const saigonNoMulticall = defineChain({
  ...saigon,
  contracts: {
    ...saigon.contracts,
    multicall3: undefined,
  },
});

const waypointClientId = process.env.NEXT_PUBLIC_WAYPOINT_CLIENT_ID ?? '';
const wcProjectId = process.env.NEXT_PUBLIC_WC_PROJECT_ID ?? '';

/**
 * Lazy-initialized wagmi config. Ensures getDefaultConfig (which accesses
 * browser globals) only runs when first accessed on the client.
 *
 * This is a safety net — the primary SSR guard is { ssr: false } in
 * WalletShell.tsx's dynamic import. This prevents breakage if the module
 * is accidentally imported outside the dynamic boundary.
 */
let _config: ReturnType<typeof getDefaultConfig> | null = null;

function createWagmiConfig() {
  return getDefaultConfig({
    appMetadata: {
      appName: 'CryptoDuels',
      appIcon: '/icon.svg',
      appUrl: typeof window !== 'undefined' ? window.location.origin : 'https://cryptoduels.gg',
    },
    ...(waypointClientId
      ? {
          keylessWalletConfig: {
            chainId: CHAIN_ID,
            clientId: waypointClientId,
            waypointOrigin: 'https://waypoint.roninchain.com',
            enable: true,
          },
        }
      : {}),
    ...(wcProjectId
      ? {
          walletConnectConfig: {
            projectId: wcProjectId,
            enable: true,
          },
        }
      : {}),
    chains: [ronin, saigonNoMulticall],
  });
}

export function getWagmiConfig() {
  if (!_config) {
    _config = createWagmiConfig();
  }
  return _config;
}

/** @deprecated Use getWagmiConfig() for lazy initialization. Kept for backward compat. */
export const wagmiConfig = typeof window !== 'undefined'
  ? createWagmiConfig()
  : (null as unknown as ReturnType<typeof getDefaultConfig>);
