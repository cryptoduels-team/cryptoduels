import type { GameType } from '@cryptoduels/shared/types/duel';
import type { SagaDeps } from '../ws/saga/create-duel-saga.js';
import type { BotMatchDeps } from './bot-queue-handler.js';
import { queueKey } from './queue-keys.js';

/**
 * Build the SagaDeps shared by both bot matchmaking paths (fresh match and
 * already-in-queue recovery).
 *
 * After ADR-0036: no duelCreator, no receipt-check, no fencing token.
 * The worker only notifies both players to commit the duel themselves.
 */
export function buildBotSagaDeps(
  botDeps: BotMatchDeps,
  retryCounters: Map<string, number>,
  scheduleBotMatch: (tierId: number, gameType: GameType | undefined, deps: BotMatchDeps) => void,
): SagaDeps {
  return {
    matchmaking: botDeps.matchmaking,
    sessions: botDeps.sessions,
    bus: botDeps.bus,
    onChainDuelCheck: (
      botDeps as { onChainDuelCheck?: (address: `0x${string}`) => Promise<boolean> }
    ).onChainDuelCheck,
    onCompensationRequeue: (tid: number, gt: GameType | undefined) => {
      const rk = queueKey(tid, gt);
      retryCounters.set(rk, (retryCounters.get(rk) ?? 0) + 1);
      scheduleBotMatch(tid, gt, botDeps);
    },
  };
}
