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
import { CHAIN_ID } from '@/contracts/addresses';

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
    chains: [ronin, saigon],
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
