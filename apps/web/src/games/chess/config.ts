import { GAME_META } from '@cryptoduels/shared/src/constants/games';
import { GameType } from '@cryptoduels/shared/src/types/duel';
import { ChessGame } from '@/games/chess/ChessGame';

const meta = GAME_META[GameType.CHESS];

/**
 * Chess game plugin for the frontend registry.
 *
 * Resolution mode is 'skill' — chess is resolved by the backend worker,
 * not by on-chain VRF. The Animation/interpretResult fields from GamePlugin
 * are not applicable for skill games; we expose the interactive GameComponent.
 */
export const chessPlugin = {
  id: meta.id,
  name: meta.name,
  description: meta.description,
  icon: 'Crown',
  resolutionMode: 'skill' as const,
  GameComponent: ChessGame,
};
