import type { DuelOutcome, DuelResult } from '@/duels/types';
import type { GameResult } from '@/games/types';
import type { getTierById } from '@/matchmaking/data/matchmaking-data';

/**
 * Pure helper: maps a `GameResult` (from the game plugin's onGameOver callback)
 * to a `DuelResult` suitable for the ResultState component.
 *
 * Extracted from `handleGameOver` in `SkillDuelContent.tsx`.
 * The sentinel guard (PROD_ADDRESS_SENTINEL check) REMAINS in `handleGameOver`
 * — only the pure result-building logic lives here.
 *
 * Display mapping contract:
 *  - win:  playerResult = winnerDisplay, opponentResult = loserDisplay
 *  - lose: playerResult = loserDisplay,  opponentResult = winnerDisplay
 *
 * Every game resolver guarantees `isTie: false` and a non-empty `winnerId`.
 * A duel that starts always ends with a winner and a loser.
 */
export function buildSkillDuelResult(
  result: GameResult,
  playerAddress: `0x${string}`,
  tier: ReturnType<typeof getTierById>,
): DuelResult {
  // Case-insensitive address compare: the worker lowercases addresses (e.g.
  // chess:game_over.winner) while playerAddress is EIP-55 checksummed. A strict
  // === inverted the result — the on-chain winner rendered "Perdiste".
  const outcome: DuelOutcome =
    result.winnerId.toLowerCase() === playerAddress.toLowerCase() ? 'win' : 'lose';

  const playerDisplay = outcome === 'lose' ? result.loserDisplay : result.winnerDisplay;
  const opponentDisplay = outcome === 'lose' ? result.winnerDisplay : result.loserDisplay;

  // @security Display-only mapper: prizeAmount/feeAmount/entryAmount are formatted
  // strings sourced from `tier` for the result UI — this is NOT a canonical funds
  // path. On-chain amount/winner verification lives in useDuelOnChainResolver and
  // the vault contract.
  return {
    outcome,
    playerResult: playerDisplay,
    opponentResult: opponentDisplay,
    prizeAmount: tier?.prizePool ?? '0.00',
    entryAmount: tier?.amount ?? '0.00',
    feeAmount: tier?.fee ?? '0.00',
    txHash: '',
  };
}
