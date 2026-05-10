/**
 * Build the `/duel` URL after a match-found countdown finishes.
 *
 * Extracted from LiveMatchmaking so the URL shape is testable in isolation
 * and the navigation site itself becomes a plain event handler call (no
 * useEffect-driven redirect). This eliminates the need to suppress the
 * react-doctor `nextjs-no-client-side-redirect` rule via directives — the
 * fix is structural.
 *
 * The `k` query param is a short random nonce that lives only inside the
 * single-page navigation; it lets the destination route detect a stale
 * back-navigation arriving at the same URL after the duel resolved.
 */

import type { GameType } from '@cryptoduels/shared/src/types/duel';

const RANDOM_KEY_HEX_LENGTH = 16; // 8 bytes -> 16 hex chars

const HEX_KEY_PATTERN = new RegExp(`^[0-9a-f]{${RANDOM_KEY_HEX_LENGTH}}$`);

export interface BuildDuelUrlInput {
  /** Constrained to the canonical GameType union — prevents callers from
   * building a duel URL with arbitrary numeric gameIds outside the registry. */
  gameId: GameType;
  /** Tier ID — caller MUST have validated against `validateTierId` first
   * (range [1, 6] today). This builder only String-coerces, no runtime
   * range check; relying on the upstream validation keeps the boundary
   * single-sourced. */
  tierId: number;
  duelId: string;
  randomKeyHex: string;
}

export function buildDuelUrl({ gameId, tierId, duelId, randomKeyHex }: BuildDuelUrlInput): string {
  if (!duelId) {
    throw new Error('buildDuelUrl: duelId must not be empty');
  }
  if (!HEX_KEY_PATTERN.test(randomKeyHex)) {
    throw new Error(
      `buildDuelUrl: randomKeyHex must be exactly ${RANDOM_KEY_HEX_LENGTH} lowercase hex chars`,
    );
  }

  const params = new URLSearchParams({
    game: String(gameId),
    tier: String(tierId),
    duelId,
    k: randomKeyHex,
  });

  return `/duel?${params.toString()}`;
}

/**
 * Generate a fresh random key in hex form. Uses Web Crypto for entropy —
 * available in browser runtimes and the Next.js Edge/Node runtime.
 */
export function generateRandomKeyHex(): string {
  const bytes = new Uint8Array(RANDOM_KEY_HEX_LENGTH / 2);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}
