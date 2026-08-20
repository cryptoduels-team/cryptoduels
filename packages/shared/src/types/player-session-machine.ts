import { makeStateMachine } from './duel-state-machine.js';

export const PlayerSessionState = {
  ANONYMOUS: 'ANONYMOUS',
  AUTHED: 'AUTHED',
  IN_QUEUE: 'IN_QUEUE',
  IN_DUEL: 'IN_DUEL',
  IDLE: 'IDLE',
  DISCONNECTED: 'DISCONNECTED',
} as const;

export type PlayerSessionState = (typeof PlayerSessionState)[keyof typeof PlayerSessionState];

export const PLAYER_SESSION_TRANSITIONS: Record<PlayerSessionState, PlayerSessionState[]> = {
  [PlayerSessionState.ANONYMOUS]: [PlayerSessionState.AUTHED],
  [PlayerSessionState.AUTHED]: [PlayerSessionState.IN_QUEUE, PlayerSessionState.DISCONNECTED],
  [PlayerSessionState.IN_QUEUE]: [
    PlayerSessionState.IN_DUEL,
    PlayerSessionState.AUTHED,
    PlayerSessionState.DISCONNECTED,
  ],
  [PlayerSessionState.IN_DUEL]: [PlayerSessionState.IDLE, PlayerSessionState.DISCONNECTED],
  [PlayerSessionState.IDLE]: [PlayerSessionState.IN_QUEUE, PlayerSessionState.DISCONNECTED],
  [PlayerSessionState.DISCONNECTED]: [PlayerSessionState.AUTHED],
};

export const PlayerSessionMachine = makeStateMachine<PlayerSessionState>(
  PLAYER_SESSION_TRANSITIONS,
);
