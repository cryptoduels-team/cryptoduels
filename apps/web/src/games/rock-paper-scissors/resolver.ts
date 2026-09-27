import { GameType } from '@cryptoduels/shared/src/types/duel';
import { createDefaultRegistry } from '@cryptoduels/shared/src/types/game-plugin';
import type { GameResult } from '../types';

const registry = createDefaultRegistry();

/**
 * Rock-Paper-Scissors resolver — delegates to the shared canonical registry.
 *
 * The contract resolves via `distinctPair(seed, 3n)` so both players get
 * different elements (Piedra=0, Papel=1, Tijera=2). The winner rule
 * `(p1 - p2 + 3) % 3 === 1` encodes: Piedra beats Tijera (1-0=1),
 * Tijera beats Papel (2-1=1), Papel beats Piedra (0-2+3=1).
 *
 * Because `distinctPair` guarantees p1 ≠ p2, ties are structurally impossible.
 *
 * @security PARITY: this resolver MUST produce identical results to GameResolver.sol.
 * Parity is guaranteed by delegating to the canonical `GamePluginRegistry` which
 * is the single source of truth — the contract's logic is mirrored there.
 */
export function interpretResult(seed: bigint, players: [string, string]): GameResult {
  const [p1Val, p2Val] = registry.getAssignment(GameType.ROCK_PAPER_SCISSORS, seed);
  const winnerId = registry.resolve(
    GameType.ROCK_PAPER_SCISSORS,
    seed,
    players[0] as `0x${string}`,
    players[1] as `0x${string}`,
  );

  const displayMap = ['Piedra', 'Papel', 'Tijera'] as const;
  const p1Idx = players[0] === winnerId ? 0 : 1;
  const p2Idx = 1 - p1Idx;
  const p1Vals = [p1Val, p2Val] as const;

  return {
    winnerId,
    loserId: winnerId === players[0] ? players[1] : players[0],
    winnerDisplay: displayMap[Number(p1Vals[p1Idx])],
    loserDisplay: displayMap[Number(p1Vals[p2Idx])],
    isTie: false,
  };
}
