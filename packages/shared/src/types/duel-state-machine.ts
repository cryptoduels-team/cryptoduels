import type { DuelStatus } from './duel.js';

export class InvalidTransitionError<S extends string | number = DuelStatus> extends Error {
  readonly from: S;
  readonly to: S;

  constructor(from: S, to: S) {
    super(`Invalid transition: ${from} → ${to}`);
    this.name = 'InvalidTransitionError';
    this.from = from;
    this.to = to;
  }
}

export const DUEL_TRANSITIONS: Record<DuelStatus, DuelStatus[]> = {
  0: [1, 3], // PENDING → ACTIVE, CANCELLED
  1: [2, 3, 4], // ACTIVE → RESOLVED, CANCELLED, EXPIRED
  2: [], // RESOLVED (terminal)
  3: [], // CANCELLED (terminal)
  4: [], // EXPIRED (terminal — ADR-0021 permissionless refund)
};

export function makeStateMachine<S extends string | number>(transitions: Record<S, S[]>) {
  return {
    validate(current: S, next: S): void {
      if (!transitions[current].includes(next)) {
        throw new InvalidTransitionError<S>(current, next);
      }
    },
    allowed(current: S): S[] {
      return [...transitions[current]];
    },
    isTerminal(state: S): boolean {
      return transitions[state].length === 0;
    },
  };
}

export const DuelStateMachine = makeStateMachine<DuelStatus>(DUEL_TRANSITIONS);
