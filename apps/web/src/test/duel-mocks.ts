/**
 * Typed mock factories for duel UI test refs.
 *
 * Eliminates repeated `as any` casts in DuelContent / LiveDuelContent /
 * SkillDuelContent test files by providing factory functions that return
 * properly typed ref objects.
 *
 * Usage:
 *   const { gamePluginRef, tierRef } = createDuelContentRefs();
 */

import type { UseDuelOnChainResolverParams } from '@/duels/hooks/useDuelOnChainResolver.types';
import type { GamePlugin } from '@/games/types';

// ---------------------------------------------------------------------------
// DuelContent refs
// ---------------------------------------------------------------------------

/** Create gamePluginRef typed as React.RefObject<GamePlugin | null>. */
export function createGamePluginRef(): { current: GamePlugin | null } {
  return { current: null };
}

/**
 * Create tierRef typed as React.RefObject<{ id: string; amount: string; prizePool: string } | null>.
 * Mirrors the shape the test mocks provide (not the full MockTier from lobby-types).
 */
export function createTierRef(): {
  current: { id: string; amount: string; prizePool: string } | null;
} {
  return { current: null };
}

// ---------------------------------------------------------------------------
// LiveDuelContent / resolver refs
// ---------------------------------------------------------------------------

/** Create walletAddressRef typed as React.RefObject<`0x${string}` | null>. */
export function createWalletAddressRef(): { current: `0x${string}` | null } {
  return { current: null };
}

/** Create resolverConfigRef as a minimal UseDuelOnChainResolverParams shape. */
export function createResolverConfigRef(): {
  current: Partial<UseDuelOnChainResolverParams> | null;
} {
  return { current: null };
}

// ---------------------------------------------------------------------------
// SkillDuelContent refs
// ---------------------------------------------------------------------------

/** Create gameOverHandlerRef typed as React.RefObject<(() => void) | null>. */
export function createGameOverHandlerRef(): { current: (() => void) | null } {
  return { current: null };
}
