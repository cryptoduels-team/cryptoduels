/**
 * viem client factory for Ronin / Saigon.
 *
 * Creates a publicClient (reads + event subscription) and a walletClient
 * (operator transactions) from environment config.
 */

import type { Effect } from 'effect';
import {
  type Chain,
  createPublicClient,
  createWalletClient,
  http,
  type PublicClient,
  parseGwei,
  type WalletClient,
  webSocket,
} from 'viem';
import { nonceManager, type PrivateKeyAccount, privateKeyToAccount } from 'viem/accounts';
import type { Config } from '../config.js';
import { wrapWithResilience } from '../infra/effect-rpc-layer.js';
import { logger } from '../logger.js';
import {
  type OperatorDeterministicRevertError,
  type OperatorTimeoutError,
  type OperatorTransientRpcError,
  sendOperatorTransaction as sendOperatorTransactionFromSeam,
} from './effect-operator-resilience.js';

/** Ronin mainnet chain definition */
const ronin: Chain = {
  id: 2020,
  name: 'Ronin',
  nativeCurrency: { name: 'RON', symbol: 'RON', decimals: 18 },
  rpcUrls: {
    default: { http: ['https://api.roninchain.com/rpc'] },
  },
  fees: { defaultPriorityFee: parseGwei('20') }, // HARD floor — below = dropped (post-L2 confirmed)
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
  fees: { defaultPriorityFee: parseGwei('20') }, // HARD floor — below = dropped
  blockExplorers: {
    default: { name: 'Saigon Explorer', url: 'https://saigon-app.roninchain.com' },
  },
  testnet: true,
};

/** Local Hardhat chain definition (E2E integration only) */
const hardhat: Chain = {
  id: 31337,
  name: 'Hardhat',
  nativeCurrency: { name: 'ETH', symbol: 'ETH', decimals: 18 },
  rpcUrls: {
    default: { http: ['http://localhost:8545'] },
  },
  testnet: true,
};

/**
 * Map a configured chainId to the matching viem `Chain` definition.
 *
 * Exhaustive — throws on unsupported chainId. The previous mapping used a
 * binary `=== 2020 ? ronin : saigon` which silently coerced any unknown
 * chainId into Saigon (engram #1722, spec-03 layer 19). When the
 * integration stack ran on Hardhat (id=31337) the walletClient signed
 * transactions with chainId 202601 and Hardhat's EIP-155 check rejected
 * them. A loud throw surfaces misconfiguration immediately instead of
 * masking it as a runtime "invalid chainId" tx failure.
 */
function selectChain(chainId: number): Chain {
  if (chainId === 2020) return ronin;
  if (chainId === 202601) return saigon;
  if (chainId === 31337) return hardhat;
  throw new Error(`Unsupported chainId: ${chainId}`);
}

export interface Clients {
  readonly publicClient: PublicClient;
  readonly walletClient: WalletClient;
  readonly operatorAccount: PrivateKeyAccount;
  readonly chain: Chain;
  /** WebSocket public client for event subscriptions (null if no WS URL configured) */
  readonly wsPublicClient: PublicClient | null;
}

export function createClients(cfg: Config): Clients {
  const chain = selectChain(cfg.chainId);
  const operatorAccount = privateKeyToAccount(cfg.operatorPrivateKey, { nonceManager });

  // Stryker disable next-line CallExpression equivalent: logging-only — no behavioral change
  logger.info('operator:account', { address: operatorAccount.address });

  // pollingInterval controls how often waitForTransactionReceipt re-queries the
  // RPC. Ronin's deployed L2 block time is 2s (the 100-200ms figure is a
  // marketing target, not the live cadence), so viem's 4000ms default adds up to
  // ~4s of receipt-detection latency per duel tx. 1000ms (~block_time/2) cuts
  // that to ~1s without over-polling the rate-limited RPC (100 req/s; 1 req/s
  // per in-flight tx). See operator-wallet-management § 17.
  const rawPublicClient = createPublicClient({
    chain,
    transport: http(cfg.roninRpcUrl, { timeout: 10_000 }),
    pollingInterval: 1_000,
  });

  // Wrap with circuit breaker + retry for transient RPC failures
  const publicClient = wrapWithResilience(rawPublicClient);

  // @security This walletClient is the operator's signing authority: the only
  // EOA permitted to call createDuel/resolve on the Vault, which move escrow and
  // prize funds. The key comes from cfg.operatorPrivateKey (env, never logged).
  // Volume caps and key-rotation are enforced at the tx-send layer
  // (operator-wallet-management § 10-11), not in this factory.
  const walletClient = createWalletClient({
    chain,
    account: operatorAccount,
    transport: http(cfg.roninRpcUrl, { timeout: 15_000 }),
  });

  // WebSocket client for real-time event subscription
  let wsPublicClient: PublicClient | null = null;
  if (cfg.roninWsUrl?.startsWith('wss://')) {
    // viem webSocket transport doesn't support custom headers directly.
    // For Ronin mainnet, embed the API key as a query param; on Saigon testnet
    // no auth is required.
    let wsUrl = cfg.roninWsUrl;
    if (cfg.roninWsApiKey) {
      const separator = wsUrl.includes('?') ? '&' : '?';
      wsUrl = `${wsUrl}${separator}apiKey=${encodeURIComponent(cfg.roninWsApiKey)}`;
    }
    // viem infers a narrower client type for the webSocket transport; the `as
    // PublicClient` widens it to fit the `PublicClient | null` field. Safe — we
    // only consume the shared PublicClient read/subscription surface.
    wsPublicClient = createPublicClient({
      chain,
      transport: webSocket(wsUrl),
    }) as PublicClient;
  }

  return { publicClient, walletClient, operatorAccount, chain, wsPublicClient };
}

/**
 * Send an operator transaction routed through the effect-operator-resilience seam.
 *
 * Delegates to the seam's sendOperatorTransaction which composes retry +
 * timeout + error classification.
 *
 * @module clients (F3 — B1)
 */
export function sendOperatorTransaction(
  sendEffect: Effect.Effect<`0x${string}`, unknown>,
  method: string,
): Effect.Effect<
  `0x${string}`,
  OperatorTransientRpcError | OperatorDeterministicRevertError | OperatorTimeoutError | unknown
> {
  return sendOperatorTransactionFromSeam(sendEffect, method);
}
