/**
 * Duel state machine tests — transitions, guards, and errors.
 *
 * Legal transitions (from shared/types/duel.ts + worker override):
 *   PENDING (0)  → ACTIVE (1), CANCELLED (3)
 *   ACTIVE  (1)  → RESOLVED (2), CANCELLED (3)
 *   RESOLVED(2)  → (terminal)
 *   CANCELLED(3) → RESOLVED (2) [guard: forceResolve]
 *
 * Property test walks random valid sequences and verifies no undeclared state.
 */

import { DuelStatus } from '@cryptoduels/shared/types/duel';
import { describe, expect, it } from 'vitest';
import {
  canTransition,
  type DeclaredTransition,
  DUEL_TRANSITIONS,
  InvalidDuelTransitionError,
  transition,
} from './duel-state-machine.js';

// ── Transition table structure ───────────────────────────────────────────

describe('DUEL_TRANSITIONS structure', () => {
  it('declares entries for all on-chain DuelStatus values', () => {
    expect(Object.keys(DUEL_TRANSITIONS)).toEqual(['0', '1', '2', '3', '4']);
  });

  it('PENDING (0) has two declared transitions', () => {
    const p = DUEL_TRANSITIONS[0] as DeclaredTransition[];
    expect(p.length).toBe(2);
    expect(p.map((e) => e.to)).toContain(1);
    expect(p.map((e) => e.to)).toContain(3);
  });

  it('ACTIVE (1) has three declared transitions', () => {
    const a = DUEL_TRANSITIONS[1] as DeclaredTransition[];
    expect(a.length).toBe(3);
    expect(a.map((e) => e.to)).toContain(2);
    expect(a.map((e) => e.to)).toContain(3);
    expect(a.map((e) => e.to)).toContain(4);
  });

  it('RESOLVED (2) is terminal (empty array)', () => {
    const r = DUEL_TRANSITIONS[2];
    expect(r?.length).toBe(0);
  });

  it('EXPIRED (4) is terminal (empty array)', () => {
    const e = DUEL_TRANSITIONS[4];
    expect(e?.length).toBe(0);
  });

  it('CANCELLED (3) has one declared transition (RESOLVED with guard)', () => {
    const c = DUEL_TRANSITIONS[3] as DeclaredTransition[];
    expect(c.length).toBe(1);
    expect(c[0]!.to).toBe(2);
    expect(typeof c[0]!.guard).toBe('function');
  });

  it('no duplicate target within the same from-state', () => {
    for (const targets of Object.values(DUEL_TRANSITIONS)) {
      if (!targets) continue;
      const nums = (targets as DeclaredTransition[]).map((t) => t.to);
      const unique = new Set(nums);
      expect(unique.size).toBe(nums.length);
    }
  });
});

// ── canTransition — legal pairs ──────────────────────────────────────────

describe('canTransition — legal pairs', () => {
  it('PENDING → ACTIVE', () => {
    expect(canTransition(DuelStatus.PENDING, DuelStatus.ACTIVE)).toBe(true);
  });

  it('PENDING → CANCELLED', () => {
    expect(canTransition(DuelStatus.PENDING, DuelStatus.CANCELLED)).toBe(true);
  });

  it('ACTIVE → RESOLVED', () => {
    expect(canTransition(DuelStatus.ACTIVE, DuelStatus.RESOLVED)).toBe(true);
  });

  it('ACTIVE → CANCELLED', () => {
    expect(canTransition(DuelStatus.ACTIVE, DuelStatus.CANCELLED)).toBe(true);
  });

  it('ACTIVE → EXPIRED (ADR-0021)', () => {
    expect(canTransition(DuelStatus.ACTIVE, DuelStatus.EXPIRED)).toBe(true);
  });

  it('CANCELLED → RESOLVED without guard is false', () => {
    expect(canTransition(DuelStatus.CANCELLED, DuelStatus.RESOLVED)).toBe(false);
  });

  it('CANCELLED → RESOLVED with forceResolve is true', () => {
    expect(canTransition(DuelStatus.CANCELLED, DuelStatus.RESOLVED, { forceResolve: true })).toBe(
      true,
    );
  });

  it('RESOLVED → anything is false (terminal)', () => {
    expect(canTransition(DuelStatus.RESOLVED, DuelStatus.ACTIVE)).toBe(false);
    expect(canTransition(DuelStatus.RESOLVED, DuelStatus.RESOLVED)).toBe(false);
  });
});

// ── canTransition — illegal pairs ────────────────────────────────────────

describe('canTransition — illegal pairs', () => {
  it.each([
    [DuelStatus.ACTIVE, DuelStatus.PENDING],
    [DuelStatus.RESOLVED, DuelStatus.ACTIVE],
    [DuelStatus.CANCELLED, DuelStatus.PENDING],
    [DuelStatus.CANCELLED, DuelStatus.CANCELLED],
    [DuelStatus.ACTIVE, DuelStatus.ACTIVE],
    [DuelStatus.EXPIRED, DuelStatus.ACTIVE],
  ])('status %s → %s is false', (from, to) => {
    expect(canTransition(from, to)).toBe(false);
  });
});

// ── transition() — legal ────────────────────────────────────────────────

describe('transition() — legal transitions', () => {
  it('returns target status without throwing — PENDING → ACTIVE', () => {
    expect(transition(DuelStatus.PENDING, DuelStatus.ACTIVE, undefined, 'match_found')).toBe(
      DuelStatus.ACTIVE,
    );
  });

  it('returns target status without throwing — PENDING → CANCELLED', () => {
    expect(transition(DuelStatus.PENDING, DuelStatus.CANCELLED, undefined, 'timeout')).toBe(
      DuelStatus.CANCELLED,
    );
  });

  it('returns target status without throwing — ACTIVE → RESOLVED', () => {
    expect(transition(DuelStatus.ACTIVE, DuelStatus.RESOLVED, undefined, 'vrf_callback')).toBe(
      DuelStatus.RESOLVED,
    );
  });

  it('returns target status without throwing — ACTIVE → CANCELLED', () => {
    expect(transition(DuelStatus.ACTIVE, DuelStatus.CANCELLED, undefined, 'emergency_cancel')).toBe(
      DuelStatus.CANCELLED,
    );
  });

  it('returns target status without throwing — CANCELLED → RESOLVED with guard', () => {
    expect(
      transition(DuelStatus.CANCELLED, DuelStatus.RESOLVED, { forceResolve: true }, 'late_vrf'),
    ).toBe(DuelStatus.RESOLVED);
  });
});

// ── transition() — illegal throws ───────────────────────────────────────

describe('transition() — illegal throws InvalidDuelTransitionError', () => {
  it.each([
    [DuelStatus.ACTIVE, DuelStatus.PENDING],
    [DuelStatus.RESOLVED, DuelStatus.ACTIVE],
    [DuelStatus.RESOLVED, DuelStatus.CANCELLED],
    [DuelStatus.RESOLVED, DuelStatus.RESOLVED],
    [DuelStatus.CANCELLED, DuelStatus.ACTIVE],
    [DuelStatus.CANCELLED, DuelStatus.PENDING],
    [DuelStatus.PENDING, DuelStatus.RESOLVED],
    [DuelStatus.EXPIRED, DuelStatus.ACTIVE],
    [DuelStatus.EXPIRED, DuelStatus.CANCELLED],
  ])('throws InvalidDuelTransitionError', (from, to) => {
    expect(() => transition(from, to)).toThrow(InvalidDuelTransitionError);
  });

  it('error payload contains from/to/event', () => {
    try {
      transition(DuelStatus.ACTIVE, DuelStatus.PENDING, undefined, 'test_event');
      expect.fail('should have thrown');
    } catch (err) {
      expect(err).toBeInstanceOf(InvalidDuelTransitionError);
      const casted = err as InvalidDuelTransitionError;
      expect(casted.from).toBe(DuelStatus.ACTIVE);
      expect(casted.to).toBe(DuelStatus.PENDING);
      expect(casted.event).toBe('test_event');
    }
  });

  it('CANCELLED→RESOLVED without guard throws', () => {
    try {
      transition(DuelStatus.CANCELLED, DuelStatus.RESOLVED);
      expect.fail('should have thrown');
    } catch (err) {
      const casted = err as InvalidDuelTransitionError;
      expect(casted.from).toBe(DuelStatus.CANCELLED);
      expect(casted.to).toBe(DuelStatus.RESOLVED);
    }
  });

  it('CANCELLED→RESOLVED with guard does NOT throw', () => {
    expect(
      transition(DuelStatus.CANCELLED, DuelStatus.RESOLVED, { forceResolve: true }, 'late_vrf'),
    ).toBe(DuelStatus.RESOLVED);
  });
});

// ── Property test: random walk ───────────────────────────────────────────

describe('Property test — random valid sequences never land in undeclared state', () => {
  function nextStates(status: number): number[] {
    const entry = DUEL_TRANSITIONS[status] as DeclaredTransition[] | undefined;
    if (!entry) return [];
    return entry.map((e) => e.to);
  }

  function randomInt(max: number): number {
    return Math.floor(Math.random() * max);
  }

  it('100 random walks starting from PENDING never land in an invalid state', () => {
    for (let walk = 0; walk < 100; walk++) {
      let status: number = DuelStatus.PENDING;
      for (let step = 0; step < 5; step++) {
        const next = nextStates(status);
        if (next.length === 0) break; // terminal — walk ends
        status = next[randomInt(next.length)];
        // Sanity: the picked status must be a known enum value
        expect((Object.values(DuelStatus) as (string | number)[]).includes(status as number)).toBe(
          true,
        );
      }
    }
  });

  it('100 random walks starting from ACTIVE never land in an invalid state', () => {
    for (let walk = 0; walk < 100; walk++) {
      let status: number = DuelStatus.ACTIVE;
      for (let step = 0; step < 5; step++) {
        const next = nextStates(status);
        if (next.length === 0) break;
        status = next[randomInt(next.length)];
        expect((Object.values(DuelStatus) as (string | number)[]).includes(status as number)).toBe(
          true,
        );
      }
    }
  });

  it('all states are reachable from PENDING (BFS connectivity)', () => {
    const visited = new Set<number>();
    const queue: number[] = [DuelStatus.PENDING];
    visited.add(DuelStatus.PENDING);
    while (queue.length > 0) {
      const current = queue.shift()!;
      for (const next of nextStates(current)) {
        if (!visited.has(next)) {
          visited.add(next);
          queue.push(next);
        }
      }
    }
    for (const expected of [
      DuelStatus.PENDING,
      DuelStatus.ACTIVE,
      DuelStatus.RESOLVED,
      DuelStatus.CANCELLED,
      DuelStatus.EXPIRED,
    ]) {
      expect(visited.has(expected)).toBe(true);
    }
  });
});
