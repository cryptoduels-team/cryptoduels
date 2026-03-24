import { GAME_META } from '@cryptoduels/shared/src/constants/games';
import type { GameId } from './types';

export interface GameConfig {
  name: string;
  iconName: string; // Phosphor icon name
  iconColor: string; // Tailwind text color using CSS token
}

export const GAME_CONFIG: Record<GameId, GameConfig> = {
  'coin-flip': {
    name: GAME_META[0].name,
    iconName: 'Coin',
    iconColor: 'text-game-coin-flip',
  },
  'dice-roll': {
    name: GAME_META[1].name,
    iconName: 'DiceFive',
    iconColor: 'text-game-dice-roll',
  },
  'higher-lower': {
    name: GAME_META[2].name,
    iconName: 'TrendUp',
    iconColor: 'text-game-higher-lower',
  },
};
