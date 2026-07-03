import { makeStateMachine } from './duel-state-machine.js'

export const PlayerSessionState = {
  ANONYMOUS: 'ANONYMOUS',
  AUTHED: 'AUTHED',
  IN_LOBBY: 'IN_LOBBY',
  IN_QUEUE: 'IN_QUEUE',
  IN_DUEL: 'IN_DUEL',
  DISCONNECTED: 'DISCONNECTED',
} as const
export type PlayerSessionState = (typeof PlayerSessionState)[keyof typeof PlayerSessionState]

export const PLAYER_SESSION_TRANSITIONS: Record<PlayerSessionState, PlayerSessionState[]> = {
  [PlayerSessionState.ANONYMOUS]: [PlayerSessionState.AUTHED],
  [PlayerSessionState.AUTHED]: [PlayerSessionState.IN_LOBBY, PlayerSessionState.DISCONNECTED],
  [PlayerSessionState.IN_LOBBY]: [
    PlayerSessionState.IN_QUEUE,
    PlayerSessionState.AUTHED,
    PlayerSessionState.DISCONNECTED,
  ],
  [PlayerSessionState.IN_QUEUE]: [
    PlayerSessionState.IN_DUEL,
    PlayerSessionState.IN_LOBBY,
    PlayerSessionState.DISCONNECTED,
  ],
  [PlayerSessionState.IN_DUEL]: [PlayerSessionState.IN_LOBBY, PlayerSessionState.DISCONNECTED],
  [PlayerSessionState.DISCONNECTED]: [PlayerSessionState.ANONYMOUS],
}

export const PlayerSessionMachine = makeStateMachine<PlayerSessionState>(
  PLAYER_SESSION_TRANSITIONS,
)
