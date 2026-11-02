/**
 * Duel state machine — worker-side lifecycle transitions.
 *
 * Source of truth for on-chain DuelStatus is `@cryptoduels/shared/types/duel`
 * (PENDING=0, ACTIVE=1, RESOLVED=2, CANCELLED=3).  This module defines the
 * worker's view which adds a special override: a late on-chain resolution may
 * override a local cancellation (CANCELLED → RESOLVED).
 *
 * ## Decision: hand-written transition table
 *
 * XState was considered (the domain has four states with five transitions) but
 * discarded — adding a new dependency requires the repo's dependency-admission
 * flow (ADR + evaluate-dependency + docs/dependencies.md) which was not opened.
 * The hand-written `Record` table is small enough, fully type-safe, and
 * inlinable. XState v5 (stately.ai/docs) remains the reference if the machine
 * ever grows past ~8 states or needs complex guards/side effects.
 *
 * See `duel-state-machine.test.ts` for every legal / illegal transition pair.
 *
 * @module duels/duel-state-machine
 */

import type { DuelStatus } from '@cryptoduels/shared/types/duel';

// ── Public error ──────────────────────────────────────────────────────────

/** Thrown by `transition()` when the (from, to) pair is not declared. */
export class InvalidDuelTransitionError extends Error {
  constructor(
    readonly from: number,
    readonly to: number,
    readonly event?: string,
  ) {
    super(
      `Invalid duel transition: ${numToLabel(from)} (${from}) → ${numToLabel(to)} (${to})${event ? ` (event: ${event})` : ''}`,
    );
    this.name = 'InvalidDuelTransitionError';
  }
}

// ── Helpers ───────────────────────────────────────────────────────────────

const LABEL_MAP: Record<number, string> = {
  0: 'PENDING',
  1: 'ACTIVE',
  2: 'RESOLVED',
  3: 'CANCELLED',
  4: 'EXPIRED',
};

/** Map a numeric status to its human-readable label. */
function numToLabel(n: number): string {
  return LABEL_MAP[n] ?? `UNKNOWN(${n})`;
}

/**
 * Assert that a numeric value is a valid on-chain DuelStatus.
 * Used to satisfy TS6 strictness when passing `number` → `DuelStatus`.
 */
function asDuelStatus(n: number): DuelStatus {
  return n as DuelStatus;
}

// ── Transition table ─────────────────────────────────────────────────────

/**
 * Guard function signature.  Receives a lightweight context object
 * (caller-provided) and returns `true` to allow the transition.
 */
export type TransitionGuard = (ctx?: Record<string, unknown>) => boolean;

/** Single declared transition entry. */
export interface DeclaredTransition {
  /** Target status value (number from on-chain DuelStatus). */
  to: number;
  /** Optional guard — must return `true` for the transition to proceed. */
  guard?: TransitionGuard;
}

/**
 * Transition map: `from → allowed { to, guard? }` entries.
 *
 * Index is the on-chain `DuelStatus` numeric value (0-3).  Guards are provided
 * for transitions that have an extra business constraint (see CANCELLED).
 */
export const DUEL_TRANSITIONS: Record<number, ReadonlyArray<DeclaredTransition>> = {
  0: [
    { to: 1 }, // PENDING → ACTIVE
    { to: 3 }, // PENDING → CANCELLED
  ],
  1: [
    { to: 2 }, // ACTIVE → RESOLVED
    { to: 3 }, // ACTIVE → CANCELLED
    { to: 4 }, // ACTIVE → EXPIRED (ADR-0021 permissionless refund)
  ],
  2: [], // RESOLVED (terminal)
  3: [
    {
      to: 2, // CANCELLED → RESOLVED (late VRF callback override)
      guard: (ctx?: Record<string, unknown>) => {
        /**
         * Guard: allow CANCELLED → RESOLVED only when the context signals a
         * late on-chain resolution (VRF callback arriving after local timeout).
         *
         * The worker typically sees ACTIVE→RESOLVED via event processing;
         * when a late DuelResolved arrives after the local state was already
         * CANCELLED by the reaper, the on-chain truth prevails.
         *
         * Context key: `{ forceResolve: true }` — set by callers such as
         * `handleDuelResolved` (events/commands/resolved.ts) when the duel
         * was locally CANCELLED but on-chain it is now RESOLVED.
         */
        return ctx?.forceResolve === true;
      },
    },
  ],
  4: [], // EXPIRED (terminal — ADR-0021 permissionless refund)
};

// ── Public API ─────────────────────────────────────────────────────────────

/**
 * Check whether a transition is legal (declared in the table) and, if a
 * guard is present, whether the guard evaluates to `true`.
 *
 * Does NOT throw — returns `false` for illegal transitions or failed guards.
 */
export function canTransition(current: number, to: number, ctx?: Record<string, unknown>): boolean {
  const targets = DUEL_TRANSITIONS[current];
  if (!targets) return false;

  for (const entry of targets) {
    if (entry.to === to) {
      if (entry.guard && !entry.guard(ctx)) return false;
      return true;
    }
  }
  return false;
}

/**
 * Execute a state transition.  Throws `InvalidDuelTransitionError` on:
 * - undeclared (from, to) pair
 * - declared but guard returns `false`
 *
 * @param current — the current on-chain status value.
 * @param to — the target status value.
 * @param ctx — optional context forwarded to guards.
 * @returns the new status value (identical to `to` on success).
 */
export function transition(
  current: DuelStatus,
  to: DuelStatus,
  ctx?: Record<string, unknown>,
  event?: string,
): DuelStatus {
  if (canTransition(asDuelStatus(current), asDuelStatus(to), ctx)) return to;

  throw new InvalidDuelTransitionError(current, to, event);
}
