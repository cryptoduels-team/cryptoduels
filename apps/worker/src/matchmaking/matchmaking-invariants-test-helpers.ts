/**
 * Shared fast-check arbitraries for matchmaking invariant property tests.
 *
 * Extracted from matchmaking-invariants.property.test.ts to keep each
 * split file within 400 LoC. Import from this module — do NOT duplicate.
 */

import type { GameType } from '@cryptoduels/shared/src/types/duel.js';
import fc from 'fast-check';

export const arbAddr = fc
  .stringMatching(/^[0-9a-f]{40}$/)
  .map((hex) => `0x${hex}` as `0x${string}`);

export const arbGameType = fc.constantFrom(0, 1, 2, 3, 4) as fc.Arbitrary<GameType>;
export const arbTierId = fc.constantFrom(1, 2, 3);

export const arbUniqueAddrs = (min: number, max: number) =>
  fc.uniqueArray(arbAddr, {
    minLength: min,
    maxLength: max,
    selector: (a) => a.toLowerCase(),
  });
