import type { GamePlugin } from '@/games/types';
import { CoinFlipAnimation } from '@/games/coin-flip/CoinFlipAnimation';
import { interpretResult } from '@/games/coin-flip/resolver';

export const coinFlipPlugin: GamePlugin = {
  id: 0,
  name: 'Coin Flip',
  description: 'Cara o cruz — 50/50 puro',
  icon: 'CoinVertical',
  Animation: CoinFlipAnimation,
  interpretResult,
};
