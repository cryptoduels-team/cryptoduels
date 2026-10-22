/**
 * Duel-intent feature module — player-signed duel creation.
 *
 * Exports the three hooks and the state machine.
 */

export { parseIntentError } from './errors';
export type { IntentEvent } from './machine';
export { BUSY_STEPS, type IntentStep, intentTransition } from './machine';
export { useCancelIntent } from './useCancelIntent';
export type { CreateDuelIntentState } from './useCreateDuelIntent';
export { useCreateDuelIntent } from './useCreateDuelIntent';
export type { JoinIntentState } from './useJoinIntent';
export { useJoinIntent } from './useJoinIntent';
export type { OpenIntentInfo } from './useOpenIntent';
export { useOpenIntent } from './useOpenIntent';
