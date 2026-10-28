import { CoinFlipAnimation } from '@/games/coin-flip/CoinFlipAnimation';
import { DiceAnimation } from '@/games/dice/DiceAnimation';
import { HigherLowerAnimation } from '@/games/higher-lower/HigherLowerAnimation';
import type { GameResult } from '@/games/types';
import type { PracticeGameId } from '@/practice/types';
import { PLAYER_ADDRESS } from './practice-game-list';

export interface InstantAnimationProps {
  gameId: PracticeGameId;
  result: GameResult;
  onComplete: () => void;
}

export function PracticeInstantAnimation({ gameId, result, onComplete }: InstantAnimationProps) {
  switch (gameId) {
    case 'coin-flip':
      return (
        <CoinFlipAnimation result={result} playerAddress={PLAYER_ADDRESS} onComplete={onComplete} />
      );
    case 'dice':
      return (
        <DiceAnimation result={result} playerAddress={PLAYER_ADDRESS} onComplete={onComplete} />
      );
    case 'higher-lower':
      return (
        <HigherLowerAnimation
          result={result}
          playerAddress={PLAYER_ADDRESS}
          onComplete={onComplete}
        />
      );
    default:
      // Should never reach here — instant games are coin-flip, dice, higher-lower
      onComplete();
      return null;
  }
}
