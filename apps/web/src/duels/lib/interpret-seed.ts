/**
 * Canonical seed interpreter — the single entry point that turns an on-chain
 * VRF seed into a game outcome.
 *
 * WHY a dispatcher instead of calling `plugin.interpretResult` directly:
 * the mapping `gameType (uint8 from GameResolver.sol) -> interpretation` should
 * exist in exactly one place. Every caller that resolves its own plugin is a
 * caller that can pick the wrong one; here the gameType decides, and an unknown
 * or non-VRF gameType is an explicit, typed refusal instead of a crash or a
 * fabricated result.
 *
 * PARITY: the per-game resolvers already delegate to the shared canonical
 * `GamePluginRegistry` (the mirror of the contract), and
 * `game-resolver.property.test.ts` proves that parity over random seeds. This
 * module adds the dispatch layer on top and is pinned by golden vectors in
 * `interpret-seed.test.ts`, so a resolver change that moves a known seed's
 * outcome is caught.
 *
 * @security In production the `seed` MUST come from the `DuelResolved` on-chain
 * event, never from the WebSocket notification.
 *
 * @module duels/lib/interpret-seed
 */

import { getGame } from '@/games/registry';
import type { GameResult } from '@/games/types';

export interface InterpretSeedInput {
  /** VRF seed from the verified on-chain event. */
  readonly seed: bigint;
  /** `gameType` uint8 as emitted by `GameResolver.sol`. */
  readonly gameType: number;
  /** The two player addresses as emitted by `DuelCreated`. */
  readonly players: readonly [string, string];
}

export type InterpretSeedOutcome =
  | { readonly ok: true; readonly result: GameResult }
  | { readonly ok: false; readonly reason: 'unknown_game' | 'not_vrf_resolution' };

/**
 * Resolve a seed to a game outcome for `gameType`.
 *
 * Returns a typed refusal (never throws) when the gameType is not registered or
 * resolves by something other than VRF (e.g. chess, a skill game): a fabricated
 * outcome for an unresolvable game would be worse than an explicit failure.
 */
export function interpretSeed(input: InterpretSeedInput): InterpretSeedOutcome {
  const plugin = getGame(input.gameType);
  if (!plugin) return { ok: false, reason: 'unknown_game' };
  if (plugin.resolutionMode !== 'vrf') return { ok: false, reason: 'not_vrf_resolution' };

  return {
    ok: true,
    result: plugin.interpretResult(input.seed, [input.players[0], input.players[1]]),
  };
}
