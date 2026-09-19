import type { GameResult } from '../types';

/**
 * Coin Flip resolver — deterministic, mirrors on-chain logic.
 *
 * With choices: the player who chose the winning side wins.
 * Without choices (legacy): player[0] = CARA, player[1] = CRUZ.
 */
// @security PARITY: This resolver MUST produce identical results to GameResolver.sol.
// When the contract is written, add a parity test that runs both and compares outputs.
// See docs/product/GAMES.md §v2 for the on-chain choice mapping.
export function interpretResult(
  seed: bigint,
  players: [string, string],
  choices?: Readonly<Record<`0x${string}`, string>>,
): GameResult {
  const isHeads = seed % 2n === 0n;

  let caraPlayer: string;
  let cruzPlayer: string;

  if (choices && Object.keys(choices).length > 0) {
    const caraEntry = Object.entries(choices).find(([, side]) => side === 'CARA');
    const cruzEntry = Object.entries(choices).find(([, side]) => side === 'CRUZ');

    if (!caraEntry || !cruzEntry) {
      throw new Error(
        `Invalid choices: must contain exactly one CARA and one CRUZ. Got: ${JSON.stringify(choices)}`,
      );
    }

    caraPlayer = caraEntry[0];
    cruzPlayer = cruzEntry[0];
  } else {
    caraPlayer = players[0];
    cruzPlayer = players[1];
  }

  const winnerId = isHeads ? caraPlayer : cruzPlayer;
  const loserId = isHeads ? cruzPlayer : caraPlayer;
  const winnerDisplay = isHeads ? 'CARA' : 'CRUZ';
  const loserDisplay = isHeads ? 'CRUZ' : 'CARA';

  return { winnerId, loserId, winnerDisplay, loserDisplay, isTie: false };
}
