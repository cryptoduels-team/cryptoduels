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

export interface VerificationStateWithTimestamp {
  state: VerificationState;
  createdAt: number;
}

export interface VerificationReducerOptions {
  /** Number of on-chain confirmations before transitioning to finalized (default: 3). */
  finalizeThreshold?: number;
}

export type VerificationReducer = (
  state: VerificationStateWithTimestamp | undefined,
  action: VerificationAction,
) => VerificationStateWithTimestamp;

const TRANSITIONS: Record<
  VerificationState,
  Partial<Record<VerificationAction['type'], VerificationState>>
> = {
  pending: { WS_RESULT: 'optimistic', TIMEOUT: 'timeout', RESET: 'pending' },
  optimistic: {
    CHAIN_VERIFIED: 'verified',
    CHAIN_MISMATCH: 'mismatch',
    TIMEOUT: 'timeout',
    RESET: 'pending',
  },
  verified: {
    FINALIZE: 'finalized',
    CHAIN_MISMATCH: 'mismatch',
    RESET: 'pending',
  },
  finalized: { RESET: 'pending' },
  mismatch: { RESET: 'pending' },
  timeout: { RESET: 'pending' },
};

const DEFAULT_OPTIONS: VerificationReducerOptions = {
  finalizeThreshold: 3,
};

export function createVerificationReducer(
  options?: VerificationReducerOptions,
): VerificationReducer {
  const resolved = { ...DEFAULT_OPTIONS, ...options };
  const { finalizeThreshold = 3 } = resolved;

  return (state, action) => {
    const current = state?.state ?? 'pending';
    const next = TRANSITIONS[current]?.[action.type];
    const newState = next ?? current;

    // Auto-finalize when reaching the threshold
    const finalState =
      newState === 'verified' && finalizeThreshold <= 0
        ? 'finalized'
        : newState;

    return {
      state: finalState,
      createdAt: state?.createdAt ?? Date.now(),
    };
  };
}

/** Check if a state is terminal (mismatch, timeout, finalized). */
export function isTerminalState(state: VerificationState): boolean {
  return state === 'mismatch' || state === 'timeout' || state === 'finalized';
}
