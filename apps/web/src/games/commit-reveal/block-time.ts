/**
 * Ronin block time constant.
 *
 * Post-L2 Ronin (Q2 2026+): ~100–200ms per block.
 * Source: Ronin L2 hardfork (2026-05-12) transition from pre-L2 ~3s/block.
 *
 * This value is critical for:
 * - Converting block differences to seconds for UI countdowns
 * - Validating that block-time-based timeouts make sense (e.g. 2000 blocks ≈ 5 min)
 *
 * Rule: MUST be read from NEXT_PUBLIC_BLOCK_TIME_MS env var with documented default.
 *       NEVER hardcode 3000ms (pre-L2 legacy).
 *
 * @see commit-reveal-games/references/rules.yaml §block-time-env
 */

/** Raw value from env (may be invalid). */
const RAW_BLOCK_TIME_MS = Number(process.env.NEXT_PUBLIC_BLOCK_TIME_MS ?? 200);

/** Validated block time in ms — falls back to 200 when env is invalid. */
export const BLOCK_TIME_MS =
  Number.isFinite(RAW_BLOCK_TIME_MS) && RAW_BLOCK_TIME_MS > 0 && RAW_BLOCK_TIME_MS <= 10_000
    ? RAW_BLOCK_TIME_MS
    : 200;

if (BLOCK_TIME_MS !== RAW_BLOCK_TIME_MS) {
  console.error(
    `[commit-reveal] NEXT_PUBLIC_BLOCK_TIME_MS=${String(process.env.NEXT_PUBLIC_BLOCK_TIME_MS)} is invalid — using safe default 200ms.`,
  );
}
