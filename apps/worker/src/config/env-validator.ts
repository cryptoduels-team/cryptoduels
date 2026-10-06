/**
 * Environment configuration — validated at startup using Zod.
 *
 * The Zod schema is defined in env-schema.ts and mirrors the exact validation
 * rules of the hand-rolled validators (required, optional, validatePrivateKey,
 * validateAddress, optionalInt, optionalPositiveInt) so behaviour is preserved
 * verbatim.
 *
 * STARTUP AUDITS are kept at module level (run after config is built), exactly
 * as before.
 */

import type { z } from 'zod';
import { OriginValidator } from '../auth/origin-validator.js';
import { logger } from '../logger.js';
import { resolveBotEnabled } from '../matchmaking/bot-network-gate.js';
import { envSchema, parseSafeInt } from './env-schema.js';

// ---------------------------------------------------------------------------
// Re-export parseSafeInt for callers that need per-var access
// ---------------------------------------------------------------------------

export { parseSafeInt };

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Read a required env var. Logs the variable name and exits if missing.
 * Whitespace and surrounding quotes are stripped (Railway deploys can add these).
 */
export function required(name: string): string {
  const raw = process.env[name];
  if (!raw) {
    logger.error('config:missing_env', { variable: name });
    process.exit(1);
  }
  return raw.trim().replace(/^['"]|['"]$/g, '');
}

/** Read an optional env var with a string fallback. */
export function optional(name: string, fallback: string): string {
  const raw = process.env[name];
  if (raw === undefined) return fallback;
  return raw.trim().replace(/^['"]|['"]$/g, '');
}

// ---------------------------------------------------------------------------
// Validators
// ---------------------------------------------------------------------------

const PRIVATE_KEY_RE = /^0x[0-9a-fA-F]{64}$/;

/**
 * Validate that a private key matches 0x + 64 hex chars.
 * Logs detailed diagnostics and exits on mismatch.
 */
export function validatePrivateKey(name: string, value: string): `0x${string}` {
  if (PRIVATE_KEY_RE.test(value)) return value as `0x${string}`;

  logger.error('config:invalid_private_key', {
    variable: name,
    length: value.length,
    startsWithOx: value.startsWith('0x'),
    hasWhitespace: /\s/.test(value),
  });
  process.exit(1);
}

const ADDRESS_RE = /^0x[0-9a-fA-F]{40}$/;

/**
 * Validate that a value matches 0x + 40 hex chars (Ethereum address).
 */
export function validateAddress(value: string, name: string): `0x${string}` {
  if (ADDRESS_RE.test(value)) return value as `0x${string}`;

  logger.error('config:invalid_address', { variable: name });
  process.exit(1);
}

/**
 * Read an optional env var and parse it as a safe integer.
 * Falls back to the provided default. Logs and exits if the value is present
 * but not a valid safe integer.
 */
export function optionalInt(name: string, fallback: number): number {
  const raw = process.env[name];
  if (raw === undefined) return fallback;
  const cleaned = raw.trim().replace(/^['"]|['"]$/g, '');
  if (cleaned === '') return fallback;
  return parseSafeInt(cleaned);
}

/**
 * Read an optional env var and parse it as a strictly positive safe integer
 * (>= 1). Refuses 0, negative numbers, NaN, and empty strings — values that
 * would silently brick the running service (e.g. cap=0 → reject every
 * connection).
 */
export function optionalPositiveInt(name: string, fallback: number): number {
  const raw = process.env[name];
  if (raw === undefined) return fallback;
  const cleaned = raw.trim().replace(/^['"]|['"]$/g, '');
  if (cleaned === '') return fallback;
  const n = parseSafeInt(cleaned);
  if (n < 1) {
    logger.error('config:invalid_positive_int', { variable: name, value: cleaned });
    process.exit(1);
  }
  return n;
}

// ---------------------------------------------------------------------------
// Config object — frozen after construction
// ---------------------------------------------------------------------------

/**
 * Parse environment variables against the Zod schema and build the config object.
 * All validation is done by the Zod schema; helpers above remain for callers
 * that need per-var access (e.g., startup audits that read raw env).
 */
function buildConfig() {
  // Validate required fields exist in process.env before Zod parsing.
  // This mirrors the original required() calls but at module level so
  // Zod doesn't silently default them.
  for (const name of [
    'RONIN_RPC_URL',
    'OPERATOR_PRIVATE_KEY',
    'VAULT_ADDRESS',
    'USDC_ADDRESS',
    'VRF_ADDRESS',
  ]) {
    if (process.env[name] === undefined) {
      logger.error('config:missing_env', { variable: name });
      process.exit(1);
    }
  }

  let raw: z.infer<typeof envSchema>;
  try {
    raw = envSchema.parse(process.env);
  } catch (err) {
    logger.error('config:validation_failed', {
      errors: (err as Error).message,
    });
    process.exit(1);
  }

  return Object.freeze({
    port: raw.PORT,
    chainId: raw.CHAIN_ID,

    roninRpcUrl: raw.RONIN_RPC_URL,
    /** Comma-separated RPC fallback URLs (e.g. `https://rpc2,https://rpc3`). Primary is always RONIN_RPC_URL. */
    roninRpcFallbackUrls: raw.RONIN_RPC_FALLBACK_URLS,
    roninWsUrl: raw.RONIN_WS_URL,
    roninWsApiKey: raw.RONIN_WS_API_KEY,

    operatorPrivateKey: validatePrivateKey(
      'OPERATOR_PRIVATE_KEY',
      required('OPERATOR_PRIVATE_KEY'),
    ),

    vaultAddress: validateAddress(required('VAULT_ADDRESS'), 'VAULT_ADDRESS'),
    usdcAddress: validateAddress(required('USDC_ADDRESS'), 'USDC_ADDRESS'),
    vrfAddress: validateAddress(required('VRF_ADDRESS'), 'VRF_ADDRESS'),

    /** Comma-separated list of domains allowed for SIWE authentication (supports *.suffix patterns) */
    siweDomains: OriginValidator.fromEnv(
      optional('SIWE_DOMAINS', optional('SIWE_DOMAIN', 'cryptoduels.gg,*.vercel.app')),
    ),
    /** Integration debugging flag. When true AND nodeEnv !== production, logs
     * per-check auth failure details (engram #1707). Ignored in production.
     * Default false. Set only in .env.integration.
     */
    siweVerboseAuthLog: raw.SIWE_VERBOSE_AUTH_LOG === 'true',
    /** Waypoint Client ID from Developer Console. Undefined = Waypoint auth disabled. */
    waypointClientId: raw.WAYPOINT_CLIENT_ID || undefined,
    nodeEnv: raw.NODE_ENV,

    /** Allowed origins for WebSocket upgrade (supports *.suffix patterns for Vercel previews) */
    allowedOrigins: OriginValidator.fromEnv(
      optional(
        'ALLOWED_ORIGINS',
        'https://cryptoduels.gg,https://www.cryptoduels.gg,https://*.vercel.app,http://localhost:3000',
      ),
    ),

    /** Graceful shutdown drain time in seconds */
    drainingSeconds: raw.DRAINING_SECONDS,

    /** Max wait time in queue before timeout (default: 60s) */
    maxQueueWaitMs: raw.MAX_QUEUE_WAIT_MS,

    /** Redis URL -- optional; enables Redis-backed matchmaking, checkpoint, mutex, pub/sub */
    redisUrl: raw.REDIS_URL,

    // --- Bot configuration ---
    /** Bot opponent for testnet — gated by resolveBotEnabled (always false on mainnet) */
    botEnabled: resolveBotEnabled(raw.BOT_ENABLED === 'true', raw.CHAIN_ID),
    /** Bot wallet private key (testnet only) */
    botPrivateKey:
      raw.BOT_PRIVATE_KEY === ''
        ? ('' as const)
        : validatePrivateKey('BOT_PRIVATE_KEY', raw.BOT_PRIVATE_KEY),
    /** Bot wallet address (derived from private key at startup if not set) */
    botAddress:
      raw.BOT_ADDRESS === '' ? ('' as const) : validateAddress(raw.BOT_ADDRESS, 'BOT_ADDRESS'),
    /** Delay in ms before bot joins the queue after a real player */
    botMatchDelayMs: raw.BOT_MATCH_DELAY_MS,

    /** Testnet VRF coordinator address -- worker calls fulfillPending() after createDuel */
    testnetVrfAddress:
      raw.TESTNET_VRF_ADDRESS === ''
        ? ('' as const)
        : validateAddress(raw.TESTNET_VRF_ADDRESS, 'TESTNET_VRF_ADDRESS'),

    /**
     * Require explicit opt-in to auto-fulfill VRF pending requests via a
     * QA/local coordinator that has fulfillPending() (default false -- fail-closed).
     * The canonical VRF coordinators (mainnet and Saigon) do NOT have
     * fulfillPending(); they resolve duels through on-chain async VRF.
     */
    vrfAutoFulfillQa: raw.VRF_AUTO_FULFILL_QA === 'true',
    /**
     * Feature flag: use XState v5 machine for VRF request lifecycle.
     * Increment 1 -- machine is standalone; production flows (creator,
     * reaper, pendingVrf) are NOT wired yet (default false).
     */
    vrfUseXstate: raw.VRF_USE_XSTATE === 'true',

    // --- VRF timeout monitor ---
    /**
     * Block number where the Vault proxy was deployed. Used as the starting
     * checkpoint on first run so the event listener replays from deploy, not
     * from current head. Set to 0 to start from current block (backwards compat).
     */
    vaultDeployBlock: raw.VAULT_DEPLOY_BLOCK,

    /** VRF timeout in milliseconds -- duels older than this are considered stale (default: 5 min) */
    vrfTimeoutMs: raw.VRF_TIMEOUT_MS,
    /** Interval between VRF timeout checks in milliseconds (default: 1 min) */
    vrfCheckIntervalMs: raw.VRF_CHECK_INTERVAL_MS,

    // Polling interval for the public client (default: 250ms).
    roninPollingIntervalMs: raw.RONIN_POLLING_INTERVAL_MS,

    /**
     * Polling interval for the on-chain event listener HTTP fallback (default: 2000ms).
     * Ronin L2 block cadence: ~2s. At 2000ms a sustained fallback is ~65k/day
     * (budget: 140k/day). Prior 250ms was ~8 polls/block — budget risk.
     */
    eventsPollIntervalMs: raw.EVENTS_POLL_INTERVAL_MS,

    // --- Duel Reaper -- zombie duel cleanup ---
    /** Interval between reaper scans in milliseconds (default: 30s) */
    reaperIntervalMs: raw.REAPER_INTERVAL_MS,
    /** Timeout for instant games (CoinFlip, Dice, HigherLower) in milliseconds (default: 90s) */
    reaperInstantTimeoutMs: raw.REAPER_INSTANT_TIMEOUT_MS,
    /** Timeout for skill games (Chess, Pong) in milliseconds (default: 150s) */
    reaperSkillTimeoutMs: raw.REAPER_SKILL_TIMEOUT_MS,
    /** Emergency timeout in blocks -- must match contract `emergencyTimeoutBlocks` storage (default: 300 = 10 min @ 2s/block Saigon, admin-tunable via setEmergencyTimeoutBlocks) */
    reaperEmergencyTimeoutBlocks: raw.REAPER_EMERGENCY_TIMEOUT_BLOCKS,
    /** VRF callback timeout in blocks — instant games with a filled VRF hash that never got fulfilled (default: 20 ≈ 40s @ 2s/block). Saigon callbacks normally land in 1-3 blocks; this is an emergency escape, not the happy path. */
    reaperVrfTimeoutBlocks: raw.REAPER_VRF_TIMEOUT_BLOCKS,

    // --- Chess game configuration ---
    /** When true, reads X-Forwarded-For from upstream proxies for IP-based
     * rate limiting — only if the immediate TCP peer is in TRUSTED_PROXY_CIDRS.
     * Emits a structured warn when false + deployment env var detected.
     */
    trustProxy: raw.TRUST_PROXY === 'true',

    /**
     * Trusted-proxy CIDR ranges consumed by `extractClientIp` to decide whether
     * the immediate TCP peer's XFF can be trusted. Empty by default.
     */
    trustedProxyCidrs: Object.freeze(
      raw.TRUSTED_PROXY_CIDRS.split(',')
        .map((entry) => entry.trim())
        .filter((entry) => entry.length > 0),
    ) as readonly string[],

    /** Max concurrent WebSocket connections from a single client IP. Must be >= 1 */
    maxConnectionsPerIp: raw.MAX_CONNECTIONS_PER_IP,

    /** Time limit per player in milliseconds (default: 1 min bullet) */
    chessTimeLimitMs: raw.CHESS_TIME_LIMIT_MS,
    /** Maximum concurrent chess games (default: 100) */
    chessMaxConcurrentGames: raw.CHESS_MAX_CONCURRENT_GAMES,
    /** Minimum bot move delay in milliseconds */
    chessBotDelayMinMs: raw.CHESS_BOT_DELAY_MIN_MS,
    /** Maximum bot move delay in milliseconds */
    chessBotDelayMaxMs: raw.CHESS_BOT_DELAY_MAX_MS,
    /** Grace period for disconnected players before forfeit (default: 60s) */
    chessDisconnectGraceMs: raw.CHESS_DISCONNECT_GRACE_MS,

    // --- VRF fee estimator ---
    /** Min gasPrice gwei for VRF coordinator acceptance (default: 21, Ronin post-L2 minimum) */
    vrfEstimatorGasPriceFloorGwei: raw.VRF_ESTIMATOR_GAS_PRICE_FLOOR_GWEI,
    /** Buffer on estimated VRF fee in basis points (default: 15000 = 150%) */
    vrfEstimatorBufferBps: raw.VRF_ESTIMATOR_BUFFER_BPS,
    /** Callback gas limit for VRF estimate call (default: 500000) */
    vrfCallbackGasLimit: raw.VRF_CALLBACK_GAS_LIMIT,

    /**
     * WS request-id replay window in milliseconds.
     * Controls the dedup window for requestId-based idempotency.
     * Default 300000 (5 min), minimum 1000 (1 s).
     */
    wsRequestIdReplayWindowMs: raw.WS_REQUEST_ID_REPLAY_WINDOW_MS,
  });
}

export const config = buildConfig() as Omit<
  ReturnType<typeof buildConfig>,
  'roninPollingIntervalMs'
> & {
  /** Polling interval for the public client (default: 250ms). */
  readonly roninPollingIntervalMs?: number;
};

export type Config = typeof config;

// ---------------------------------------------------------------------------
// Startup audits
// ---------------------------------------------------------------------------

/**
 * Startup audit -- if BOT_ENABLED=true reached a non-allowlisted network (mainnet
 * 2020, or any chain outside the testnet allowlist), the gate overrides it to
 * false to protect real funds and real players. Emit a prominent structured warn
 * so operators see the misconfiguration in boot logs. `chainId` is a discrete
 * field so the offending network is always identifiable, whatever it is.
 */
if (optional('BOT_ENABLED', 'false') === 'true' && !config.botEnabled) {
  logger.warn('bot:disabled_by_network_gate', {
    action: 'bot:disabled_by_network_gate',
    chainId: config.chainId,
    reason: 'bot is testnet-QA-only',
  });
}

/**
 * Operational warning -- TRUST_PROXY=true without any CIDR in TRUSTED_PROXY_CIDRS
 * is a misconfiguration: the helper safely falls back to `socket.remoteAddress`
 * but the operator clearly intended to trust XFF. Logging this at startup
 * surfaces the gap before traffic arrives, mirroring the `bot:disabled_by_network_gate`
 * audit pattern above. No behaviour change -- the WARN is the contract.
 */
if (config.trustProxy && config.trustedProxyCidrs.length === 0) {
  logger.warn('ws:trust_proxy_no_cidrs_configured', {
    hint: 'Set TRUSTED_PROXY_CIDRS=<csv> (e.g. 10.0.0.0/8,127.0.0.1/32) or unset TRUST_PROXY.',
  });
}

/**
 * Operator footgun -- `0.0.0.0/0` or `::/0` in the trusted-proxy allowlist trusts
 * every IP on the public internet, which means any attacker can pick the
 * rate-limit key by forging X-Forwarded-For. Loud startup WARN so misconfig is
 * visible before traffic arrives. The helper itself does not block these
 * entries (they may be intentional for closed test networks), but in
 * production the operator needs to know.
 */
{
  const zeroCidrs = config.trustedProxyCidrs.filter((c) => c === '0.0.0.0/0' || c === '::/0');
  if (zeroCidrs.length > 0) {
    logger.warn('ws:trust_proxy_zero_cidr', {
      cidrs: zeroCidrs,
      hint: 'TRUSTED_PROXY_CIDRS includes 0.0.0.0/0 or ::/0 -- every IP on the internet is treated as a trusted proxy, allowing XFF spoofing. Restrict to your real proxy ranges.',
    });
  }
}

/**
 * Operational warning -- if `SIWE_VERBOSE_AUTH_LOG=true` reaches production
 * somehow (env injection, misconfig, accidental copy of `.env.integration`),
 * the `SiweVerifier` already refuses to emit verbose details because of its
 * `nodeEnv !== 'production'` guard. This audit log makes that refusal visible
 * at startup so operators see the misconfig in the boot logs and can fix the
 * upstream env before a real incident. Cheap defense-in-depth, no behaviour change
 * (defaults to false, so the production happy path is silent).
 */
if (config.nodeEnv === 'production' && config.siweVerboseAuthLog) {
  logger.warn('config:siwe_verbose_in_prod_ignored', {
    reason: 'flag_ignored_in_production',
  });
}

/**
 * Operational warning -- `TESTNET_VRF_ADDRESS` in production is a footgun: the
 * canonical Saigon coordinator has no `fulfillPending()`, so any operator who
 * copied a testnet `.env` into prod would previously leave every VRF duel stuck
 * in `pending` (no winner, no prize). The fail-closed QA flag
 * (`vrfAutoFulfillQa`, default false) already prevents the broken call,
 * but the worker should say so at startup instead of silently skipping it.
 * Mirrors the `bot:disabled_by_network_gate` and `config:siwe_verbose_in_prod_ignored`
 * audit pattern -- the WARN is the contract, no behaviour change.
 */
if (config.testnetVrfAddress) {
  logger.warn('config:testnet_vrf_address_set', {
    action: 'config:testnet_vrf_address_set',
    reason: 'testnetVrfAddress configured',
    autoFulfill: config.vrfAutoFulfillQa,
    hint: config.vrfAutoFulfillQa
      ? 'VRF_AUTO_FULFILL_QA=true -- fulfillPending() will run after createDuel.'
      : 'VRF_AUTO_FULFILL_QA=false (default) -- fulfillPending() is disabled. On-chain async VRF resolves duels.',
  });
}
