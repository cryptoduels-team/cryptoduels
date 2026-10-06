import { describe, expect, it } from 'vitest';
import {
  allowedDepositTransitions,
  depositTransition,
  INITIAL_DEPOSIT_STATE,
  isTerminalDepositStep,
} from './deposit-machine';

// ── Helpers ──────────────────────────────────────────────────────────────────

function start() {
  return depositTransition(INITIAL_DEPOSIT_STATE, { type: 'START' });
}

function needsApproval() {
  return depositTransition(start(), { type: 'NEEDS_APPROVAL' });
}

function approveSubmitted() {
  return depositTransition(needsApproval(), {
    type: 'APPROVE_SUBMITTED',
    approveTxHash: '0xaaaa000000000000000000000000000000000000000000000000000000000001',
  });
}

function depositing() {
  return depositTransition(approveSubmitted(), { type: 'DEPOSITING' });
}

function depositSubmitted() {
  return depositTransition(depositing(), {
    type: 'DEPOSIT_SUBMITTED',
    depositTxHash: '0xbbbb000000000000000000000000000000000000000000000000000000000002',
  });
}

function depositConfirmed() {
  return depositTransition(depositSubmitted(), {
    type: 'DEPOSIT_CONFIRMED',
    confirmedAmount: 5_000_000n,
  });
}

// ── Happy-path sequence ──────────────────────────────────────────────────────

describe('happy-path state sequence', () => {
  it('idle → checking → approving → approve-confirming → depositing → deposit-confirming → done', () => {
    let s = INITIAL_DEPOSIT_STATE;
    expect(s.step).toBe('idle');

    s = depositTransition(s, { type: 'START' });
    expect(s.step).toBe('checking');
    expect(s.error).toBeNull();

    s = depositTransition(s, { type: 'NEEDS_APPROVAL' });
    expect(s.step).toBe('approving');

    s = depositTransition(s, {
      type: 'APPROVE_SUBMITTED',
      approveTxHash: '0xaaaa' as `0x${string}`,
    });
    expect(s.step).toBe('approve-confirming');
    expect(s.approveTxHash).toBe('0xaaaa' as `0x${string}`);

    s = depositTransition(s, { type: 'DEPOSITING' });
    expect(s.step).toBe('depositing');

    s = depositTransition(s, {
      type: 'DEPOSIT_SUBMITTED',
      depositTxHash: '0xbbbb' as `0x${string}`,
    });
    expect(s.step).toBe('deposit-confirming');
    expect(s.depositTxHash).toBe('0xbbbb' as `0x${string}`);

    s = depositTransition(s, {
      type: 'DEPOSIT_CONFIRMED',
      confirmedAmount: 5_000_000n,
    });
    expect(s.step).toBe('done');
    expect(s.confirmedAmount).toBe(5_000_000n);
  });

  it('skip approve branch: idle → checking → depositing → deposit-confirming → done', () => {
    let s = INITIAL_DEPOSIT_STATE;

    s = depositTransition(s, { type: 'START' });
    expect(s.step).toBe('checking');

    // Skip approve → go directly to depositing
    s = depositTransition(s, { type: 'DEPOSITING' });
    expect(s.step).toBe('depositing');

    s = depositTransition(s, {
      type: 'DEPOSIT_SUBMITTED',
      depositTxHash: '0xcccc' as `0x${string}`,
    });
    expect(s.step).toBe('deposit-confirming');
    expect(s.depositTxHash).toBe('0xcccc' as `0x${string}`);

    s = depositTransition(s, {
      type: 'DEPOSIT_CONFIRMED',
      confirmedAmount: 3_000_000n,
    });
    expect(s.step).toBe('done');
    expect(s.confirmedAmount).toBe(3_000_000n);
  });
});

// ── Invalid transitions leave state untouched ────────────────────────────────

describe('invalid transitions are no-ops', () => {
  it('RESET from terminal states returns initial state (expected)', () => {
    const doneState = depositConfirmed();
    expect(isTerminalDepositStep('done')).toBe(true);
    const result = depositTransition(doneState, { type: 'RESET' });
    expect(result.step).toBe('idle');
  });

  it('START from non-idle states is ignored', () => {
    const checkingState = depositTransition(INITIAL_DEPOSIT_STATE, { type: 'START' });
    const result = depositTransition(checkingState, { type: 'START' });
    expect(result.step).toBe('checking');
    expect(result).toBe(checkingState);
  });

  it('DEPOSIT_CONFIRMED from non-deposit-confirming is ignored', () => {
    const checkingState = depositTransition(INITIAL_DEPOSIT_STATE, { type: 'START' });
    const result = depositTransition(checkingState, {
      type: 'DEPOSIT_CONFIRMED',
      confirmedAmount: 1n,
    });
    expect(result.step).toBe('checking');
    expect(result).toBe(checkingState);
  });

  it('DEPOSITING from non-checking/approving states is ignored', () => {
    const doneState = depositConfirmed();
    const result = depositTransition(doneState, { type: 'DEPOSITING' });
    expect(result.step).toBe('done');
    expect(result).toBe(doneState);
  });
});

// ── Error is reachable from every non-terminal state ─────────────────────────

describe('ERROR is reachable from every non-terminal state', () => {
  const nonTerminalSteps: Array<(typeof INITIAL_DEPOSIT_STATE)['step']> = [
    'idle',
    'checking',
    'approving',
    'approve-confirming',
    'depositing',
    'deposit-confirming',
  ];

  it.each(nonTerminalSteps)('from step "%s" ERROR event transitions to error', (from) => {
    let s: typeof INITIAL_DEPOSIT_STATE;

    switch (from) {
      case 'deposit-confirming':
        s = depositSubmitted();
        break;
      case 'depositing':
        s = depositing();
        break;
      case 'approve-confirming':
        s = approveSubmitted();
        break;
      case 'approving':
        s = needsApproval();
        break;
      case 'checking':
        s = start();
        break;
      default:
        s = INITIAL_DEPOSIT_STATE;
        break;
    }

    // ERROR event is valid from all non-terminal states
    const errorResult = depositTransition(s, { type: 'ERROR', error: 'something broke' });
    expect(errorResult.step).toBe('error');
    expect(errorResult.error).toBe('something broke');
  });
});

// ── Reset ────────────────────────────────────────────────────────────────────

describe('RESET', () => {
  it('resets from done to initial state', () => {
    const doneState = depositConfirmed();
    const result = depositTransition(doneState, { type: 'RESET' });
    expect(result).toEqual(INITIAL_DEPOSIT_STATE);
  });

  it('resets from error to initial state', () => {
    const errorState = depositTransition(start(), { type: 'ERROR', error: 'oops' });
    const result = depositTransition(errorState, { type: 'RESET' });
    expect(result).toEqual(INITIAL_DEPOSIT_STATE);
  });

  it('resets from mid-flow to initial state', () => {
    const approvingState = needsApproval();
    const result = depositTransition(approvingState, { type: 'RESET' });
    expect(result).toEqual(INITIAL_DEPOSIT_STATE);
  });
});

// ── Terminal states ──────────────────────────────────────────────────────────

describe('terminal states', () => {
  it('done is terminal', () => {
    expect(isTerminalDepositStep('done')).toBe(true);
    expect(allowedDepositTransitions('done')).toEqual([]);
  });

  it('error is terminal', () => {
    expect(isTerminalDepositStep('error')).toBe(true);
    expect(allowedDepositTransitions('error')).toEqual([]);
  });
});

// ── Field carry-over ─────────────────────────────────────────────────────────

describe('field carry-over', () => {
  it('approveTxHash persists from approve-confirming → depositing → deposit-confirming → done', () => {
    const s = depositConfirmed();
    expect(s.approveTxHash).toBe(
      '0xaaaa000000000000000000000000000000000000000000000000000000000001',
    );
    expect(s.depositTxHash).toBe(
      '0xbbbb000000000000000000000000000000000000000000000000000000000002',
    );
    expect(s.confirmedAmount).toBe(5_000_000n);
  });
});
