import { assertMockMode } from '@/shared/lib/env';
import type { MockStats } from '@/lobby/data/lobby-types';

// @security Mock data must never execute in production.
assertMockMode('mock-lobby');

// Re-export structural data (types, tiers, games) so existing mock-internal imports work.
export {
  MOCK_GAMES,
  MOCK_TIERS,
} from '@/lobby/data/lobby-types';

export type {
  MockGame,
  MockTier,
  MockStats,
} from '@/lobby/data/lobby-types';

// Mock stats — genuinely fake data, guarded by assertMockMode above.
export const MOCK_STATS: MockStats = {
  wins: 12,
  losses: 8,
  earnings: '145.50',
  playersOnline: 47,
  avgWaitTime: '~12s',
};
