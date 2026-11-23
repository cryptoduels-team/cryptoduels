import type { GameType } from '@cryptoduels/shared/types/duel';
import { vaultAbi } from '../operator/abi.js';
import type { SagaDeps } from '../ws/saga/create-duel-saga.js';
import type { BotMatchDeps } from './bot-queue-handler.js';
import { makeMaxWaitCallback } from './max-wait-callback.js';
import { restartQueueTimeout } from './queue-timeout.js';

/**
 * Build the SagaDeps shared by both bot matchmaking paths (fresh match and
 * already-in-queue recovery).
 *
 * After ADR-0036: no duelCreator, no receipt-check, no fencing token.
 * The worker only notifies both players to commit the duel themselves.
 *
 * H1 (bot-consent-settlement-fix): onRequeuedTimeout re-arms the liveness
 * timer for players the compensation re-queues — without it a re-queued
 * player waited with NO timer, NO re-offer, and only the (H2) silent sweep
 * as an exit. The timer mirrors the join path (join-queue.ts): fire the
 * max-wait handler, notify queue:timeout + the bot offer.
 */
export function buildBotSagaDeps(
  botDeps: BotMatchDeps,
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
      // S4c: retryCounters deleted — the counter never unlocked (the scheduler
      // is a no-op), so incrementing it armed the R2-1 livelock. Compensation
      // re-entry is the next queue:timeout fire; this hook only re-queues the
      // HUMAN via the saga (the bot is excluded by botAddress, H4).
      scheduleBotMatch(tid, gt, botDeps);
    },
    onRequeuedTimeout: async (player) => {
      // H1: a compensation re-queue must re-arm the liveness timer, or the
      // player waits forever (no timer, no re-offer, no exit). The callback
      // is the shared factory (R3 polish): remove → queue:timeout → gated
      // bot offer (constitution #8), same as the join and accept paths.
      restartQueueTimeout(
        player,
        makeMaxWaitCallback(
          player,
          (addr, message) => botDeps.sessions.notifyPlayer(addr as `0x${string}`, message),
          {
            getPlayer: (addr) => botDeps.matchmaking.getPlayerQueueInfo(addr as `0x${string}`),
            removePlayer: (addr) => botDeps.matchmaking.removePlayer(addr as `0x${string}`),
            config: botDeps.config,
          },
        ),
        botDeps.config.maxQueueWaitMs,
      );
    },
    // H4: compensation must never re-queue the bot (consent bypass).
    botAddress: botDeps.config.botAddress,
  };
}
