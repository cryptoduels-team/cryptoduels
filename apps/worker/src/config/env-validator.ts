/**
 * Environment configuration — validated at startup using Zod.
 *
 * The Zod schema is defined in env-schema.ts and mirrors the exact validation
 * rules of the hand-rolled validators (required, optional, validatePrivateKey,
 * validateAddress, optionalInt, optionalPositiveInt) so behaviour is preserved
 * verbatim.
 */

import type { z } from 'zod';
import { OriginValidator } from '../auth/origin-validator.js';
import { logger } from '../logger.js';
import { resolveBotEnabled } from '../matchmaking/domain/bot-network-gate.js';
import { runOperationalAudits, runSecurityAudits } from './env-audits.js';
import {
  DEFAULT_ALLOWED_ORIGINS,
  DEFAULT_SIWE_DOMAINS,
  envSchema,
  parseSafeInt,
} from './env-schema.js';
import {
  optional,
  optionalInt,
  optionalPositiveInt,
  required,
  validateAddress,
  validatePrivateKey,
} from './field-validators.js';
import { resolveVrfAutoFulfillQa } from './vrf-auto-fulfill.js';

// ---------------------------------------------------------------------------
// Re-exports — preserve the public API for callers that import from
// env-validator.ts directly or via the barrel at config.ts
// ---------------------------------------------------------------------------

export {
  optional,
  optionalInt,
  optionalPositiveInt,
  parseSafeInt,
  required,
  validateAddress,
  validatePrivateKey,
};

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
      optional('SIWE_DOMAINS', optional('SIWE_DOMAIN', DEFAULT_SIWE_DOMAINS)),
    ),
    /** Integration debugging flag. When true AND nodeEnv !== production, logs
     * per-check auth failure details (engram #1707). Ignored in production.
     * Default false. Set only in .env.integration.
     */
    siweVerboseAuthLog: raw.SIWE_VERBOSE_AUTH_LOG === 'true',
    nodeEnv: raw.NODE_ENV,

    /** Allowed origins for WebSocket upgrade (supports *.suffix patterns for Vercel previews) */
    allowedOrigins: OriginValidator.fromEnv(optional('ALLOWED_ORIGINS', DEFAULT_ALLOWED_ORIGINS)),

    /** Graceful shutdown drain time in seconds */
    drainingSeconds: raw.DRAINING_SECONDS,

    /** Max wait time in queue before timeout (default: 60s) */
    maxQueueWaitMs: raw.MAX_QUEUE_WAIT_MS,

    /** Dynamic rating window: widening rate in rating points per second of anchor wait (default: 2). */
    mmWidenRate: raw.MM_WIDEN_RATE,
    /** Dynamic rating window cap in rating points (default: 300). 0 = kill switch → pure FIFO (lichess-pool-study §5.5). */
    mmWidenCap: raw.MM_WIDEN_CAP,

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

    /** Opt-in to auto-fulfill via a QA coordinator with fulfillPending(); off for canonical Ronin ones (ADR-0033). */
    vrfAutoFulfillQa: resolveVrfAutoFulfillQa(
      raw.VRF_AUTO_FULFILL_QA === 'true',
      raw.TESTNET_VRF_ADDRESS,
      raw.VRF_QA_COORDINATOR,
    ),
    /**
     * Feature flag: use XState v5 machine for VRF request lifecycle.
     * Increment 1 -- machine is standalone; production flows (creator,
     * reaper, pendingVrf) are NOT wired yet (default false).
     */
    vrfUseXstate: raw.VRF_USE_XSTATE === 'true',

    // --- Settlement attestation (permissionless settleSkillDuel, odd/tasks/permissionless-settlement.md T1) ---
    /** EIP-712 attestation key for `settleSkillDuel`. Empty = attestation signer module disabled (worker logs settle:attestor_disabled). Never logged or echoed back. */
    attestorPrivateKey:
      raw.ATTESTOR_PRIVATE_KEY === ''
        ? ('' as const)
        : validatePrivateKey('ATTESTOR_PRIVATE_KEY', raw.ATTESTOR_PRIVATE_KEY),

    /**
     * HMAC-SHA256 secret for `/internal/rate-limit` gateway. Empty = feature
     * disabled (endpoint returns 404). Never logged or echoed back.
     */
    internalRateLimitSecret: raw.INTERNAL_RATE_LIMIT_SECRET,

    // --- VRF timeout monitor ---
    /**
     * Block number where the Vault proxy was deployed. Used as the starting
     * checkpoint on first run so the event listener replays from deploy, not
     * from current head. Set to 0 to start from current block (backwards compat).
     */
    vaultDeployBlock: raw.VAULT_DEPLOY_BLOCK,

    /** VRF timeout in milliseconds -- duels older than this are considered stale (default: 5 min) */
    vrfTimeoutMs: raw.VRF_TIMEOUT_MS,
    /** Maximum time in ms to wait for the VRF lock before throwing
     * {@link VrfLockTimeoutError}.  Prevents a hung holder from blocking
     * all future duels.  Default: 30 s.
     */
    vrfLockTimeoutMs: raw.VRF_LOCK_TIMEOUT_MS,
    /** Interval between VRF timeout checks in milliseconds (default: 1 min) */
    vrfCheckIntervalMs: raw.VRF_CHECK_INTERVAL_MS,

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
    /**
     * Fallback resolution timeout in blocks — after this many blocks the
     * operator performs the two-step announce/executeFallback flow to commit
     * the result to a future block (emits DuelResolvedByFallback) instead
     * of emergency cancelling (refund). This applies to both no-VRF-hash
     * games and VRF callback timeouts. Default: 300.
     * Must match contract `emergencyTimeoutBlocks` storage for liveness.
     */
    fallbackResolveAfterBlocks: raw.FALLBACK_RESOLVE_AFTER_BLOCKS,
    /**
     * ADR-0021: blocks after which an ACTIVE duel may be expired by anyone
     * (permissionless refund). 0 = disabled — the actual default: the reaper
     * reads the on-chain `duelExpirationBlocks` value first, and this env var
     * is only a fallback when that read fails. Recommended production value:
     * 300 (10 min at the measured 2 s/block), mirroring the contract default.
     */
    duelExpirationBlocks: raw.DUEL_EXPIRATION_BLOCKS,

    // --- Orphan duel keeper ---
    /** Expire duels this worker never saw. Off only to stop a keeper during an incident. */
    // Fail toward enabled: only an explicit 'false' disables. A preserved-but-
    // unset Railway variable materializes as '' — reading it as disabled would
    // silently kill the funds-stuck safety net with no log line (R2 finding).
    orphanKeeperEnabled: raw.ORPHAN_KEEPER_ENABLED !== 'false',
    orphanKeeperIntervalMs: raw.ORPHAN_KEEPER_INTERVAL_MS,
    orphanKeeperScanWindow: raw.ORPHAN_KEEPER_SCAN_WINDOW,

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

    // --- Post-game engine detection ---
    /** Path to the Stockfish binary. Empty = engine detection disabled. */
    stockfishPath: raw.STOCKFISH_PATH,
    /** Run post-game engine analysis on chess games. Default false — nothing changes until the binary is provisioned and thresholds are calibrated. */
    engineDetectionEnabled: raw.ENGINE_DETECTION_ENABLED === 'true',
    /** Maximum concurrent engine analysis processes. CPU-bound; keeps WS event loop free. */
    engineAnalysisConcurrency: raw.ENGINE_ANALYSIS_CONCURRENCY,
    /** Nodes per move to search. Lower = faster, less accurate. */
    engineNodesPerMove: raw.ENGINE_NODES_PER_MOVE,
    /** Maximum analysis time per game in ms. Budget enforced across all plies. */
    engineMaxAnalysisMs: raw.ENGINE_MAX_ANALYSIS_MS,
    /** Max jobs queued before dropping lowest-priority. */
    engineQueueMaxPending: raw.ENGINE_QUEUE_MAX_PENDING,
    /** Percent of non-flagged games to sample for analysis. Random draw over the whole population. */
    engineSamplePercent: raw.ENGINE_SAMPLE_PERCENT,
    /** Calibration-pending: stdCpl threshold below which a game is "engine-consistent". Tentative value — needs real-player calibration. */
    engineStdCplThreshold: raw.ENGINE_STD_CPL_THRESHOLD,
    /** Calibration-pending: cv (coefficient of variation) threshold. Tentative value — needs real-player calibration. */
    engineCvThreshold: raw.ENGINE_CV_THRESHOLD,
    /** Minimum moves for analysis — shorter games are statistical noise. */
    engineMinMoves: raw.ENGINE_MIN_MOVES,
    /**
     * Calibration (shadow) mode. When true, detected engine-suspected games
     * are only logged — no anti-cheat score is ever updated.  The default
     * (true) means enabling detection alone never affects a player; leaving
     * calibration mode requires an explicit, deliberate act.
     */
    // Fail-safe parse: only an explicit "false" leaves calibration mode.
    // Any other value - a typo, an unexpected casing - keeps shadow mode on,
    // because the dangerous direction is silently enabling scoring on
    // uncalibrated data.  With this predicate the unsafe state is reachable
    // only by writing the exact word.
    engineCalibrationMode: raw.ENGINE_CALIBRATION_MODE.trim().toLowerCase() !== 'false',
  });
}

export const config = buildConfig() as Omit<
  ReturnType<typeof buildConfig>,
  'roninPollingIntervalMs'
> & {
  readonly roninPollingIntervalMs?: number;
};

export type Config = typeof config;

// Operational + security startup audits live in env-audits.ts (400-line gate split).
runOperationalAudits(config);
runSecurityAudits(config);
