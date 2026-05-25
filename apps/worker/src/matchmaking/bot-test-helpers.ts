/**
 * Shared test helpers for bot matchmaking spec files. Extracted from
 * the original 1141 LoC `bot.test.ts` during the >400 LoC split
 * (engram tech-debt cleanup, PR-B1).
 */

import type { GameType } from '@cryptoduels/shared/src/types/duel.js';
import { vi } from 'vitest';
import { BOT_DELAY } from '../__tests__/factories/constants.js';
import type { BotDeps } from './bot.js';
import { scheduleBotMatch } from './bot.js';

const BOT_DELAY_MS = BOT_DELAY;

/**
 * Simulate a full game cycle: player joins → bot matches → duel created.
 * Returns the match result addresses for verification.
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

  const createDuelMock = deps.duelCreator.createDuel as ReturnType<typeof vi.fn>;
  const lastCall = createDuelMock.mock.calls[createDuelMock.mock.calls.length - 1];

  if (!lastCall) return null;
  return { player1: lastCall[0], player2: lastCall[1] };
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
