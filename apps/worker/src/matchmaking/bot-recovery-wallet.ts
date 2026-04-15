/**
 * Bot wallet client — creation and caching for on-chain recovery operations.
 */

import { createWalletClient, http, type WalletClient } from 'viem';
import { type PrivateKeyAccount, privateKeyToAccount } from 'viem/accounts';
import type { Config } from '../config.js';
import { logger } from '../logger.js';

// ── Chain definitions (duplicated to avoid circular imports) ────────

const SAIGON_CHAIN = {
  id: 202601,
  name: 'Saigon Testnet',
  nativeCurrency: { name: 'RON', symbol: 'RON', decimals: 18 },
  rpcUrls: { default: { http: ['https://saigon-testnet.roninchain.com/rpc'] } },
  testnet: true,
} as const;

const RONIN_CHAIN = {
  id: 2020,
  name: 'Ronin',
  nativeCurrency: { name: 'RON', symbol: 'RON', decimals: 18 },
  rpcUrls: { default: { http: ['https://api.roninchain.com/rpc'] } },
} as const;

// ── Cached bot wallet client (lazy-init from BOT_PRIVATE_KEY) ────────

let cachedBotWalletClient: WalletClient | null = null;
let cachedBotAccount: PrivateKeyAccount | null = null;

/** Reset wallet cache — exposed for testing */
export function resetBotWalletClient(): void {
  cachedBotWalletClient = null;
  cachedBotAccount = null;
}

/** Get or create the bot's WalletClient. Returns null if BOT_PRIVATE_KEY missing. */
export function getBotWalletClient(
  config: Pick<Config, 'botPrivateKey' | 'chainId' | 'roninRpcUrl'>,
): { client: WalletClient; account: PrivateKeyAccount } | null {
  if (cachedBotWalletClient && cachedBotAccount) {
    return { client: cachedBotWalletClient, account: cachedBotAccount };
  }

  if (!config.botPrivateKey) {
    return null;
  }

  try {
    const account = privateKeyToAccount(config.botPrivateKey as `0x${string}`);
    const chain = config.chainId === 2020 ? RONIN_CHAIN : SAIGON_CHAIN;
    const client = createWalletClient({
      chain,
      account,
      transport: http(config.roninRpcUrl, { timeout: 15_000 }),
    });

    cachedBotWalletClient = client;
    cachedBotAccount = account;

    logger.info('bot:wallet_client_created', {
      botAddress: account.address,
      chainId: config.chainId,
    });

    return { client, account };
  } catch (err) {
    logger.error('bot:wallet_client_failed', {
      error: err instanceof Error ? err.message : String(err),
    });
    return null;
  }
}
