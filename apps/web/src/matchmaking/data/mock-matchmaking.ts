import { assertMockMode } from '@/shared/lib/env';

// @security Mock data must never execute in production.
assertMockMode('mock-matchmaking');

// Mock queue count — genuinely fake data, guarded by assertMockMode above.
export const MOCK_QUEUE_COUNT = 23;

export { MOCK_OPPONENT_ADDRESS } from '@/duels/data/mock-duel';
// Re-export so existing mock-internal consumers still work.
export {
  COUNTDOWN_SECONDS,
  formatElapsedTime,
  getTierById,
  SEARCH_DURATION_MS,
} from '@/matchmaking/data/matchmaking-data';
