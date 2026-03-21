import type { GameType } from '../types/duel';

export const GAME_LABELS: Record<GameType, string> = {
  0: 'Coin Flip',
  1: 'Dice Roll',
  2: 'Higher / Lower',
} as const;

export const GAME_DURATIONS: Record<GameType, number> = {
  0: 8,
  1: 9,
  2: 8,
} as const;
