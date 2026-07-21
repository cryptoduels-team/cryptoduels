/**
 * Pure function: build a DuelResult from a DuelResolved on-chain event.
 *
 * No side effects — reads only the event data and player context,
 * returns the structured result. Extracted from useDuelOnChainResolver
 * to separate the pure computation from React hooks.
 */

import type { CoinSide } from '@cryptoduels/shared/src/types/duel';
import type { TierConfig } from '@cryptoduels/shared/src/constants/tiers';
import { formatUnits } from 'viem';
import { calculateDuelPrize } from '@/duels/lib/prize-calculator';
import type { DuelResult } from '@/duels/types';
import type { GamePlugin, GameResult } from '@/games/types';

interface BuildDuelResultInput {
  winner: `0x${string}`;
  seed: bigint;
  playerAddr: `0x${string}`;
  opponentAddr: `0x${string}`;
  choice: CoinSide | null;
  plugin: GamePlugin | undefined;
  tierCfg: TierConfig | undefined;
  tierAmount: string;
  txHash: string;
}

export interface BuildDuelResultOutput {
  duelResult: DuelResult;
  gameResult: GameResult | null;
}

/**
 * Build a DuelResult from verified on-chain event data.
 * Pure function — no refs, no React, no side effects.
 */
export function buildDuelResultFromEvent(
  input: BuildDuelResultInput,
): BuildDuelResultOutput {
  const {
    winner,
    seed,
    playerAddr,
    opponentAddr,
    choice,
    plugin,
    tierCfg,
    tierAmount,
    txHash,
  } = input;

  const lowerPlayer = playerAddr.toLowerCase();
  const isWin = winner.toLowerCase() === lowerPlayer;

  // @security Compute game result from verified on-chain seed
  const opposite: CoinSide = choice === 'CARA' ? 'CRUZ' : 'CARA';
  const choices = choice ? { [playerAddr]: choice, [opponentAddr]: opposite } : undefined;

  const resolved =
    plugin && plugin.resolutionMode === 'vrf'
      ? plugin.interpretResult(seed, [playerAddr, opponentAddr], choices)
      : null;

  // @security Prize calculation uses tier config from shared constants, not WS data
  const {
    pot: _pot,
    fee,
    prize,
  } = tierCfg
    ? calculateDuelPrize(tierCfg.entryAmount, BigInt(tierCfg.feeBps))
    : { pot: 0n, fee: 0n, prize: 0n };

  const isPlayerWinner = resolved
    ? resolved.winnerId.toLowerCase() === lowerPlayer
    : isWin;

  const duelResult: DuelResult = {
    outcome: isWin ? 'win' : 'lose',
    playerResult: resolved
      ? isPlayerWinner
        ? resolved.winnerDisplay
        : resolved.loserDisplay
      : '?',
    opponentResult: resolved
      ? isPlayerWinner
        ? resolved.loserDisplay
        : resolved.winnerDisplay
      : '?',
    prizeAmount: isWin ? formatUnits(prize, 6) : formatUnits(tierCfg?.entryAmount ?? 0n, 6),
    entryAmount: tierAmount,
    feeAmount: formatUnits(fee, 6),
    txHash,
  };

  return { duelResult, gameResult: resolved };
}