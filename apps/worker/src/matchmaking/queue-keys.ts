import type { GameType } from '@cryptoduels/shared/src/types/duel.js';
import { queueGameSuffix } from './instant-game-picker.js';

/**
 * Build queue key from tier and game type. `undefined` gameType maps to the shared "instant"
 * bucket — both players omitting gameType land in the same queue and receive a random game at
 * pair time (engram #1681). Shared by queue.ts and bot.ts.
 */
export function queueKey(tierId: number, gameType: GameType | undefined): string {
  return `${tierId}:${queueGameSuffix(gameType)}`;
}
