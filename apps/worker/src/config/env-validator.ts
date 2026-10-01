/**
 * Environment configuration — validated at startup using Zod.
 *
 * The Zod schema mirrors the exact validation rules of the previous hand-rolled
 * validators (required, optional, validatePrivateKey, validateAddress, optionalInt,
 * optionalPositiveInt) so behavior is preserved verbatim.
 *
 * STARTUP AUDITS are kept at module level (run after config is built), exactly as before.
 */

import { z } from 'zod';
import { OriginValidator } from '../auth/origin-validator.js';
import { logger } from '../logger.js';
import { resolveBotEnabled } from '../matchmaking/bot-network-gate.js';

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

/**
 * Parse a cleaned env value as a safe integer.
 * Rejects NaN, non-integers, and values that lose precision (Number.isSafeInteger).
 * Returns the parsed integer or calls process.exit(1) with a structured error.
 */
export function parseSafeInt(value: string): number {
  const n = Number(value);
  if (!Number.isFinite(n) || !Number.isInteger(n) || !Number.isSafeInteger(n)) {
    logger.error('config:invalid_safe_int', { value });
    process.exit(1);
  }
  return n;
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
 * Falls back to the provided default. Logs and exits if the value is present but not a valid safe integer.
 */
export function optionalInt(name: string, fallback: number): number {
  const raw = process.env[name];
  if (raw === undefined) return fallback;
  const cleaned = raw.trim().replace(/^['"]|['"]$/g, '');
  if (cleaned === '') return fallback;
  return parseSafeInt(cleaned);
}

/**
 * Read an optional env var and parse it as a strictly positive safe integer (>= 1).
 * Refuses 0, negative numbers, NaN, and empty strings — values that would
 * silently brick the running service (e.g. cap=0 -> reject every connection).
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
// Zod 4 schema — mirrors all hand-rolled validators above
// ---------------------------------------------------------------------------

/** Strip quotes from a value that might be undefined (missing env var). */
const stripOptionalQuotes = z.coerce
  .string()
  .transform((s: string) => s.trim().replace(/^['"]|['"]$/g, ''));

/** Integer field: strip quotes, coerce to safe int, validate, apply default. */
const intField = (def: number): z.ZodType<number> =>
  z.coerce
    .string()
    .transform((s) => {
      const cleaned = s.trim().replace(/^['"]|['"]$/g, '');
      if (cleaned === '') return def;
      return parseSafeInt(cleaned);
    })
    .default(def);

/** Integer field with min constraint. */
const intFieldMin = (def: number, min: number): z.ZodType<number> =>
  z.coerce
    .string()
    .transform((s) => {
      const cleaned = s.trim().replace(/^['"]|['"]$/g, '');
      if (cleaned === '') return def;
      const n = parseSafeInt(cleaned);
      if (n < min) {
        throw Object.assign(new Error(`Expected int >= ${min}, got "${cleaned}"`), {
          issues: [{ code: 'too_small', minimum: min, type: 'integer', path: [] }],
        });
      }
      return n;
    })
    .default(def);

const envSchema = z.object({
  // Integer fields
  PORT: intField(8080),
  CHAIN_ID: intField(202601),

  // Required string fields (guaranteed present by pre-check)
  RONIN_RPC_URL: stripOptionalQuotes,
  /** Comma-separated RPC fallback URLs (e.g. `https://rpc2,https://rpc3`). Primary is always RONIN_RPC_URL. */
  RONIN_RPC_FALLBACK_URLS: stripOptionalQuotes.default(''),
  RONIN_WS_URL: stripOptionalQuotes.default(''),
  RONIN_WS_API_KEY: stripOptionalQuotes.default(''),

  // Operator wallet — validated by validatePrivateKey()
  OPERATOR_PRIVATE_KEY: stripOptionalQuotes,

  // Contract addresses — validated by validateAddress()
  VAULT_ADDRESS: stripOptionalQuotes,
  USDC_ADDRESS: stripOptionalQuotes,
  VRF_ADDRESS: stripOptionalQuotes,

  // SIWE
  SIWE_DOMAINS: stripOptionalQuotes.default('cryptoduels.gg,*.vercel.app'),
  SIWE_DOMAIN: stripOptionalQuotes.default(''),
  SIWE_VERBOSE_AUTH_LOG: stripOptionalQuotes.default('false'),
  WAYPOINT_CLIENT_ID: stripOptionalQuotes.optional(),
  NODE_ENV: stripOptionalQuotes.default('development'),

  // Origins
  ALLOWED_ORIGINS: stripOptionalQuotes.default(
    'https://cryptoduels.gg,https://www.cryptoduels.gg,https://*.vercel.app,http://localhost:3000',
  ),

  // Limits
  DRAINING_SECONDS: intField(30),
  MAX_QUEUE_WAIT_MS: intField(60_000),
  MAX_CONNECTIONS_PER_IP: intFieldMin(3, 1),

  // Redis
  REDIS_URL: stripOptionalQuotes.default(''),

  // Bot
  BOT_ENABLED: stripOptionalQuotes.default('false'),
  BOT_PRIVATE_KEY: stripOptionalQuotes.default(''),
  BOT_ADDRESS: stripOptionalQuotes.default(''),
  BOT_MATCH_DELAY_MS: intField(5000),

  // VRF
  TESTNET_VRF_ADDRESS: stripOptionalQuotes.default(''),
  VRF_AUTO_FULFILL_QA: stripOptionalQuotes.default('false'),

  // VRF timeout monitor
  VAULT_DEPLOY_BLOCK: intField(0),
  VRF_TIMEOUT_MS: intField(300000),
  VRF_CHECK_INTERVAL_MS: intField(60000),

  // RPC polling
  RONIN_POLLING_INTERVAL_MS: intFieldMin(250, 50),

  // Event listener
  EVENTS_POLL_INTERVAL_MS: intField(2000),

  // Duel Reaper
  REAPER_INTERVAL_MS: intField(30_000),
  REAPER_INSTANT_TIMEOUT_MS: intField(90_000),
  REAPER_SKILL_TIMEOUT_MS: intField(150_000),
  REAPER_EMERGENCY_TIMEOUT_BLOCKS: intField(300),
  REAPER_VRF_TIMEOUT_BLOCKS: intField(20),

  // Chess
  TRUST_PROXY: stripOptionalQuotes.default('false'),
  TRUSTED_PROXY_CIDRS: stripOptionalQuotes.default(''),
  CHESS_TIME_LIMIT_MS: intField(60_000),
  CHESS_MAX_CONCURRENT_GAMES: intField(100),
  CHESS_BOT_DELAY_MIN_MS: intField(300),
  CHESS_BOT_DELAY_MAX_MS: intField(800),
  CHESS_DISCONNECT_GRACE_MS: intField(60_000),

  // VRF fee estimator
  VRF_ESTIMATOR_GAS_PRICE_FLOOR_GWEI: intField(21),
  VRF_ESTIMATOR_BUFFER_BPS: intField(15_000),
  VRF_CALLBACK_GAS_LIMIT: intField(500_000),
});

// ---------------------------------------------------------------------------
// Config object — frozen after construction
// ---------------------------------------------------------------------------

/**
 * Parse environment variables against the Zod schema and build the config object.
 * All validation is done by the Zod schema; helpers above remain for callers that need
 * per-var access (e.g., startup audits that read raw env).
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
    /**
     * Integration debugging flag. When `true` AND `nodeEnv !== 'production'`, the
     * SIWE verifier logs per-check booleans on auth failure to expose which gate
     * rejected the message (engram #1707). In production the flag is IGNORED --
     * uniform `auth:failed` log is always preserved to defeat timing oracles.
     * Default `false`. Set to `true` only in `.env.integration`.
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

    /**
     * Redis URL -- optional. When set, enables Redis-backed matchmaking, checkpoint
     * persistence, player mutex, and pub/sub coordination for multi-instance deploys.
     * When empty, all state stays in-process memory (single-instance mode).
     * Railway injects this automatically when a Redis plugin is added.
     */
    redisUrl: raw.REDIS_URL,

    // --- Bot configuration ---
    /**
     * Enable transparent bot opponent for testnet.
     * Effective value is gated by resolveBotEnabled -- always false on mainnet
     * regardless of BOT_ENABLED env var. See matchmaking/bot-network-gate.ts.
     */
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
     * Active only when the WebSocket primary is down -- one poll per Ronin L2 block.
     *
     * Calibrated to the MEASURED block time: Ronin L2 produces a block every ~2s
     * (mainnet RPC sampled 2026-05-28; CryptoDuelsVault constants and
     * recover-stuck-duel.ts independently confirm ~2s on Saigon). The OP Stack
     * "100-200ms" figure was a migration proposal, never the production cadence.
     *
     * Polling faster than the block cadence only burns the shared HTTP RPC budget
     * (~140k req/day): at 2000ms a sustained fallback is ~65k/day; the prior 250ms
     * was ~8 polls/block (budget risk). Lower via EVENTS_POLL_INTERVAL_MS only if
     * ops want tighter fallback latency and have RPC headroom.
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
    /**
     * When `true`, the worker reads `X-Forwarded-For` from upstream proxies for
     * IP-based rate limiting -- but ONLY if the immediate TCP peer is listed in
     * `TRUSTED_PROXY_CIDRS`. When `false` (default), `socket.remoteAddress` is
     * used directly. The WsServer constructor emits a structured warn when this
     * is false and a deployment env var (RAILWAY_*, RENDER, FLY_APP_NAME, VERCEL,
     * etc.) is detected.
     */
    trustProxy: raw.TRUST_PROXY === 'true',

    /**
     * Comma-separated list of trusted-proxy CIDR ranges (e.g.
     * `10.0.0.0/8,172.16.0.0/12,127.0.0.1/32`). Consumed by `extractClientIp`
     * to decide whether the immediate TCP peer is a proxy whose XFF can be
     * trusted. Empty by default -- when `trustProxy=true` is set without any
     * CIDRs, the helper falls back to `socket.remoteAddress` (see startup audit
     * `ws:trust_proxy_no_cidrs_configured` below).
     */
    trustedProxyCidrs: Object.freeze(
      raw.TRUSTED_PROXY_CIDRS.split(',')
        .map((entry) => entry.trim())
        .filter((entry) => entry.length > 0),
    ) as readonly string[],

    /**
     * Max concurrent WebSocket connections from a single client IP. Capped at
     * the upgrade-handler to absorb cheap DoS attempts. Raise via env when NAT
     * collision becomes a problem in production (tracked separately --
     * tech-debt/ws/per-ip-cap-nat-collision). Must be >= 1 -- values of 0 or
     * below would reject every connection and silently brick the worker.
     */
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
 * audit pattern above. No behavior change -- the WARN is the contract.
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
 * upstream env before a real incident. Cheap defense-in-depth, no behavior change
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
 * audit pattern -- the WARN is the contract, no behavior change.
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
