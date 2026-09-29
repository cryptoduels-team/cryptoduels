import { GAME_META } from '@cryptoduels/shared/constants/games';
import { GameType } from '@cryptoduels/shared/types/duel';
import { DiceAnimation } from '@/games/dice/DiceAnimation';
import { interpretResult } from '@/games/dice/resolver';
import type { GamePlugin } from '@/games/types';

const meta = GAME_META[GameType.DICE];

export const dicePlugin: GamePlugin = {
  id: meta.id,
  name: meta.name,
  description: meta.description,
  icon: 'DiceFive',
  resolutionMode: 'vrf',
  Animation: DiceAnimation,
  interpretResult,
};
