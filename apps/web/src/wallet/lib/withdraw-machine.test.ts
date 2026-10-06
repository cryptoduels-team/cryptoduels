import { describe, expect, it } from 'vitest';
import {
  allowedWithdrawTransitions,
  INITIAL_WITHDRAW_STATE,
  isTerminalWithdrawStep,
  withdrawTransition,
} from './withdraw-machine';

// ── Helpers ──────────────────────────────────────────────────────────────────

function start() {
  return withdrawTransition(INITIAL_WITHDRAW_STATE, { type: 'WITHDRAW' });
}

function txSubmitted() {
  return withdrawTransition(start(), {
    type: 'TX_SUBMITTED',
    txHash: '0x00000000000000000000000000000000000000000000000000000000deadbeef' as `0x${string}`,
  });
}

function txConfirmed() {
  return withdrawTransition(txSubmitted(), {
    type: 'TX_CONFIRMED',
    confirmedAmount: 5_000_000n,
  });
}

// ── Happy-path sequence ──────────────────────────────────────────────────────

describe('happy-path state sequence', () => {
  it('idle → withdrawing → confirming → done', () => {
    let s = INITIAL_WITHDRAW_STATE;
    expect(s.step).toBe('idle');

    s = withdrawTransition(s, { type: 'WITHDRAW' });
    expect(s.step).toBe('withdrawing');
    expect(s.error).toBeNull();

    s = withdrawTransition(s, {
      type: 'TX_SUBMITTED',
      txHash: '0xdeadbeef' as `0x${string}`,
    });
    expect(s.step).toBe('confirming');
    expect(s.txHash).toBe('0xdeadbeef' as `0x${string}`);

    s = withdrawTransition(s, {
      type: 'TX_CONFIRMED',
      confirmedAmount: 5_000_000n,
    });
    expect(s.step).toBe('done');
    expect(s.confirmedAmount).toBe(5_000_000n);
  });
});

// ── Invalid transitions leave state untouched ────────────────────────────────

describe('invalid transitions are no-ops', () => {
  it('TX_CONFIRMED from non-confirming is ignored', () => {
    const withdrawingState = start();
    const result = withdrawTransition(withdrawingState, {
      type: 'TX_CONFIRMED',
      confirmedAmount: 1n,
    });
    expect(result.step).toBe('withdrawing');
    expect(result).toBe(withdrawingState);
  });

  it('WITHDRAW from non-idle is ignored', () => {
    const confirmingState = txSubmitted();
    const result = withdrawTransition(confirmingState, { type: 'WITHDRAW' });
    expect(result.step).toBe('confirming');
    expect(result).toBe(confirmingState);
  });

  it('TX_SUBMITTED from non-withdrawing is ignored', () => {
    const doneState = txConfirmed();
    const result = withdrawTransition(doneState, {
      type: 'TX_SUBMITTED',
      txHash: '0x0' as `0x${string}`,
    });
    expect(result.step).toBe('done');
    expect(result).toBe(doneState);
  });
});

// ── Error is reachable from every non-terminal state ─────────────────────────

describe('ERROR is reachable from every non-terminal state', () => {
  const nonTerminalSteps: Array<(typeof INITIAL_WITHDRAW_STATE)['step']> = [
    'idle',
    'withdrawing',
    'confirming',
  ];

  it.each(nonTerminalSteps)('from step "%s" ERROR event transitions to error', (from) => {
    let s: typeof INITIAL_WITHDRAW_STATE;

    switch (from) {
      case 'confirming':
        s = txSubmitted();
        break;
      case 'withdrawing':
        s = start();
        break;
      default:
        s = INITIAL_WITHDRAW_STATE;
        break;
    }

    const errorResult = withdrawTransition(s, { type: 'ERROR', error: 'something broke' });
    expect(errorResult.step).toBe('error');
    expect(errorResult.error).toBe('something broke');
  });
});

// ── Reset ────────────────────────────────────────────────────────────────────

describe('RESET', () => {
  it('resets from done to initial state', () => {
    const doneState = txConfirmed();
    const result = withdrawTransition(doneState, { type: 'RESET' });
    expect(result).toEqual(INITIAL_WITHDRAW_STATE);
  });

  it('resets from error to initial state', () => {
    const errorState = withdrawTransition(start(), { type: 'ERROR', error: 'oops' });
    const result = withdrawTransition(errorState, { type: 'RESET' });
    expect(result).toEqual(INITIAL_WITHDRAW_STATE);
  });

  it('resets from mid-flow to initial state', () => {
    const withdrawingState = start();
    const result = withdrawTransition(withdrawingState, { type: 'RESET' });
    expect(result).toEqual(INITIAL_WITHDRAW_STATE);
  });
});

// ── Terminal states ──────────────────────────────────────────────────────────

describe('terminal states', () => {
  it('done is terminal', () => {
    expect(isTerminalWithdrawStep('done')).toBe(true);
    expect(allowedWithdrawTransitions('done')).toEqual([]);
  });

  it('error is terminal', () => {
    expect(isTerminalWithdrawStep('error')).toBe(true);
    expect(allowedWithdrawTransitions('error')).toEqual([]);
  });
});

// ── Field carry-over ─────────────────────────────────────────────────────────

describe('field carry-over', () => {
  it('txHash persists from confirming → done', () => {
    const txHash = '0xdeadbeef' as `0x${string}`;
    // Build state with short hash
    let s = INITIAL_WITHDRAW_STATE;
    s = withdrawTransition(s, { type: 'WITHDRAW' });
    s = withdrawTransition(s, { type: 'TX_SUBMITTED', txHash });
    s = withdrawTransition(s, { type: 'TX_CONFIRMED', confirmedAmount: 3_000_000n });
    expect(s.txHash).toBe(txHash);
    expect(s.confirmedAmount).toBe(3_000_000n);
  });

  it('full flow txHash carries from start to done', () => {
    const txHash =
      '0xaaaa111100002222333344445555666677778888999900001111222233334444' as `0x${string}`;
    const s = withdrawTransition(withdrawTransition(start(), { type: 'TX_SUBMITTED', txHash }), {
      type: 'TX_CONFIRMED',
      confirmedAmount: 7_000_000n,
    });
    expect(s.txHash).toBe(txHash);
  });
});
