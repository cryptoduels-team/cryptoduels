import type { GameId } from './types';

export interface GameConfig {
  name: string;
  iconName: string;   // Phosphor icon name
  iconColor: string;  // Tailwind text color using CSS token
}

export const GAME_CONFIG: Record<GameId, GameConfig> = {
  'coin-flip': {
    name: 'Coin Flip',
    iconName: 'Coin',
    iconColor: 'text-game-coin-flip',
  },
  'dice-roll': {
    name: 'Dice Roll',
    iconName: 'DiceFive',
    iconColor: 'text-game-dice-roll',
  },
  'higher-lower': {
    name: 'Higher / Lower',
    iconName: 'TrendUp',
    iconColor: 'text-game-higher-lower',
  },
};
