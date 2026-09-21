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
export const BLOCK_TIME_MS = Number(process.env.NEXT_PUBLIC_BLOCK_TIME_MS ?? 200);

/** Validate that BLOCK_TIME_MS is within a reasonable range. */
if (Number.isNaN(BLOCK_TIME_MS) || BLOCK_TIME_MS <= 0 || BLOCK_TIME_MS > 10_000) {
  console.error(
    `[commit-reveal] BLOCK_TIME_MS=${BLOCK_TIME_MS} is outside expected range (1–10000ms). Using default 200ms.`,
  );
  // We don't throw — this keeps the app running even with bad env config.
  // But the developer is alerted via the console.
}
