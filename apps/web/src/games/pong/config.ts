import { GAME_META } from '@cryptoduels/shared/src/constants/games';
import { GameType } from '@cryptoduels/shared/src/types/duel';
import { PongGame } from '@/games/pong/PongGame';
import type { GamePlugin } from '@/games/types';

const meta = GAME_META[GameType.PONG];

export const pongPlugin = {
  id: meta.id,
  name: meta.name,
  description: meta.description,
  icon: 'GameController',
  resolutionMode: 'skill' as const,
  GameComponent: PongGame,
} satisfies GamePlugin;
