import { GAME_META } from '@cryptoduels/shared/src/constants/games';
import { GameType } from '@cryptoduels/shared/src/types/duel';
import type { GameId } from './types';

export interface GameConfig {
  name: string;
  iconName: string; // Phosphor icon name
  iconColor: string; // Tailwind text color using CSS token
}

export const GAME_CONFIG: Record<GameId, GameConfig> = {
  'coin-flip': {
    name: GAME_META[GameType.COIN_FLIP].name,
    iconName: 'Coin',
    iconColor: 'text-game-coin-flip',
  },
  'dice-roll': {
    name: GAME_META[GameType.DICE].name,
    iconName: 'DiceFive',
    iconColor: 'text-game-dice-roll',
  },
  'higher-lower': {
    name: GAME_META[GameType.HIGHER_LOWER].name,
    iconName: 'TrendUp',
    iconColor: 'text-game-higher-lower',
  },
  'rock-paper-scissors': {
    name: GAME_META[GameType.ROCK_PAPER_SCISSORS].name,
    iconName: 'HandPeace',
    iconColor: 'text-game-rock-paper-scissors',
  },
};
