/**
 * Wiring between the bot-consent module (Property #8 state machine) and the
 * worker layer (sessions, matchmaking queue, bot execution).
 *
 * Lives in its own file so `bot.ts` stays under the 400-line cap and the
 * consent flow has a single import surface for both:
 *   - the timer-fires path (`dispatchBotOffer`, used inside `scheduleBotMatch`)
 *   - the accept-handler path (`buildConsentDeps`, used by `accept-bot.ts`)
 */

import { TIERS } from '@cryptoduels/shared/src/constants/tiers.js';
import type { GameType } from '@cryptoduels/shared/src/types/duel.js';
import { logger } from '../logger.js';
import { vaultAbi } from '../operator/abi.js';
import { type BotDeps, executeBotMatch } from './bot.js';
import { type ConsentDeps, offerBotMatch } from './bot-consent.js';

/**
 * Re-check the player's vault balance at accept time. The offer window is
 * 10s long — during that window the player can withdraw funds via the wallet
 * UI. If the escrow dropped below `tier.entryAmount`, the bot pairing would
 * fail later inside `createDuelSaga` and trigger noisy compensation. This
 * pre-check short-circuits cleanly with `INSUFFICIENT_BALANCE` to the client.
 *
 * Fail-open on RPC error: proceed and let the saga handle it (matches the
 * existing `join-queue.ts` balance gate semantics).
 */
async function hasSufficientBalance(
  addr: `0x${string}`,
  tierId: number,
  deps: BotDeps,
): Promise<boolean> {
  const tier = TIERS.find((t) => t.id === tierId);
  if (!tier) return true; // Invalid tier — let downstream code error.
  try {
    const balance = (await deps.publicClient.readContract({
      address: deps.config.vaultAddress as `0x${string}`,
      abi: vaultAbi,
      functionName: 'balances',
      args: [addr],
    })) as bigint;
    return balance >= tier.entryAmount;
  } catch (err) {
    logger.warn('bot_consent:balance_check_failed', {
      address: addr,
      tierId,
      error: err instanceof Error ? err.message : String(err),
    });
    return true; // Fail-open.
  }
}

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
      const lowerAddr = addr.toLowerCase() as `0x${string}`;

      // T15: balance re-validation at accept time. If the player withdrew
      // funds during the 10s offer window, short-circuit with a clear error
      // instead of letting createDuelSaga discover the under-funded escrow.
      if (!(await hasSufficientBalance(lowerAddr, tierId, deps))) {
        logger.info('bot_consent:declined', {
          address: addr,
          reason: 'accept_failed_balance',
          tierId,
          gameType,
        });
        deps.sessions.notifyPlayer(lowerAddr, {
          type: 'error',
          payload: { code: 'INSUFFICIENT_BALANCE' },
        });
        return;
      }

      // T23: race resolution. The player may have re-joined a different
      // bucket between offer dispatch and accept. The consent decision wins
      // — remove any current entry, then re-add to the offered bucket.
      await deps.matchmaking.removePlayer(lowerAddr);

      const add = await deps.matchmaking.addPlayer(lowerAddr, tierId, gameType);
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
  // Callers from instant-mode paths resolve a concrete game BEFORE calling
  // this — see bot.ts where `gameType ?? pickRandomInstantGame()` runs at
  // bot-offer dispatch time so the human sees a specific game in the offer.
  await offerBotMatch(humanAddress, tierId, gameType, buildConsentDeps(deps));
}
