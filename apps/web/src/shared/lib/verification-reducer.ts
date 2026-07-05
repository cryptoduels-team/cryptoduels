/** Game result verification state machine reducer. */

export type VerificationState =
  | 'pending'
  | 'optimistic'
  | 'verified'
  | 'finalized'
  | 'mismatch'
  | 'timeout';

export type VerificationAction =
  | { type: 'WS_RESULT' }
  | { type: 'CHAIN_VERIFIED' }
  | { type: 'CHAIN_MISMATCH' }
  | { type: 'FINALIZE' }
  | { type: 'TIMEOUT' }
  | { type: 'RESET' };

export type VerificationReducer = (
  state: VerificationState | undefined,
  action: VerificationAction,
) => VerificationState;

const transitions: Record<VerificationState, Partial<Record<VerificationAction['type'], VerificationState>>> = {
  pending: { WS_RESULT: 'optimistic', TIMEOUT: 'timeout', RESET: 'pending' },
  optimistic: { CHAIN_VERIFIED: 'verified', CHAIN_MISMATCH: 'mismatch', TIMEOUT: 'timeout', RESET: 'pending' },
  verified: { FINALIZE: 'finalized', CHAIN_MISMATCH: 'mismatch', RESET: 'pending' },
  finalized: { RESET: 'pending' },
  mismatch: { RESET: 'pending' },
  timeout: { RESET: 'pending' },
};

export function createVerificationReducer(): VerificationReducer {
  return (state, action) => {
    const current = state ?? 'pending';
    const next = transitions[current]?.[action.type];
    return next ?? current;
  };
}
