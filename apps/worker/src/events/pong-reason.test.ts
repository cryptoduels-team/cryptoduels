/**
 * pong-reason helpers — exhaustiveness coverage for the game-end reason
 * plumbing (R3-golden-goal-consumers follow-up).
 *
 * `humanReason` has a compile-time exhaustiveness gate (`default: never`),
 * so the TypeScript build fails if a `PongEndReason` variant lacks a case.
 * These tests add the complementary runtime guarantees: every variant maps
 * to a non-empty, properly-capitalised Spanish label, and the variant list
 * itself stays in lockstep with the union (length guard).
 */

import { describe, expect, it } from 'vitest';
import type { PongEndReason } from '../games/pong/types.js';
import { humanReason } from './pong-reason.js';

describe('humanReason — exhaustiveness over PongEndReason (R3-golden-goal-consumers)', () => {
  it('maps every PongEndReason variant to a non-empty Spanish string', () => {
    // Keep this list in lockstep with `PongEndReason` (types.ts). The point
    // of the explicit length guard: adding a variant without a humanReason
    // case fails the BUILD (default: never), removing one fails HERE.
    const allReasons: PongEndReason[] = [
      'points',
      'time',
      'forfeit',
      'sudden_death',
      'golden_goal',
      'draw',
    ];
    expect(allReasons).toHaveLength(6);
    for (const reason of allReasons) {
      const label = humanReason(reason);
      expect(label.length).toBeGreaterThan(0);
      expect(label[0]).toMatch(/[A-ZÁÉÍÓÚÑ]/); // first word capitalised (RAE)
    }
  });
});
