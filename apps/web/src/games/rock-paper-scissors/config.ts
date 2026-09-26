import { GAME_META } from '@cryptoduels/shared/src/constants/games';
import { GameType } from '@cryptoduels/shared/src/types/duel';
import { RockPaperScissorsAnimation } from '@/games/rock-paper-scissors/RockPaperScissorsAnimation';
import { interpretResult } from '@/games/rock-paper-scissors/resolver';
import type { GamePlugin } from '@/games/types';

const meta = GAME_META[GameType.ROCK_PAPER_SCISSORS];

export const rockPaperScissorsPlugin: GamePlugin = {
  id: meta.id,
  name: meta.name,
  description: meta.description,
  icon: 'HandPeace',
  resolutionMode: 'vrf',
  Animation: RockPaperScissorsAnimation,
  interpretResult,
};
