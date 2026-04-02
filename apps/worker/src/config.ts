/**
 * Environment configuration — validated at startup.
 * Missing required vars cause immediate process.exit(1).
 */

function required(name: string): string {
  const value = process.env[name];
  if (!value) {
    console.error(
      JSON.stringify({
        action: 'config:missing_env',
        variable: name,
        timestamp: new Date().toISOString(),
      }),
    );
    process.exit(1);
  }
  return value;
}

function optional(name: string, fallback: string): string {
  return process.env[name] ?? fallback;
}

/**
 * Frozen config object — all fields are immutable after startup.
 *
 * SECURITY: `operatorPrivateKey` is intentionally stored here for access by
 * `operator/clients.ts` only. It MUST NEVER be passed to logger, error
 * messages, health endpoints, or any serialization path.
 */
export const config = Object.freeze({
  port: Number(optional('PORT', '8080')),
  chainId: Number(optional('CHAIN_ID', '202601')),

  roninRpcUrl: required('RONIN_RPC_URL'),
  roninWsUrl: optional('RONIN_WS_URL', ''),
  roninWsApiKey: optional('RONIN_WS_API_KEY', ''),

  operatorPrivateKey: required('OPERATOR_PRIVATE_KEY') as `0x${string}`,

  vaultAddress: required('VAULT_ADDRESS') as `0x${string}`,
  usdcAddress: required('USDC_ADDRESS') as `0x${string}`,
  vrfAddress: required('VRF_ADDRESS') as `0x${string}`,

  /** Comma-separated list of domains allowed for SIWE authentication */
  siweDomains: Object.freeze(optional(
    'SIWE_DOMAINS',
    optional('SIWE_DOMAIN', 'cryptoduels.gg'),
  ).split(',').map((d) => d.trim()).filter(Boolean)),
  nodeEnv: optional('NODE_ENV', 'development'),

  /** Allowed origins for WebSocket upgrade */
  allowedOrigins: Object.freeze(optional(
    'ALLOWED_ORIGINS',
    'https://cryptoduels.gg,https://www.cryptoduels.gg,http://localhost:3000',
  ).split(',').map((o) => o.trim()).filter(Boolean)),

  /** Graceful shutdown drain time in seconds */
  drainingSeconds: Number(optional('DRAINING_SECONDS', '30')),

  /**
   * Redis URL — optional. When set, enables Redis-backed matchmaking, checkpoint
   * persistence, player mutex, and pub/sub coordination for multi-instance deploys.
   * When empty, all state stays in-process memory (single-instance mode).
   * Railway injects this automatically when a Redis plugin is added.
   */
  redisUrl: optional('REDIS_URL', ''),

  // --- Bot configuration ---
  /** Enable transparent bot opponent for testnet */
  botEnabled: optional('BOT_ENABLED', 'false') === 'true',
  /** Bot wallet private key (testnet only) */
  botPrivateKey: optional('BOT_PRIVATE_KEY', '') as `0x${string}` | '',
  /** Bot wallet address (derived from private key at startup if not set) */
  botAddress: optional('BOT_ADDRESS', '') as `0x${string}` | '',
  /** Delay in ms before bot joins the queue after a real player */
  botMatchDelayMs: Number(optional('BOT_MATCH_DELAY_MS', '5000')),

  /** Testnet VRF coordinator address — worker calls fulfillPending() after createDuel */
  testnetVrfAddress: optional('TESTNET_VRF_ADDRESS', '') as `0x${string}` | '',

  // --- VRF timeout monitor ---
  /** VRF timeout in milliseconds — duels older than this are considered stale (default: 5 min) */
  vrfTimeoutMs: Number(optional('VRF_TIMEOUT_MS', '300000')),
  /** Interval between VRF timeout checks in milliseconds (default: 1 min) */
  vrfCheckIntervalMs: Number(optional('VRF_CHECK_INTERVAL_MS', '60000')),
});

export type Config = typeof config;
