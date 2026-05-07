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
import { defineChain, http } from 'viem';
import { ronin, saigon } from 'viem/chains';
import { createConfig } from 'wagmi';
import { injected } from 'wagmi/connectors';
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

/**
 * Hardhat local chain definition for F2-P0 integration tests.
 * Activated when NEXT_PUBLIC_CHAIN_ID === '31337'. The injected wallet
 * provider (window.ethereum mock) signs transactions; no Tanto Widget.
 */
const hardhatLocal = defineChain({
  id: 31337,
  name: 'Hardhat Local',
  nativeCurrency: { name: 'ETH', symbol: 'ETH', decimals: 18 },
  rpcUrls: {
    default: {
      http: [process.env.NEXT_PUBLIC_RPC_URL ?? 'http://localhost:8545'],
    },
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
let _config: ReturnType<typeof getDefaultConfig> | ReturnType<typeof createConfig> | null = null;

/**
 * Discriminator for E2E integration mode. Activated by:
 *   1. `NEXT_PUBLIC_CHAIN_ID === '31337'` (env-driven, primary), OR
 *   2. `window.__CRYPTODUELS_INTEGRATION__ === true` (test-injected fallback,
 *      used when env vars don't propagate cleanly through dev wrappers)
 *
 * Either signal triggers the wagmi `injected()` connector path that lets a
 * test-supplied `window.ethereum` mock sign transactions.
 */
export const IS_INTEGRATION =
  CHAIN_ID === 31337 ||
  (typeof window !== 'undefined' &&
    (window as { __CRYPTODUELS_INTEGRATION__?: boolean }).__CRYPTODUELS_INTEGRATION__ === true);

function createIntegrationConfig() {
  return createConfig({
    chains: [hardhatLocal],
    connectors: [injected()],
    transports: { [hardhatLocal.id]: http() },
  });
}

function createWagmiConfig() {
  if (IS_INTEGRATION) {
    return createIntegrationConfig();
  }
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
