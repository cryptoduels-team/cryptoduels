/**
 * Matchmaking constants and utilities shared between mock and real modes.
 *
 * Pure functions and config values — no mock data, no assertMockMode guard.
 */

import type { MockTier } from '@/lobby/data/lobby-types';
import { MOCK_TIERS } from '@/lobby/data/lobby-types';

export const SEARCH_DURATION_MS = 5000;
export const COUNTDOWN_SECONDS = 3;
// MOCK_QUEUE_COUNT lives in mock-matchmaking.ts (behind assertMockMode guard).

export function getTierById(id: number): MockTier | undefined {
  return MOCK_TIERS.find((t: MockTier) => t.id === id);
}

export function formatElapsedTime(ms: number): string {
  const totalSeconds = Math.floor(ms / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}
