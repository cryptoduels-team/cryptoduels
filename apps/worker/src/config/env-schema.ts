/**
 * Zod 4 schema that mirrors all hand-rolled validators in env-validator.ts.
 *
 * This module owns the schema layer only (envSchema, intField, intFieldMin,
 * stripOptionalQuotes, parseSafeInt).  The validators, config assembly and
 * startup audits remain in env-validator.ts.
 *
 * parseSafeInt is defined here because intField / intFieldMin call it;
 * env-validator.ts imports it back, so it is available for callers that need
 * per-var access (the original required / optionalInt pattern).
 */

import { z } from 'zod';
import { logger } from '../logger.js';

// ---------------------------------------------------------------------------
// Helpers (used by both Zod transforms and hand-rolled validators)
// ---------------------------------------------------------------------------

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
// Defaults shared with env-validator.ts (single source of truth)
// ---------------------------------------------------------------------------

/**
 * Default SIWE authentication domains.
 *
 * ERC-4361 defines `domain` as the authority requesting the signing, and the
 * standard's anti-phishing property is that the wallet shows that exact origin.
 * A wildcard over a free hosting provider hands anyone a valid authentication
 * domain, so this list stays exact; a preview deployment that needs real logins
 * declares its hostname through SIWE_DOMAINS.
 */
export const DEFAULT_SIWE_DOMAINS =
  'cryptoduels.gg,www.cryptoduels.gg,preview.cryptoduels.gg,cryptoduels.vercel.app';

/**
 * Default WebSocket origin allowlist. This one keeps the Vercel wildcard on
 * purpose: it answers "where may the connection come from", not "whose identity
 * is this session bound to".
 */
export const DEFAULT_ALLOWED_ORIGINS =
  'https://cryptoduels.gg,https://www.cryptoduels.gg,https://preview.cryptoduels.gg,https://*.vercel.app,http://localhost:3000';

// ---------------------------------------------------------------------------
// Schema helpers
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

/**
 * Integer field with a minimum bound.
 *
 * Named object parameters on purpose: a positional `(def, min)` pair is trivially
 * swappable, and a reviewer/refuter cannot prove which number is which without a
 * test that pins the behaviour (see config.branches.test.ts CFG-21/CFG-22).
 */
const intFieldMin = ({ fallback, min }: { fallback: number; min: number }): z.ZodType<number> =>
  z.coerce
    .string()
    .transform((s) => {
      const cleaned = s.trim().replace(/^['"]|['"]$/g, '');
      if (cleaned === '') return fallback;
      const n = parseSafeInt(cleaned);
      if (n < min) {
        throw Object.assign(new Error(`Expected int >= ${min}, got "${cleaned}"`), {
          issues: [{ code: 'too_small', minimum: min, type: 'integer', path: [] }],
        });
      }
      return n;
    })
    .default(fallback);

// ---------------------------------------------------------------------------
// Top-level schema
// ---------------------------------------------------------------------------

export const envSchema = z.object({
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
  SIWE_DOMAINS: stripOptionalQuotes.default(DEFAULT_SIWE_DOMAINS),
  SIWE_DOMAIN: stripOptionalQuotes.default(''),
  SIWE_VERBOSE_AUTH_LOG: stripOptionalQuotes.default('false'),
  NODE_ENV: stripOptionalQuotes.default('development'),

  // Origins
  ALLOWED_ORIGINS: stripOptionalQuotes.default(DEFAULT_ALLOWED_ORIGINS),

  // Limits
  DRAINING_SECONDS: intField(30),
  MAX_QUEUE_WAIT_MS: intField(60_000),
  MAX_CONNECTIONS_PER_IP: intFieldMin({ fallback: 3, min: 1 }),

  // Dynamic rating window (matchmaking, lichess-pool-study §5.4)
  /** Rating points the pairing window widens per second of anchor wait (default: 2). */
  MM_WIDEN_RATE: intFieldMin({ fallback: 2, min: 0 }),
  /** Max window widening in rating points (default: 300). 0 = kill switch → pure FIFO. */
  MM_WIDEN_CAP: intFieldMin({ fallback: 300, min: 0 }),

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
  /** Coordinators that expose fulfillPending() (mock/local only). Empty = QA path never fires. */
  VRF_QA_COORDINATOR: stripOptionalQuotes.default(''),
  /** Feature flag: use XState v5 machine for VRF request lifecycle (increment 1, not yet wired). */
  VRF_USE_XSTATE: stripOptionalQuotes.default('false'),
  /** ECVRF oracle private key (secp256k1) for VRF oracle keeper — 64 hex chars (32 bytes) with 0x prefix. Empty = oracle keeper disabled. */
  VRF_ORACLE_KEY: stripOptionalQuotes.default(''),
  /** VRFCoordinator contract address for the oracle keeper to watch. Empty = oracle keeper disabled. */
  VRF_COORDINATOR_ADDRESS: stripOptionalQuotes.default(''),

  // Settlement (permissionless settleSkillDuel, odd/tasks/permissionless-settlement.md T1)
  /** EIP-712 attestation private key (secp256k1) for `settleSkillDuel` — 64 hex chars with 0x prefix. Empty = attestation signer module disabled. */
  ATTESTOR_PRIVATE_KEY: stripOptionalQuotes.default(''),

  // Internal rate-limit gateway (HMAC-SHA256 authenticated)
  /** Secret for HMAC-SHA256 signature verification of `/internal/rate-limit`. Empty = gateway disabled (404). */
  INTERNAL_RATE_LIMIT_SECRET: stripOptionalQuotes.default(''),

  // VRF timeout monitor
  VAULT_DEPLOY_BLOCK: intField(0),
  VRF_TIMEOUT_MS: intField(300000),
  /** Maximum time in milliseconds to wait for the VRF lock before throwing
   * a timeout error.  Default: 30 000 (30 s).  Prevents a hung
   * holder from blocking all future duels.
   */
  VRF_LOCK_TIMEOUT_MS: intField(30_000),
  VRF_CHECK_INTERVAL_MS: intField(60000),

  // RPC polling
  RONIN_POLLING_INTERVAL_MS: intFieldMin({ fallback: 250, min: 50 }),

  // Event listener
  EVENTS_POLL_INTERVAL_MS: intField(2000),

  // Duel Reaper
  REAPER_INTERVAL_MS: intField(30_000),
  REAPER_INSTANT_TIMEOUT_MS: intField(90_000),
  REAPER_SKILL_TIMEOUT_MS: intField(150_000),
  REAPER_EMERGENCY_TIMEOUT_BLOCKS: intField(300),
  /** Fallback resolution timeout in blocks (default 300). After this threshold the operator performs the two-step announce/executeFallback flow to commit the result to a future block instead of emergency cancelling (refund). */
  FALLBACK_RESOLVE_AFTER_BLOCKS: intField(300),
  /** ADR-0021: blocks after which an ACTIVE duel may be expired by anyone (permissionless refund). 0 = disabled (actual default — the reaper reads the on-chain `duelExpirationBlocks` value first; this env var is only a fallback when that read fails). The contract seeds 300 blocks (10 min at the measured 2 s/block), which is the player-facing VRF SLA; this fallback should mirror it. */
  DUEL_EXPIRATION_BLOCKS: intField(0),

  // Orphan duel keeper — expires duels the reaper never observed
  /** On by default: without it, a duel created while the worker was down waits for a human. */
  ORPHAN_KEEPER_ENABLED: stripOptionalQuotes.default('true'),
  /** Its own cadence, slower than the reaper: expiry is not urgent (the window is 10 min). */
  ORPHAN_KEEPER_INTERVAL_MS: intField(60_000),
  /** How many recent duels to inspect per cycle. Each one is an RPC read. */
  ORPHAN_KEEPER_SCAN_WINDOW: intField(25),

  // Chess
  TRUST_PROXY: stripOptionalQuotes.default('false'),
  TRUSTED_PROXY_CIDRS: stripOptionalQuotes.default(''),
  CHESS_TIME_LIMIT_MS: intField(60_000),
  CHESS_MAX_CONCURRENT_GAMES: intField(100),
  CHESS_BOT_DELAY_MIN_MS: intField(300),
  CHESS_BOT_DELAY_MAX_MS: intField(800),

  // VRF fee estimator
  VRF_ESTIMATOR_GAS_PRICE_FLOOR_GWEI: intField(21),
  VRF_ESTIMATOR_BUFFER_BPS: intField(15_000),
  VRF_CALLBACK_GAS_LIMIT: intField(500_000),

  // WS request-id replay window (dedup window in ms — 5 min default, 1 s min)
  WS_REQUEST_ID_REPLAY_WINDOW_MS: intFieldMin({ fallback: 300_000, min: 1_000 }),

  // --- Post-game engine detection ---
  /** Path to the Stockfish binary (e.g. /usr/local/bin/stockfish). Empty = disabled until provisioned. */
  STOCKFISH_PATH: stripOptionalQuotes.default(''),
  /** Feature flag: run post-game engine analysis on chess games. Default false — nothing changes until the binary is provisioned and thresholds are calibrated. */
  ENGINE_DETECTION_ENABLED: stripOptionalQuotes.default('false'),
  /** Maximum concurrent engine analysis processes (1-4). CPU-bound; keeps WS event loop free. */
  ENGINE_ANALYSIS_CONCURRENCY: intFieldMin({ fallback: 1, min: 1 }),
  /** Nodes per move to search (default 500). Lower = faster, less accurate. */
  // Nodes per search.  The analysis is dual-pass (best move and played move
  // for every ply), so this value is paid twice per ply.  50k nodes take
  // roughly 0.05 s per search on a modern core: about 6 s for a 60-ply game,
  // which keeps a hundred-billion-node answer honest without turning the queue
  // into a CPU sink.  Too shallow a search makes the centipawn losses noise,
  // and a noisy signal is worse than no signal.  Calibration-pending.
  ENGINE_NODES_PER_MOVE: intField(50_000),
  /** Maximum analysis time per game in ms (default 30 s). Budget enforced across all plies. */
  ENGINE_MAX_ANALYSIS_MS: intField(30_000),
  /** Max jobs queued before dropping lowest-priority (default 100, min 1). */
  ENGINE_QUEUE_MAX_PENDING: intFieldMin({ fallback: 100, min: 1 }),
  /** Percent of non-flagged games to sample for analysis (default 2). Random draw over the whole population. */
  ENGINE_SAMPLE_PERCENT: intField(2),
  /** Calibration-pending: stdCpl threshold below which a game is "engine-consistent". Tentative value — needs real-player calibration. */
  ENGINE_STD_CPL_THRESHOLD: intField(80),
  /** Calibration-pending: cv (coefficient of variation) threshold. Tentative value — needs real-player calibration. */
  ENGINE_CV_THRESHOLD: intField(60),
  /** Minimum moves for analysis — shorter games are statistical noise. */
  ENGINE_MIN_MOVES: intField(8),
  /**
   * Calibration (shadow) mode — when true, engine detection collects signals
   * without ever updating a player's anti-cheat score.  The default is true
   * so that enabling detection does NOT enable scoring; calibration must be
   * an explicit, deliberate act (the director's fail-safe).
   */
  ENGINE_CALIBRATION_MODE: stripOptionalQuotes.default('true'),
});
