/**
 * Block time measurement script — validates reaper VRF timeout config
 * against real Saigon block time.
 *
 * Fetches 10 consecutive blocks, computes average block time, then validates
 * that reaperVrfTimeoutBlocks * avg produces a 2-3 min wall-clock window.
 * Logs warnings outside sane range.
 *
 * Reaper config names from apps/worker/src/duels/duel-reaper.ts:54-62:
 *   reaperVrfTimeoutBlocks (default 20 ≈ 40s @ 2s/block)
 *   reaperEmergencyTimeoutBlocks (default 300 ≈ 10 min @ 2s/block)
 *
 * Usage:
 *   cd contracts && npx tsx scripts/measure-block-time.ts
 */
import 'dotenv/config';
//# sourceMappingURL=measure-block-time.d.ts.map