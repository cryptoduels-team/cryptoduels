import { type Actor, createActor, setup } from 'xstate';

export const DuelLifecycleState = {
  IDLE: 'IDLE',
  MATCHED: 'MATCHED',
  DEPOSITED_BOTH: 'DEPOSITED_BOTH',
  ACTIVE: 'ACTIVE',
  VRF_PENDING: 'VRF_PENDING',
  RESOLVED: 'RESOLVED',
  CLAIMED: 'CLAIMED',
  CANCELLED: 'CANCELLED',
  REFUNDED: 'REFUNDED',
} as const;
export type DuelLifecycleState = (typeof DuelLifecycleState)[keyof typeof DuelLifecycleState];

type DuelEvent =
  | { type: 'MATCH_FOUND' }
  | { type: 'BOTH_DEPOSITED' }
  | { type: 'START_DUEL' }
  | { type: 'REQUEST_VRF' }
  | { type: 'VRF_FULFILLED' }
  | { type: 'CLAIM_PRIZE' }
  | { type: 'CANCEL' };

interface DuelContext {
  duelId: string | null;
  winner: string | null;
}

/**
 * XState v5 machine definition for the Duel lifecycle.
 *
 * Uses `setup()` to register types and `createMachine()` to define states.
 * This is the recommended XState v5 API for complex state machines in the
 * worker (Node.js) — `useReducer` does not apply outside React.
 *
 * States:
 *   IDLE → MATCHED → DEPOSITED_BOTH → ACTIVE → VRF_PENDING → RESOLVED → CLAIMED
 *                               ↘ CANCELLED              ↘ CANCELLED
 */
const duelMachine = setup({
  types: {} as {
    context: DuelContext;
    events: DuelEvent;
  },
}).createMachine({
  id: 'duel',
  initial: DuelLifecycleState.IDLE,
  context: { duelId: null, winner: null },
  states: {
    [DuelLifecycleState.IDLE]: {
      on: { MATCH_FOUND: DuelLifecycleState.MATCHED },
    },
    [DuelLifecycleState.MATCHED]: {
      on: {
        BOTH_DEPOSITED: DuelLifecycleState.DEPOSITED_BOTH,
        CANCEL: DuelLifecycleState.CANCELLED,
      },
    },
    [DuelLifecycleState.DEPOSITED_BOTH]: {
      on: {
        START_DUEL: DuelLifecycleState.ACTIVE,
        CANCEL: DuelLifecycleState.CANCELLED,
      },
    },
    [DuelLifecycleState.ACTIVE]: {
      on: {
        REQUEST_VRF: DuelLifecycleState.VRF_PENDING,
        CANCEL: DuelLifecycleState.CANCELLED,
      },
    },
    [DuelLifecycleState.VRF_PENDING]: {
      on: { VRF_FULFILLED: DuelLifecycleState.RESOLVED },
    },
    [DuelLifecycleState.RESOLVED]: {
      on: { CLAIM_PRIZE: DuelLifecycleState.CLAIMED },
    },
    [DuelLifecycleState.CLAIMED]: { type: 'final' },
    [DuelLifecycleState.CANCELLED]: { type: 'final' },
    [DuelLifecycleState.REFUNDED]: { type: 'final' },
  },
});

export function createDuelMachine() {
  return duelMachine;
}

export function createDuelActor(): Actor<typeof duelMachine> {
  return createActor(duelMachine);
}
