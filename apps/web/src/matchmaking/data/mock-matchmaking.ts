import { assertMockMode } from '@/shared/lib/env';

// @security Mock data must never execute in production.
assertMockMode('mock-matchmaking');

// Mock queue count — genuinely fake data, guarded by assertMockMode above.
export const MOCK_QUEUE_COUNT = 23;

// Re-export so existing mock-internal consumers still work.
export {
  SEARCH_DURATION_MS,
  COUNTDOWN_SECONDS,
  getTierById,
  formatElapsedTime,
} from '@/matchmaking/data/matchmaking-data';

export { MOCK_OPPONENT_ADDRESS } from '@/duels/data/mock-duel';
