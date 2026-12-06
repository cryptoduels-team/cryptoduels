/**
 * Adapter HandlerDeps → BotMatchDeps (bot-dev-autoplay T1). The explicit,
 * typed version of the fields executeBotMatch and its saga
 * (buildBotSagaDeps) actually read — no `as never`, a renamed field breaks
 * type-check here instead of silently (S5a lesson of
 * bot-consent-settlement-fix R2 M3). onChainDuelCheck intentionally omitted:
 * HandlerDeps has no seam; the saga wires the production vault.inDuel read
 * via buildBotSagaDeps fallback.
 */
import type { BotMatchDeps } from '../../matchmaking/bot-queue-handler.js';
import type { HandlerDeps } from '../types.js';

export function toBotMatchDeps(deps: HandlerDeps): BotMatchDeps {
  return {
    matchmaking: deps.matchmaking,
    duelCreator: deps.duelCreator,
    sessions: deps.sessions,
    publicClient: deps.publicClient,
    config: deps.config,
    bus: deps.bus,
    onChainQueueEntry: deps.onChainQueueEntry,
    botWalletClient: deps.botWalletClient,
  };
}
