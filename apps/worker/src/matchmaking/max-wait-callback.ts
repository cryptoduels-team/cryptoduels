/**
 * Shared max-wait timeout callback factory — R3 polish (enterprise-review
 * #1752), split into its own module to keep queue-timeout.ts and the three
 * call sites under the caps.
 *
 * The liveness contract (constitution #6) is identical at all three re-arm
 * sites — join (join-queue.ts), consent accept (bot-accepted.ts), and the
 * saga compensation re-queue (bot-saga-deps.ts onRequeuedTimeout): when the
 * max-wait fires, remove the player, tell them (`queue:timeout`), and OFFER
 * the bot (`queue:bot_offered`) only when the bot can actually pair
 * (constitution #8: OFFER, never inject).
 */

import type { GameType } from '@cryptoduels/shared/types/duel';
import type { ServerMessage } from '@cryptoduels/shared/types/message';
import { offerBot } from './bot-offer.js';
import { isBotDisabledByRecovery } from './bot-recovery.js';

/** The callback's output channel: either a raw WS send or session notify. */
export type SendFn = (address: string, message: ServerMessage) => void;

export interface MaxWaitCallbackDeps {
  getPlayer(address: string): Promise<{ tierId: number; gameType: GameType | undefined } | null>;
  removePlayer(address: string): Promise<unknown>;
  config: { botEnabled: boolean };
}

/** Builds the timer callback shared by every queue re-arm site. */
export function makeMaxWaitCallback(
  wsAddress: string,
  send: SendFn,
  deps: MaxWaitCallbackDeps,
): () => Promise<void> {
  return async () => {
    const info = await deps.getPlayer(wsAddress);
    if (!info) return; // already matched or left — no-op
    await deps.removePlayer(wsAddress);
    send(wsAddress, {
      type: 'queue:timeout',
      payload: { tier: info.tierId, gameType: info.gameType },
    });
    // H3 (bot-consent-settlement-fix): offer ONLY when the bot can pair —
    // an unconditional offer on a bot-disabled deployment (mainnet via
    // bot-network-gate, or bot disabled by recovery self-healing) created
    // a phantom offer: accept → re-queue → executeBotMatch no-op →
    // infinite silent loop. No bot = plain timeout, player re-searches.
    const botAvailable = deps.config.botEnabled && !isBotDisabledByRecovery();
    if (!botAvailable) return;
    // Constitution #8: OFFER, never inject. The accept handler
    // (bot-accepted.ts) re-adds the player for the offered tier/game and
    // runs executeBotMatch. A stale offer is replaced on the next timeout.
    send(wsAddress, offerBot(wsAddress, info.tierId, info.gameType));
  };
}
