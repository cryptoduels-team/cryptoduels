/**
 * Wiring between the bot-consent module (Property #8 state machine) and the
 * worker layer (sessions, matchmaking queue, bot execution).
 *
 * Lives in its own file so `bot.ts` stays under the 400-line cap and the
 * consent flow has a single import surface for both:
 *   - the timer-fires path (`dispatchBotOffer`, used inside `scheduleBotMatch`)
 *   - the accept-handler path (`buildConsentDeps`, used by `accept-bot.ts`)
 */

import type { GameType } from '@cryptoduels/shared/src/types/duel.js';
import { logger } from '../logger.js';
import { offerBotMatch, type ConsentDeps } from './bot-consent.js';
import { executeBotMatch, type BotDeps } from './bot.js';

/**
 * Build the ConsentDeps the bot-consent module needs from `BotDeps`. Used by
 * both the offer-dispatch path (timer fires → consent-gated) and the accept
 * path (handler invokes acceptBotMatch). Single source of truth for how the
 * consent module reaches into the worker layer.
 */
export function buildConsentDeps(deps: BotDeps): ConsentDeps {
  return {
    notifyPlayer: (addr, msg) =>
      deps.sessions.notifyPlayer(addr.toLowerCase() as `0x${string}`, msg),
    onAccept: async (addr, tierId, gameType) => {
      // Re-add the player to the bucket they were removed from at offer time,
      // then run the standard bot pairing (which adds the bot and tryMatches).
      const add = await deps.matchmaking.addPlayer(
        addr.toLowerCase() as `0x${string}`,
        tierId,
        gameType,
      );
      if (!add.success) {
        logger.warn('bot_consent:requeue_failed', {
          address: addr,
          tierId,
          gameType,
          errorCode: add.errorCode,
        });
        return;
      }
      await executeBotMatch(tierId, gameType, deps);
    },
    removePlayer: async (addr) =>
      deps.matchmaking.removePlayer(addr.toLowerCase() as `0x${string}`),
    timeoutMs: deps.config.botConsentTimeoutMs,
  };
}

/**
 * Property #8 gate: offer the bot match to the player and wait for their
 * explicit acceptance before executing the pairing.
 */
export async function dispatchBotOffer(
  humanAddress: `0x${string}`,
  tierId: number,
  gameType: GameType,
  deps: BotDeps,
): Promise<void> {
  await offerBotMatch(humanAddress, tierId, gameType, buildConsentDeps(deps));
}
