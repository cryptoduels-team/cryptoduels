import { describe, it, expect } from 'vitest';
import { createVerificationReducer, type VerificationState, type VerificationAction } from './verification-reducer';

describe('createVerificationReducer', () => {
  it('starts in pending state', () => {
    const reducer = createVerificationReducer();
    const state = reducer(undefined, { type: 'RESET' });
    expect(state).toBe('pending');
  });

  it('transitions pending → optimistic on WS_RESULT', () => {
    const reducer = createVerificationReducer();
    const state = reducer('pending', { type: 'WS_RESULT' });
    expect(state).toBe('optimistic');
  });

  it('transitions optimistic → verified on CHAIN_VERIFIED', () => {
    const reducer = createVerificationReducer();
    const state = reducer('optimistic', { type: 'CHAIN_VERIFIED' });
    expect(state).toBe('verified');
  });

  it('transitions optimistic → mismatch on CHAIN_MISMATCH', () => {
    const reducer = createVerificationReducer();
    const state = reducer('optimistic', { type: 'CHAIN_MISMATCH' });
    expect(state).toBe('mismatch');
  });

  it('transitions any state → timeout on TIMEOUT', () => {
    const reducer = createVerificationReducer();
    expect(reducer('pending', { type: 'TIMEOUT' })).toBe('timeout');
    expect(reducer('optimistic', { type: 'TIMEOUT' })).toBe('timeout');
  });

  it('transitions any state → pending on RESET', () => {
    const reducer = createVerificationReducer();
    expect(reducer('verified', { type: 'RESET' })).toBe('pending');
    expect(reducer('mismatch', { type: 'RESET' })).toBe('pending');
    expect(reducer('timeout', { type: 'RESET' })).toBe('pending');
  });

  it('ignores WS_RESULT from non-pending states', () => {
    const reducer = createVerificationReducer();
    expect(reducer('optimistic', { type: 'WS_RESULT' })).toBe('optimistic');
    expect(reducer('verified', { type: 'WS_RESULT' })).toBe('verified');
  });

  it('ignores CHAIN_VERIFIED from pending state', () => {
    const reducer = createVerificationReducer();
    expect(reducer('pending', { type: 'CHAIN_VERIFIED' })).toBe('pending');
  });

  it('terminal states (mismatch, timeout) only respond to RESET', () => {
    const reducer = createVerificationReducer();
    const actions: VerificationAction[] = [
      { type: 'WS_RESULT' },
      { type: 'CHAIN_VERIFIED' },
      { type: 'CHAIN_MISMATCH' },
      { type: 'TIMEOUT' },
    ];
    for (const action of actions) {
      expect(reducer('mismatch', action)).toBe('mismatch');
      expect(reducer('timeout', action)).toBe('timeout');
    }
  });

  it('transitions verified → finalized on FINALIZE action', () => {
    const reducer = createVerificationReducer();
    expect(reducer('verified', { type: 'FINALIZE' })).toBe('finalized');
  });

  it('finalized state only responds to RESET', () => {
    const reducer = createVerificationReducer();
    expect(reducer('finalized', { type: 'WS_RESULT' })).toBe('finalized');
    expect(reducer('finalized', { type: 'CHAIN_VERIFIED' })).toBe('finalized');
    expect(reducer('finalized', { type: 'RESET' })).toBe('pending');
  });

  it('ignores FINALIZE from non-verified states', () => {
    const reducer = createVerificationReducer();
    expect(reducer('pending', { type: 'FINALIZE' })).toBe('pending');
    expect(reducer('optimistic', { type: 'FINALIZE' })).toBe('optimistic');
  });

  it('transitions verified → mismatch on late CHAIN_MISMATCH', () => {
    const reducer = createVerificationReducer();
    expect(reducer('verified', { type: 'CHAIN_MISMATCH' })).toBe('mismatch');
  });
});
