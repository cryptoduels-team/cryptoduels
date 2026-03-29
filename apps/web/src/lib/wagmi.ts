/**
 * Wagmi configuration for CryptoDuels.
 *
 * Uses @sky-mavis/tanto-widget getDefaultConfig which pre-configures
 * Ronin + Saigon chains, Ronin Wallet connector, and optional Waypoint/WalletConnect.
 *
 * @security Pin wagmi@^2 — tanto-widget requires v2. Do NOT upgrade to v3.
 */
import { getDefaultConfig } from '@sky-mavis/tanto-widget';
import { ronin, saigon } from 'viem/chains';
import { CHAIN_ID } from '@/contracts/addresses';

const waypointClientId = process.env.NEXT_PUBLIC_WAYPOINT_CLIENT_ID ?? '';
const wcProjectId = process.env.NEXT_PUBLIC_WC_PROJECT_ID ?? '';

export const wagmiConfig = getDefaultConfig({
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
