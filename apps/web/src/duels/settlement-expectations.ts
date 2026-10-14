/**
 * Settlement time expectations derived from contract constants.
 *
 * Sources:
 *   - EmergencyTimeoutBlocks  (uint256) — default 300
 *   - FallbackRevealBlocks     (uint256) — FallbackRevealBlocks + FallbackRevealExtraBlocks = 300 + 50 = 350
 *   - DuelExpirationBlocks     (uint256) — default 7200
 *   - Ronin block time         ~2 seconds
 *
 * These numbers are on-chain; the UI never invents them.
 */

/** Emergency timeout: operator cancel window (blocks). */
export const EMERGENCY_TIMEOUT_BLOCKS = 300;
/** Fallback announce window: VRF fallback + reveal extra (blocks). */
export const FALLBACK_ANNOUNCE_BLOCKS = 350;
/** Duel expiration: permissionless expireDuel deadline (blocks). */
export const DUEL_EXPIRATION_BLOCKS = 7200;

/** Ronin approximate block time in milliseconds. */
const BLOCK_TIME_MS = 2_000;

/** Milliseconds before the emergency cancel window opens. */
export const EMERGENCY_TIMEOUT_MS = EMERGENCY_TIMEOUT_BLOCKS * BLOCK_TIME_MS; // 600 000 = 10 min

/** Milliseconds before the fallback announce window opens. */
export const FALLBACK_ANNOUNCE_MS = FALLBACK_ANNOUNCE_BLOCKS * BLOCK_TIME_MS; // 700 000 ≈ 11.7 min

/** Milliseconds before the duel expires. */
export const DUEL_EXPIRATION_MS = DUEL_EXPIRATION_BLOCKS * BLOCK_TIME_MS; // 14 400 000 ≈ 4 h

/**
 * Human-readable expected waiting range used by UI copy.
 *
 * Normal settlement: VRF callback (1–3 blocks / 2–6 s) or fallback announce
 * (≤ 350 blocks / ≤ 11.7 min). The upper bound is deliberately generous — it
 * covers network congestion without promising anything the chain won't deliver.
 *
 * Cancellation via expireDuel is a much longer tail (up to 4 h) and is never
 * the expected path; the UI only mentions it when a player has been waiting.
 */
export function normalSettlementRange(): { min: string; max: string } {
  return { min: 'unos pocos segundos', max: 'menos de 15 minutos' };
}
