/**
 * Shared max-wait timeout callback factory — R3 polish (enterprise-review
 * #1752), split into its own module to keep queue-timeout.ts and the three
 * call sites under the caps.
 *
 * The liveness contract (constitution #6) is identical at all three re-arm
 * sites — join (join-queue.ts), the (retired) consent accept path, and the
 * saga compensation re-queue (bot-saga-deps.ts onRequeuedTimeout): when the
 * max-wait fires, remove the player and tell them (`queue:timeout`).
 *
 * bot-dev-autoplay S2 (director 2026-12-05): PLAIN timeout — no bot offer.
 * The bot is a regular queue player that schedules itself on join
 * (scheduleBotMatch, 5s); the timeout is the exit when the bot cannot pair
 * (disabled, in-duel, insufficient balance, on-chain entry failure).
 */

import type { GameType } from '@cryptoduels/shared/types/duel';
import type { ServerMessage } from '@cryptoduels/shared/types/message';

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
  };
}
