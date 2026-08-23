/**
 * Command: queue:bot_accepted — player accepts the bot match offer
 * (Property #8 of MATCHMAKING-CONSTITUTION).
 *
 * The consent module owns the pending-offer state. This handler runs the
 * accept path under the per-player mutex (when Redis-backed) to serialize
 * against concurrent matchmaking actions for the same address.
 */

import type { BotDeps } from '../../matchmaking/bot.js';
import { acceptBotMatch } from '../../matchmaking/bot-consent.js';
import { buildConsentDeps } from '../../matchmaking/bot-consent-wiring.js';
import type { HandlerDeps } from '../handlers.js';
import type { AuthenticatedWebSocket } from '../types.js';

export async function handleAcceptBot(
  ws: AuthenticatedWebSocket,
  deps: HandlerDeps,
): Promise<void> {
  if (!ws.address) return;
  const address = ws.address;

  const botDeps: BotDeps = {
    matchmaking: deps.matchmaking,
    duelCreator: deps.duelCreator,
    sessions: deps.sessions,
    publicClient: deps.publicClient,
    config: deps.config,
    bus: deps.bus,
    duelState: deps.duelState,
    deliveryManager: deps.deliveryManager,
    vaultAddress: deps.config.vaultAddress as `0x${string}`,
  };
  const consentDeps = buildConsentDeps(botDeps);

  const run = async (): Promise<void> => {
    await acceptBotMatch(address, consentDeps);
  };

  const mutex = deps.playerMutex;
  if (mutex) {
    const release = await mutex.acquire(address);
    if (!release) return;
    try {
      await run();
    } finally {
      await release();
    }
  } else {
    await run();
  }
}
