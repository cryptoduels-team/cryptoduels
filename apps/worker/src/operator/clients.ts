/**
 * viem client factory for Ronin / Saigon.
 *
 * Creates a publicClient (reads + event subscription) and a walletClient
 * (operator transactions) from environment config.
 */

import {
  createPublicClient,
  createWalletClient,
  http,
  webSocket,
  type PublicClient,
  type WalletClient,
  type Chain,
} from 'viem';
import { privateKeyToAccount, type PrivateKeyAccount } from 'viem/accounts';
import type { Config } from '../config.js';
import { logger } from '../logger.js';
import { wrapWithResilience } from '../infra/resilient-rpc.js';

/** Ronin mainnet chain definition */
const ronin: Chain = {
  id: 2020,
  name: 'Ronin',
  nativeCurrency: { name: 'RON', symbol: 'RON', decimals: 18 },
  rpcUrls: {
    default: { http: ['https://api.roninchain.com/rpc'] },
  },
  blockExplorers: {
    default: { name: 'Ronin Explorer', url: 'https://app.roninchain.com' },
  },
};

/** Saigon testnet chain definition */
const saigon: Chain = {
  id: 202601,
  name: 'Saigon Testnet',
  nativeCurrency: { name: 'RON', symbol: 'RON', decimals: 18 },
  rpcUrls: {
    default: { http: ['https://saigon-testnet.roninchain.com/rpc'] },
  },
  blockExplorers: {
    default: { name: 'Saigon Explorer', url: 'https://saigon-app.roninchain.com' },
  },
  testnet: true,
};

export interface Clients {
  readonly publicClient: PublicClient;
  readonly walletClient: WalletClient;
  readonly operatorAccount: PrivateKeyAccount;
  readonly chain: Chain;
  /** WebSocket public client for event subscriptions (null if no WS URL configured) */
  readonly wsPublicClient: PublicClient | null;
}

export function createClients(cfg: Config): Clients {
  const chain = cfg.chainId === 2020 ? ronin : saigon;
  const operatorAccount = privateKeyToAccount(cfg.operatorPrivateKey);

  logger.info('operator:account', { address: operatorAccount.address });

  const rawPublicClient = createPublicClient({
    chain,
    transport: http(cfg.roninRpcUrl, { timeout: 10_000 }),
  });

  // Wrap with circuit breaker + retry for transient RPC failures
  const publicClient = wrapWithResilience(rawPublicClient);

  const walletClient = createWalletClient({
    chain,
    account: operatorAccount,
    transport: http(cfg.roninRpcUrl, { timeout: 15_000 }),
  });

  // WebSocket client for real-time event subscription
  let wsPublicClient: PublicClient | null = null;
  if (cfg.roninWsUrl && cfg.roninWsUrl.startsWith('wss://')) {
    // viem webSocket transport doesn't support custom headers directly.
    // For Ronin mainnet, the API key is passed via the URL or a custom WebSocket implementation.
    // On Saigon testnet, no auth is required.
    wsPublicClient = createPublicClient({
      chain,
      transport: webSocket(cfg.roninWsUrl),
    }) as PublicClient;
  }

  return { publicClient, walletClient, operatorAccount, chain, wsPublicClient };
}
