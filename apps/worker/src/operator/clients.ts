/**
 * viem client factory for Ronin / Saigon.
 *
 * Creates a publicClient (reads + event subscription) and a walletClient
 * (operator transactions) from environment config.
 *
 * RPC fallback: primary RPC URL plus optional fallback endpoints parsed from
 * RONIN_RPC_FALLBACK_URLS (comma-separated, e.g. `https://rpc1,https://rpc2`).
 * Uses viem's `fallback()` transport so a failed RPC is tried in order.
 */

import {
  type Chain,
  createPublicClient,
  createWalletClient,
  fallback,
  http,
  type PublicClient,
  parseGwei,
  publicActions,
  type WalletClient,
  webSocket,
} from 'viem';
import { nonceManager, type PrivateKeyAccount, privateKeyToAccount } from 'viem/accounts';
import type { Config } from '../config.js';
import type { ReaperWriter } from '../duels/duel-reaper-attempts.js';
import { wrapWithResilience } from '../infra/effect-rpc-layer.js';
import { logger } from '../logger.js';

export { sendOperatorTransaction } from './effect-operator-resilience.js';

/**
 * Start periodic chain-id drift detection. Returns a stop handle.
 *
 * Only fires `onDrift` once per drift episode; resets when the chain
 * returns to the expected value.
 *
 * @internal Composition-root use only (bootstrap.ts)
 */
export function startChainIdWatch(
  publicClient: Pick<Clients['publicClient'], 'getChainId'>,
  expectedChainId: number,
  opts: { intervalMs: number; onDrift: (actual: number) => void },
): { stop(): void } {
  let driftReported = false;

  const interval = setInterval(() => {
    publicClient
      .getChainId()
      .then((actual) => {
        if (actual !== expectedChainId) {
          if (!driftReported) {
            driftReported = true;
            opts.onDrift(actual);
          }
        } else {
          driftReported = false;
        }
      })
      .catch((err) => {
        // Stryker disable next-line CallExpression: logging-only arm, covered by
        // the spy test (mutation-coverage-1 L66 killer); muting loses a warn line.
        logger.warn('rpc:chain_watch_error', {
          error: err instanceof Error ? err.message : String(err),
        });
      });
  }, opts.intervalMs);
  // Stryker disable next-line CallExpression: process-lifecycle plumbing (the
  // watcher must not keep the event loop alive); absence shows up as a hung
  // docker shutdown, not as a test delta.
  interval.unref();

  return { stop: () => clearInterval(interval) };
}

/** Parse a comma-separated list of RPC URLs into an array. Returns empty array when unset. */
export function parseRpcUrls(raw: string): string[] {
  return raw
    .split(',')
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

/**
 * Worker-side boot validation for RONIN_RPC_FALLBACK_URLS (KG residual — CI
 * cannot read the dashboard value that broke the web tree in JD-W-1806).
 * Returns { valid, invalid }; invalid entries carry their reason for the
 * canonical boot line. Malformed entries never reach viem, but the primary
 * still boots: degraded beats fatal (opposite of the optional web env).
 */
export function validateRpcFallbackUrls(raw: string): {
  valid: string[];
  invalid: { url: string; host: string; reason: string }[];
} {
  const valid: string[] = [];
  const invalid: { url: string; host: string; reason: string }[] = [];
  // invalid entries keep the host (never the credential/path — JD-B-001) and
  // a TYPED reason the boot line prints verbatim (JD-A-201: re-parsing a
  // formatted string misreported userinfo as "unparseable").
  const pushInvalid = (host: string, reason: string) =>
    invalid.push({
      url: `https://${host || '<no-host>'}`, // host-only (JD-A-203)
      host: host || '<no-host>',
      reason,
    });
  for (const rawEntry of raw === undefined || raw === null ? [] : String(raw).split(',')) {
    const url = rawEntry.trim();
    if (url.length === 0) continue;
    try {
      const parsed = new URL(url);
      // URL() accepts ftp:/js:/data: + userinfo (JD-A-1806-03, leak guard).
      if (parsed.username || parsed.password) {
        // host-only even on the exported surface (JD-A-203).
        pushInvalid(parsed.host, 'credentials in URL userinfo');
        continue;
      }
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        valid.push(url);
        continue;
      }
      pushInvalid(parsed.host, `scheme '${parsed.protocol}' — http(s) required`);
    } catch {
      pushInvalid('', 'not a parseable URL');
    }
  }
  return { valid, invalid };
}

/**
 * Ordered, de-duplicated RPC endpoints: the primary URL always comes first so
 * configuring fallbacks never silently drops it.
 */
export function buildRpcUrls(primary: string, fallbacksRaw: string): string[] {
  const seen = new Set<string>();
  const urls: string[] = [];
  for (const url of [primary, ...parseRpcUrls(fallbacksRaw)]) {
    const trimmed = url.trim();
    if (trimmed.length === 0 || seen.has(trimmed)) continue;
    seen.add(trimmed);
    urls.push(trimmed);
  }
  return urls;
}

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

/** Default post-L2 polling interval: Ronin OP Stack block time is 100-200ms.
 * 250ms polls every ~1 block. Made configurable via RONIN_POLLING_INTERVAL_MS. */
export const DEFAULT_POLLING_INTERVAL_MS = 250;

/**
 * Polling interval for the public client: explicit config wins, else the 250ms default.
 *
 * The `??` fallback is unreachable: env-schema.ts applies `.default(250)` via
 * `intFieldMin({ fallback: 250, min: 50 })`, so `raw.RONIN_POLLING_INTERVAL_MS`
 * is always a number. The guard is preserved for defensive completeness.
 */
export function resolvePollingIntervalMs(cfg: Pick<Config, 'roninPollingIntervalMs'>): number {
  return cfg.roninPollingIntervalMs ?? DEFAULT_POLLING_INTERVAL_MS;
}

/**
 * Append apiKey as a query parameter to a WS URL. viem's webSocket transport
 * does not support custom headers; the industry standard for WS RPC auth
 * is query params (Alchemy / QuickNode / Infura).
 */
export function buildWsUrl(wsUrl: string, apiKey: string): string {
  if (!apiKey) return wsUrl;
  const separator = wsUrl.includes('?') ? '&' : '?';
  return `${wsUrl}${separator}apiKey=${encodeURIComponent(apiKey)}`;
}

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
  // RPC. Post-L2 Ronin OP Stack block time is 100-200ms. 250ms polls every
  // ~1 block, keeping receipt-detection latency under ~250ms without over-
  // polling the rate-limited RPC (100 req/s). See operator-wallet-management § 17.
  const rpcFallbackValidation = validateRpcFallbackUrls(cfg.roninRpcFallbackUrls ?? '');
  const rpcUrls = buildRpcUrls(cfg.roninRpcUrl, rpcFallbackValidation.valid.join(','));
  // Canonical boot line (JD-A2-003): EFFECTIVE post-dedupe list (JD-B-003),
  // host-only (JD-B-001: providers embed API keys in the path).
  const describeEndpoint = (url: string): string => {
    try {
      return new URL(url).host;
    } catch {
      return '<unparseable>';
    }
  };
  const droppedInvalid = rpcFallbackValidation.invalid.map(
    (entry) => `${entry.host} (${entry.reason})`,
  );
  const endpointsPayload = {
    primary: describeEndpoint(cfg.roninRpcUrl),
    fallbackCount: Math.max(rpcUrls.length - 1, 0),
    fallbacks: rpcUrls.slice(1).map(describeEndpoint),
    ws: cfg.roninWsUrl
      ? cfg.roninWsUrl.startsWith('wss://')
        ? cfg.roninWsApiKey
          ? 'wss'
          : 'wss-no-key'
        : 'dropped-invalid'
      : 'off',
    ...(droppedInvalid.length > 0 && { droppedInvalid }),
  };
  if (droppedInvalid.length > 0) {
    logger.warn('rpc:endpoints', endpointsPayload);
  } else {
    logger.info('rpc:endpoints', endpointsPayload);
  }
  // Only viem transport SHAPE (fallback vs single http) is chosen here; it is
  // not observable without coupling to viem internals. Behavior is pinned by
  // the resilience suite. Scope: these two lines only (Stryker restore below).
  // Stryker disable ConditionalExpression EqualityOperator: transport SHAPE only
  // (fallback vs single http) — unobservable without coupling to viem internals;
  // behavior is pinned by the resilience suite. Scoped by the paired restore.
  const transport =
    rpcUrls.length > 1
      ? fallback(rpcUrls.map((url) => http(url, { timeout: 10_000 })))
      : http(cfg.roninRpcUrl, { timeout: 10_000 });
  // Stryker restore ConditionalExpression EqualityOperator

  const rawPublicClient = createPublicClient({
    chain,
    transport,
    pollingInterval: resolvePollingIntervalMs(cfg),
  });

  // Wrap with circuit breaker + retry for transient RPC failures
  const publicClient = wrapWithResilience(rawPublicClient);

  // @security This walletClient is the operator's signing authority: the only
  // EOA permitted to call createDuel/resolve on the Vault, which move escrow and
  // prize funds. The key comes from cfg.operatorPrivateKey (env, never logged).
  // Volume caps and key-rotation are enforced at the tx-send layer
  // (operator-wallet-management § 10-11), not in this factory.
  // Stryker disable ConditionalExpression EqualityOperator: wallet mirror of
  // the unobservable transport shape choice (see public transport above).
  const walletTransport =
    rpcUrls.length > 1
      ? fallback(rpcUrls.map((url) => http(url, { timeout: 15_000 })))
      : http(cfg.roninRpcUrl, { timeout: 15_000 });
  // Stryker restore ConditionalExpression EqualityOperator

  const walletClient = createWalletClient({
    chain,
    account: operatorAccount,
    transport: walletTransport,
  });

  // WebSocket client for real-time event subscription
  // viem's webSocket transport does not support custom headers.
  // Industry standard for WebSocket RPC auth: query param (Alchemy/QuickNode/Infura).
  let wsPublicClient: PublicClient | null = null;
  if (cfg.roninWsUrl?.startsWith('wss://')) {
    // Stryker disable next-line LogicalOperator: buildWsUrl receives the key or
    // ''; the URL it returns is only observable at a live WS handshake, which
    // this factory does not perform (lazy connect). buildWsUrl branches are
    // pinned in its dedicated tests.
    const wsUrl = buildWsUrl(cfg.roninWsUrl, cfg.roninWsApiKey ?? '');
    /**
     * viem infers a narrower client type for the webSocket transport. The `as
     * PublicClient` widening is safe: we only consume the shared PublicClient
     * read/subscription surface (same as the http-based publicClient).
     */
    wsPublicClient = createPublicClient({
      chain,
      transport: webSocket(wsUrl),
    }) as PublicClient;
  }

  return { publicClient, walletClient, operatorAccount, chain, wsPublicClient };
}

/**
 * Fail-fast chain verification: the RPC must actually serve the configured
 * chain before the operator signs anything. A misconfigured RONIN_RPC_URL
 * (wrong network after a provider swap) otherwise surfaces only at the first
 * transaction as a confusing EIP-155 error — with escrow funds in play.
 * Throws ChainIdMismatchError; bootstrap exits on it.
 *
 * @internal Composition-root use only (bootstrap.ts)
 */
/**
 * Build the chain client the duel reaper needs.
 *
 * The reaper refunds, so it needs a client that can write; it also reads, which a
 * wallet client alone cannot. One client with both halves avoids the class of bug
 * that lived in production: the reaper was handed a read-only publicClient and
 * every expiry attempt ended in "a read-only client cannot refund a duel". The
 * ReaperWriter return type makes that wiring mistake a build failure.
 */
export type ReaperChainClient = PublicClient & ReaperWriter;

export function createReaperChainClient(walletClient: WalletClient): ReaperChainClient {
  // publicActions is a builder applied to the client, not a function called with
  // it. The cast goes through unknown because viem's two client types differ in
  // account variance; the narrow return type is the guard.
  const withReads = walletClient.extend(publicActions);
  // Compile-time guard: this is the assertion that would have caught the
  // production bug. A client without writeContract cannot be assigned here.
  const canRefund: ReaperWriter = withReads;
  void canRefund;
  return withReads as unknown as ReaperChainClient;
}

export class ChainIdMismatchError extends Error {
  constructor(
    public readonly expected: number,
    public readonly actual: number,
  ) {
    super(
      `RPC serves chainId ${actual}, expected ${expected}. ` +
        'RONIN_RPC_URL points to the wrong network — refusing to start the operator.',
    );
    this.name = 'ChainIdMismatchError';
  }
}

export async function verifyChainId(
  publicClient: Pick<Clients['publicClient'], 'getChainId'>,
  expectedChainId: number,
): Promise<void> {
  const actual = await publicClient.getChainId();
  if (actual !== expectedChainId) {
    throw new ChainIdMismatchError(expectedChainId, actual);
  }
}
