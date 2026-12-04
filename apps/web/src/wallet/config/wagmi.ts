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
import { defineChain, type EIP1193Provider, fallback, http } from 'viem';
import { ronin, saigon } from 'viem/chains';
import { createConfig, createStorage, noopStorage } from 'wagmi';
import { injected } from 'wagmi/connectors';
import { CHAIN_ID } from '@/contracts/addresses';
import { IS_INTEGRATION } from '@/wallet/config/is-integration';
import { resolveRedirectUrl } from './redirect-url';

// IS_INTEGRATION is re-exported for consumer convenience. The discriminator
// itself lives in the lightweight ../is-integration module so tests can
// re-import it without the heavy wagmi/viem graph (engram #1755).
export { IS_INTEGRATION };

/**
 * Fiat on-ramp address prefix required by Ronin Pay.
 *
 * Ronin's fiat on-ramp (Pay gateway) expects wallet addresses
 * prefixed with `ronin:` (e.g. `ronin:0xdef...123`).
 * This constant is used by the deposit flow to build the on-ramp
 * redirect URL.
 *
 * @see https://docs.roninchain.com/ronin-wallet/fiat-on-ramp
 */
export const RONIN_FIAT_ONRAMP_ADDRESS_PREFIX = 'ronin:';

/**
 * Default redirect URL for keyless wallet flows.
 *
 * Must match the URI registered in the Ronin Developer Console
 * under Wallet & Authentication → Redirect URIs; `resolveRedirectUrl()` holds
 * the precedence rules. Consumed as `appMetadata.appUrl` below.
 */
export const REDIRECT_URL = resolveRedirectUrl(
  typeof window !== 'undefined' ? window.location.origin : undefined,
);

/**
 * Saigon testnet with multicall3 disabled and Flashblocks preconfirmations.
 *
 * The preconfirmationTime makes viem's clients default their block tag to
 * 'pending' for reads — Ronin's sequencer emits partial blocks every ~250ms
 * (docs.roninchain.com/developers/network/flashblocks), so players see their
 * deposit/join state sub-second instead of waiting ~2s for a full block.
 * Receipt waits (waitForTransactionReceipt for settlement) still resolve on
 * the canonical block; only reads get faster.
 *
 * Kept OFF by prudence even though the contract now RESPONDS on Saigon
 * (aggregate3 probed 200 on 2026-12-01; the Feb 2026 post-OP-Stack outage the
 * comment below documented is over). Re-enabling multicall changes the wire
 * shape of every batched read and its error modes — do it deliberately, with
 * the read suites green against the real chain, not as a drive-by.
 */
const saigonNoMulticall = defineChain({
  ...saigon,
  experimental_preconfirmationTime: 250,
  contracts: {
    ...saigon.contracts,
    multicall3: undefined,
  },
});

/**
 * Ronin mainnet with Flashblocks preconfirmations.
 *
 * Verified live 2026-12-04: the public RPC resolves the 'pending' block tag
 * against the sequencer's partial blocks (median cadence 296ms measured over
 * 25 samples). experimental_preconfirmationTime makes reads default to
 * 'pending' so deposit/join state renders sub-second; settlement receipt
 * waits still resolve on the canonical block. (R12, rea-research.)
 */
const roninPreconf = defineChain({
  ...ronin,
  experimental_preconfirmationTime: 250,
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
let _config: ReturnType<typeof getDefaultConfig> | ReturnType<typeof createConfig> | undefined;

function createIntegrationConfig() {
  // Single-source provider mode for E2E integration tests — the test injects
  // exactly one provider on `window.ethereum`, so the options are the ones that
  // keep wagmi from fighting that assumption:
  // 1) `multiInjectedProviderDiscovery: false` — MIPD would create a duplicate
  //    connector and trigger a disconnect cycle on reconciliation (debugged
  //    2026-05-07).
  // 2) `injected({ target: () => ({ ..., provider: window.ethereum }) })` —
  //    points wagmi at the test provider; the object target sets a
  //    deterministic connector id the bridge connects by.
  // 3) `shimDisconnect: false` — the storage flag races the React commit cycle
  //    in Playwright (connected → disconnected flip right after a successful
  //    connect); the test provider supports `eth_accounts` deterministically.
  const sharedOptions = {
    connectors: [
      injected({
        shimDisconnect: false,
        target: () => {
          // SSR-safe: undefined when there is no window — the connector treats
          // that as "no target yet" and re-evaluates on the client; throwing
          // here would surface as a server-render error in Next dev.
          if (typeof window === 'undefined') return undefined;
          const provider = (window as { ethereum?: unknown }).ethereum as
            | EIP1193Provider
            | undefined;
          if (!provider) return undefined;
          return {
            id: 'cryptoduelsTestProvider',
            name: 'CryptoDuels Test',
            provider,
          };
        },
      }),
    ],
    multiInjectedProviderDiscovery: false as const,
    // @security Engram #1615: persisting connection state to localStorage
    // caused a reconcile-disconnect cycle when reconnect found a stale
    // cross-run connection. Without persistence every test starts clean; safe
    // in integration mode — tests always re-connect explicitly.
    storage: createStorage({ storage: noopStorage }),
  };

  // Per-chain literal branches so the wagmi `transports` Record type narrows
  // (TS requires a transport entry for every chain id literal); the Saigon E2E
  // reuses the production `saigonNoMulticall` chain definition.
  switch (process.env.NEXT_PUBLIC_CHAIN_ID) {
    case '31337':
      return createConfig({
        ...sharedOptions,
        chains: [hardhatLocal],
        transports: { [hardhatLocal.id]: http() },
      });
    case '202601':
      // @security Use the explicit NEXT_PUBLIC_RPC_URL (the integration runner
      // sets it to the public Ronin RPC). viem's `saigon` chain default points
      // to the Skymavis API gateway which is SUNSET — calling http() without an
      // arg falls back to that gateway and returns sporadic "block not found"
      // for in-flight blocks, breaking eth_call reads from the wallet UI.
      return createConfig({
        ...sharedOptions,
        chains: [saigonNoMulticall],
        transports: {
          [saigonNoMulticall.id]: http(
            process.env.NEXT_PUBLIC_RPC_URL ?? 'https://saigon-testnet.roninchain.com/rpc',
          ),
        },
      });
    default:
      throw new Error(
        `Unsupported integration chain id: ${process.env.NEXT_PUBLIC_CHAIN_ID}. ` +
          `Expected '31337' (hardhat) or '202601' (saigon).`,
      );
  }
}

function createWagmiConfig() {
  if (IS_INTEGRATION) {
    return createIntegrationConfig();
  }
  // @security Post-Skynet sunset: explicit transports are MANDATORY.
  // getDefaultConfig falls back to chain.rpcUrls.default which points to
  // Skynet (sunset) — omitting transports breaks all on-chain reads silently.
  // Defaults are the current official public Ronin RPCs (docs/product/RONIN.md,
  // deploy-ronin skill) so a missing env var NEVER falls back to the sunset
  // Skynet endpoint. The env var overrides the default when present.
  const roninRpc = process.env.NEXT_PUBLIC_RONIN_RPC_URL ?? 'https://api.roninchain.com/rpc';
  const saigonRpc =
    process.env.NEXT_PUBLIC_SAIGON_RPC_URL ?? 'https://saigon-testnet.roninchain.com/rpc';
  // Fallback endpoints (docs/product/RONIN.md): the single public Saigon
  // endpoint had no second option on 400s/skewed reads — viem fallback()
  // tries the primary first and moves on (worker-side env convention).
  const saigonFallbacks = (process.env.NEXT_PUBLIC_SAIGON_RPC_FALLBACK_URLS ?? '')
    .split(',')
    .map((url) => url.trim())
    .filter((url) => {
      if (url.length === 0) return false;
      // Fail-soft (JD-W-1806): this env is OPTIONAL — a typo used to throw at
      // config build and take down every route behind the wallet boundary.
      // Drop + warn: the primary and the valid siblings survive.
      try {
        const parsed = new URL(url);
        // JD-A-1806-03: new URL() accepts ftp:/javascript:/data: schemes that
        // would fail opaquely at request time — only http(s) is an RPC endpoint.
        if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
          console.warn(
            `[env] NEXT_PUBLIC_SAIGON_RPC_FALLBACK_URLS: dropping non-http(s) endpoint ${url}`,
          );
          return false;
        }
        return true;
      } catch {
        console.warn(
          `[env] NEXT_PUBLIC_SAIGON_RPC_FALLBACK_URLS: dropping malformed endpoint ${url}`,
        );
        return false;
      }
    });
  const saigonTransport =
    saigonFallbacks.length > 0
      ? fallback([http(saigonRpc), ...saigonFallbacks.map((url) => http(url))])
      : http(saigonRpc);
  // Known limitation (R1-L2, accepted): viem's fallback exposes onResponse only
  // on the INSTANTIATED transport, and wagmi instantiates factories internally —
  // there is no extension point without wrapping the transport ourselves. The
  // switch to a fallback endpoint is therefore not logged client-side; the
  // provider's own dashboards carry the per-endpoint failure signal. Revisit
  // only if a Saigon outage needs client-side attribution.

  return getDefaultConfig({
    appMetadata: {
      appName: 'CryptoDuels',
      appIcon: '/icon.svg',
      // Must match the redirect URI registered in Ronin Developer Console.
      appUrl: REDIRECT_URL,
    },
    transports: {
      [ronin.id]: http(roninRpc),
      [saigon.id]: saigonTransport,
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
    chains: [roninPreconf, saigonNoMulticall],
  });
}

export function getWagmiConfig() {
  if (!_config) {
    _config = createWagmiConfig();
  }
  return _config;
}
