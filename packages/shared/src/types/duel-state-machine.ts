import type { DuelStatus } from './duel.js'

export class InvalidTransitionError extends Error {
  readonly from: DuelStatus
  readonly to: DuelStatus

  constructor(from: DuelStatus, to: DuelStatus) {
    super(`Invalid transition: ${from} → ${to}`)
    this.name = 'InvalidTransitionError'
    this.from = from
    this.to = to
  }
}

export const DUEL_TRANSITIONS: Record<DuelStatus, DuelStatus[]> = {
  0: [1, 3],       // PENDING → ACTIVE, CANCELLED
  1: [2, 3],       // ACTIVE → RESOLVED, CANCELLED
  2: [],           // RESOLVED (terminal)
  3: [],           // CANCELLED (terminal)
}

export function makeStateMachine<S extends string | number>(
  transitions: Record<S, S[]>,
) {
  return {
    validate(current: S, next: S): void {
      if (!transitions[current].includes(next)) {
        throw new InvalidTransitionError(
          current as unknown as DuelStatus,
          next as unknown as DuelStatus,
        )
      }
    },
    allowed(current: S): S[] {
      return [...transitions[current]]
    },
    isTerminal(state: S): boolean {
      return transitions[state].length === 0
    },
  }
}

export const DuelStateMachine = makeStateMachine<DuelStatus>(DUEL_TRANSITIONS)
