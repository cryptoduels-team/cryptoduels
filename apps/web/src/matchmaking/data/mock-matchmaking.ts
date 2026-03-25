import { assertMockMode } from '@/shared/lib/env';
import { MOCK_GAMES, MOCK_TIERS } from '@/lobby/data/mock-lobby';
import type { MockGame, MockTier } from '@/lobby/data/mock-lobby';

// @security Mock data must never execute in production.
assertMockMode('mock-matchmaking');

export const SEARCH_DURATION_MS = 5000;
export const COUNTDOWN_SECONDS = 3;
export const MOCK_QUEUE_COUNT = 23;

export { MOCK_OPPONENT_ADDRESS } from '@/duels/data/mock-duel';

export function getGameById(id: number): MockGame | undefined {
  return MOCK_GAMES.find((g) => g.id === id);
}

export function getTierById(id: number): MockTier | undefined {
  return MOCK_TIERS.find((t) => t.id === id);
}

export function formatElapsedTime(ms: number): string {
  const totalSeconds = Math.floor(ms / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}
