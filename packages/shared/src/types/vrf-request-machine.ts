import { makeStateMachine } from './duel-state-machine.js'

export const VrfRequestState = {
  REQUESTED: 'REQUESTED',
  PENDING_CALLBACK: 'PENDING_CALLBACK',
  FULFILLED: 'FULFILLED',
  TIMED_OUT: 'TIMED_OUT',
} as const
export type VrfRequestState = (typeof VrfRequestState)[keyof typeof VrfRequestState]

export const VRF_REQUEST_TRANSITIONS: Record<VrfRequestState, VrfRequestState[]> = {
  [VrfRequestState.REQUESTED]: [VrfRequestState.PENDING_CALLBACK],
  [VrfRequestState.PENDING_CALLBACK]: [
    VrfRequestState.FULFILLED,
    VrfRequestState.TIMED_OUT,
  ],
  [VrfRequestState.FULFILLED]: [],
  [VrfRequestState.TIMED_OUT]: [],
}

export const VrfRequestMachine = makeStateMachine<VrfRequestState>(VRF_REQUEST_TRANSITIONS)

export const VRF_TIMEOUT_MS = 30_000
