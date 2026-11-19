import type { GameType } from '@cryptoduels/shared/types/duel';
import { vaultAbi } from '../operator/abi.js';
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
    // S6: the saga's inDuel pre-flight. An injected check (test seam)
    // wins; production leaves it unset, so the real vault.inDuel read is
    // what the saga runs — before this wiring it was undefined in
    // production, and the saga notified match:commit_required to players
    // already committed in another duel.
    onChainDuelCheck:
      botDeps.onChainDuelCheck ??
      (async (address: `0x${string}`) => {
        const inDuel = await botDeps.publicClient.readContract({
          address: botDeps.config.vaultAddress as `0x${string}`,
          abi: vaultAbi,
          functionName: 'inDuel',
          args: [address],
        });
        return Boolean(inDuel);
      }),
    onCompensationRequeue: (tid: number, gt: GameType | undefined) => {
      const rk = queueKey(tid, gt);
      retryCounters.set(rk, (retryCounters.get(rk) ?? 0) + 1);
      scheduleBotMatch(tid, gt, botDeps);
    },
  };
}
