/**
 * Shared test helpers for bot matchmaking spec files. Extracted from
 * the original 1141 LoC `bot.test.ts` during the >400 LoC split
 * (engram tech-debt cleanup, PR-B1).
 *
 * After ADR-0036: the saga sends match:commit_required notifications
 * via sessions.notifyPlayer, not duelCreator.createDuel.
 */

import type { GameType } from '@cryptoduels/shared/types/duel';
import { vi } from 'vitest';
import { BOT_DELAY } from '../__tests__/factories/constants.js';
import type { BotDeps } from './bot.js';
import { scheduleBotMatch } from './bot.js';

const BOT_DELAY_MS = BOT_DELAY;

/**
 * Count match:commit_required notifications sent by the saga.
 * One successful match = 2 notifications (one per player).
 */
export function commitCount(deps: BotDeps): number {
  const mock = deps.sessions.notifyPlayer as unknown as ReturnType<typeof vi.fn>;
  return mock.mock.calls.filter(
    (c) => (c[1] as { type?: string })?.type === 'match:commit_required',
  ).length;
}

/**
 * Simulate a full game cycle: player joins → bot matches → saga notifications fire.
 * Returns the match addresses from the two match:commit_required calls.
 */
export async function simulateFullGame(
  deps: BotDeps,
  playerAddress: `0x${string}`,
  tierId: number,
  gameType: GameType,
): Promise<{ player1: `0x${string}`; player2: `0x${string}` } | null> {
  const addResult = await deps.matchmaking.addPlayer(playerAddress, tierId, gameType);
  if (!addResult.success) return null;

  scheduleBotMatch(tierId, gameType, deps);
  await vi.advanceTimersByTimeAsync(BOT_DELAY_MS + 100);

  const notifyCalls = vi.mocked(deps.sessions.notifyPlayer).mock.calls;
  const commitCalls = notifyCalls.filter(
    (c) => (c[1] as { type?: string })?.type === 'match:commit_required',
  );

  if (commitCalls.length < 2) return null;

  return {
    player1: commitCalls[0][0] as `0x${string}`,
    player2: commitCalls[1][0] as `0x${string}`,
  };
}

/**
 * Simulate duel resolution by clearing both players from inDuel state.
 */
export async function simulateDuelResolution(
  deps: BotDeps,
  player1: `0x${string}`,
  player2: `0x${string}`,
): Promise<void> {
  await deps.matchmaking.clearDuel(player1);
  await deps.matchmaking.clearDuel(player2);
}
