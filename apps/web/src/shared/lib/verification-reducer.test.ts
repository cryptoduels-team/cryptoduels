import { describe, it, expect } from 'vitest';
import {
  createVerificationReducer,
  isTerminalState,
  type VerificationState,
  type VerificationAction,
} from './verification-reducer';

describe('createVerificationReducer', () => {
  it('starts in pending state with timestamp', () => {
    const reducer = createVerificationReducer();
    const result = reducer(undefined, { type: 'RESET' });
    expect(result.state).toBe('pending');
    expect(result.createdAt).toBeTypeOf('number');
    expect(result.createdAt).toBeLessThanOrEqual(Date.now());
  });

  it('transitions pending → optimistic on WS_RESULT', () => {
    const reducer = createVerificationReducer();
    const result = reducer(
      { state: 'pending', createdAt: 0 },
      { type: 'WS_RESULT' },
    );
    expect(result.state).toBe('optimistic');
  });

  it('transitions optimistic → verified on CHAIN_VERIFIED', () => {
    const reducer = createVerificationReducer();
    const result = reducer(
      { state: 'optimistic', createdAt: 0 },
      { type: 'CHAIN_VERIFIED' },
    );
    expect(result.state).toBe('verified');
  });

  it('transitions optimistic → mismatch on CHAIN_MISMATCH', () => {
    const reducer = createVerificationReducer();
    const result = reducer(
      { state: 'optimistic', createdAt: 0 },
      { type: 'CHAIN_MISMATCH' },
    );
    expect(result.state).toBe('mismatch');
  });

  it('transitions any state → timeout on TIMEOUT', () => {
    const reducer = createVerificationReducer();
    const base = { state: 'pending' as VerificationState, createdAt: 0 };
    expect(reducer(base, { type: 'TIMEOUT' }).state).toBe('timeout');
    expect(
      reducer({ state: 'optimistic', createdAt: 0 }, { type: 'TIMEOUT' })
        .state,
    ).toBe('timeout');
  });

  it('transitions any state → pending on RESET', () => {
    const reducer = createVerificationReducer();
    expect(reducer({ state: 'verified', createdAt: 0 }, { type: 'RESET' })
      .state).toBe('pending');
    expect(reducer({ state: 'mismatch', createdAt: 0 }, { type: 'RESET' })
      .state).toBe('pending');
    expect(reducer({ state: 'timeout', createdAt: 0 }, { type: 'RESET' })
      .state).toBe('pending');
  });

  it('ignores WS_RESULT from non-pending states', () => {
    const reducer = createVerificationReducer();
    expect(
      reducer({ state: 'optimistic', createdAt: 0 }, { type: 'WS_RESULT' })
        .state,
    ).toBe('optimistic');
    expect(
      reducer({ state: 'verified', createdAt: 0 }, { type: 'WS_RESULT' })
        .state,
    ).toBe('verified');
  });

  it('ignores CHAIN_VERIFIED from pending state', () => {
    const reducer = createVerificationReducer();
    expect(
      reducer({ state: 'pending', createdAt: 0 }, { type: 'CHAIN_VERIFIED' })
        .state,
    ).toBe('pending');
  });

  it('terminal states only respond to RESET', () => {
    const reducer = createVerificationReducer();
    const actions: VerificationAction[] = [
      { type: 'WS_RESULT' },
      { type: 'CHAIN_VERIFIED' },
      { type: 'CHAIN_MISMATCH' },
      { type: 'TIMEOUT' },
    ];
    for (const action of actions) {
      expect(
        reducer({ state: 'mismatch', createdAt: 0 }, action).state,
      ).toBe('mismatch');
      expect(
        reducer({ state: 'timeout', createdAt: 0 }, action).state,
      ).toBe('timeout');
    }
  });

  it('transitions verified → finalized on FINALIZE action', () => {
    const reducer = createVerificationReducer();
    expect(
      reducer({ state: 'verified', createdAt: 0 }, { type: 'FINALIZE' })
        .state,
    ).toBe('finalized');
  });

  it('finalized state only responds to RESET', () => {
    const reducer = createVerificationReducer();
    expect(
      reducer({ state: 'finalized', createdAt: 0 }, { type: 'WS_RESULT' })
        .state,
    ).toBe('finalized');
    expect(
      reducer({ state: 'finalized', createdAt: 0 }, { type: 'RESET' })
        .state,
    ).toBe('pending');
  });

  it('ignores FINALIZE from non-verified states', () => {
    const reducer = createVerificationReducer();
    expect(
      reducer({ state: 'pending', createdAt: 0 }, { type: 'FINALIZE' })
        .state,
    ).toBe('pending');
    expect(
      reducer({ state: 'optimistic', createdAt: 0 }, { type: 'FINALIZE' })
        .state,
    ).toBe('optimistic');
  });

  it('transitions verified → mismatch on late CHAIN_MISMATCH', () => {
    const reducer = createVerificationReducer();
    expect(
      reducer({ state: 'verified', createdAt: 0 }, { type: 'CHAIN_MISMATCH' })
        .state,
    ).toBe('mismatch');
  });

  it('preserves createdAt across transitions', () => {
    const reducer = createVerificationReducer();
    const initialTime = 1_000_000;
    let result = reducer(
      { state: 'pending', createdAt: initialTime },
      { type: 'WS_RESULT' },
    );
    expect(result.createdAt).toBe(initialTime);
    result = reducer(result, { type: 'CHAIN_VERIFIED' });
    expect(result.createdAt).toBe(initialTime);
  });

  it('creates fresh createdAt on undefined state', () => {
    const reducer = createVerificationReducer();
    const result = reducer(
      undefined,
      { type: 'WS_RESULT' },
    );
    expect(result.createdAt).toBeLessThanOrEqual(Date.now());
  });
});

describe('createVerificationReducer with finalizeThreshold', () => {
  it('uses default threshold of 3', () => {
    const reducer = createVerificationReducer();
    const result = reducer(
      { state: 'verified', createdAt: 0 },
      { type: 'CHAIN_VERIFIED' },
    );
    expect(result.state).toBe('verified');
  });

  it('auto-finalizes when threshold is 0', () => {
    const reducer = createVerificationReducer({ finalizeThreshold: 0 });
    const result = reducer(
      { state: 'pending', createdAt: 0 },
      { type: 'WS_RESULT' },
    );
    expect(result.state).toBe('optimistic');
    const verified = reducer(result, { type: 'CHAIN_VERIFIED' });
    expect(verified.state).toBe('finalized');
  });
});

describe('isTerminalState', () => {
  it('returns true for mismatch', () => {
    expect(isTerminalState('mismatch')).toBe(true);
  });

  it('returns true for timeout', () => {
    expect(isTerminalState('timeout')).toBe(true);
  });

  it('returns true for finalized', () => {
    expect(isTerminalState('finalized')).toBe(true);
  });

  it('returns false for non-terminal states', () => {
    expect(isTerminalState('pending')).toBe(false);
    expect(isTerminalState('optimistic')).toBe(false);
    expect(isTerminalState('verified')).toBe(false);
  });
});
