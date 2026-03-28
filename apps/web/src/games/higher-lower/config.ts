import type { GamePlugin } from '@/games/types';
import { GAME_META } from '@cryptoduels/shared/src/constants/games';
import { GameType } from '@cryptoduels/shared/src/types/duel';
import { HigherLowerAnimation } from '@/games/higher-lower/HigherLowerAnimation';
import { interpretResult } from '@/games/higher-lower/resolver';

const meta = GAME_META[GameType.HIGHER_LOWER];

export const higherLowerPlugin: GamePlugin = {
  id: meta.id,
  name: meta.name,
  description: meta.description,
  icon: 'ArrowsDownUp',
  resolutionMode: 'vrf',
  Animation: HigherLowerAnimation,
  interpretResult,
};
