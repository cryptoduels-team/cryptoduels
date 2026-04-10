import { GAME_META } from '@cryptoduels/shared/src/constants/games';
import { GameType } from '@cryptoduels/shared/src/types/duel';
import { CoinFlipAnimation } from '@/games/coin-flip/CoinFlipAnimation';
import { interpretResult } from '@/games/coin-flip/resolver';
import type { GamePlugin } from '@/games/types';

const meta = GAME_META[GameType.COIN_FLIP];

export const coinFlipPlugin: GamePlugin = {
  id: meta.id,
  name: meta.name,
  description: meta.description,
  icon: 'CoinVertical',
  resolutionMode: 'vrf',
  Animation: CoinFlipAnimation,
  interpretResult,
};
