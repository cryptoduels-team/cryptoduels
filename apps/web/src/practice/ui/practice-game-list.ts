import type { Icon } from '@phosphor-icons/react';
import {
  ArrowsDownUpIcon,
  CoinVerticalIcon,
  CrownIcon,
  DiceFiveIcon,
  GameControllerIcon,
} from '@phosphor-icons/react';

import type { PracticeGameId } from '@/practice/types';

export interface GameMeta {
  id: PracticeGameId;
  label: string;
  Icon: Icon;
}

export const GAME_LIST: GameMeta[] = [
  { id: 'coin-flip', label: 'Cara o cruz', Icon: CoinVerticalIcon },
  { id: 'dice', label: 'Dado', Icon: DiceFiveIcon },
  { id: 'higher-lower', label: 'Mayor o menor', Icon: ArrowsDownUpIcon },
  { id: 'chess', label: 'Ajedrez', Icon: CrownIcon },
  { id: 'pong', label: 'Pong', Icon: GameControllerIcon },
];

/**
 * Synthetic player address used by instant game animations.
 * Sufficiently long to survive truncateAddress, not a real wallet address.
 */
export const PLAYER_ADDRESS = 'practice-player';
/** Synthetic opponent address — paired with PLAYER_ADDRESS for animation IDs. */
export const BOT_ADDRESS = 'practice-machine';
