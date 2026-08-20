import { describe, expect, it } from 'vitest';
import { OperatorTxMachine, OperatorTxState } from './operator-transaction-machine.js';

describe('OperatorTxMachine', () => {
  describe('validate — valid transitions', () => {
    it.each([
      [OperatorTxState.PENDING_NONCE, OperatorTxState.SIGNED],
      [OperatorTxState.SIGNED, OperatorTxState.BROADCAST],
      [OperatorTxState.BROADCAST, OperatorTxState.MINING],
      [OperatorTxState.MINING, OperatorTxState.CONFIRMED],
      [OperatorTxState.MINING, OperatorTxState.FAILED],
    ])('%s → %s is valid', (from, to) => {
      expect(() => OperatorTxMachine.validate(from, to)).not.toThrow();
    });
  });

  describe('validate — invalid transitions', () => {
    it.each([
      [OperatorTxState.PENDING_NONCE, OperatorTxState.BROADCAST],
      [OperatorTxState.PENDING_NONCE, OperatorTxState.MINING],
      [OperatorTxState.PENDING_NONCE, OperatorTxState.CONFIRMED],
      [OperatorTxState.PENDING_NONCE, OperatorTxState.FAILED],
      [OperatorTxState.SIGNED, OperatorTxState.MINING],
      [OperatorTxState.SIGNED, OperatorTxState.CONFIRMED],
      [OperatorTxState.SIGNED, OperatorTxState.FAILED],
      [OperatorTxState.BROADCAST, OperatorTxState.CONFIRMED],
      [OperatorTxState.BROADCAST, OperatorTxState.FAILED],
      [OperatorTxState.CONFIRMED, OperatorTxState.MINING],
      [OperatorTxState.FAILED, OperatorTxState.MINING],
      [OperatorTxState.CONFIRMED, OperatorTxState.CONFIRMED],
      [OperatorTxState.FAILED, OperatorTxState.FAILED],
    ])('%s → %s throws InvalidTransitionError', (from, to) => {
      expect(() => OperatorTxMachine.validate(from, to)).toThrow();
    });
  });

  describe('allowed', () => {
    it('PENDING_NONCE allows only SIGNED', () => {
      expect(OperatorTxMachine.allowed(OperatorTxState.PENDING_NONCE)).toEqual([
        OperatorTxState.SIGNED,
      ]);
    });

    it('MINING allows CONFIRMED and FAILED', () => {
      expect(OperatorTxMachine.allowed(OperatorTxState.MINING)).toEqual([
        OperatorTxState.CONFIRMED,
        OperatorTxState.FAILED,
      ]);
    });
  });

  describe('isTerminal', () => {
    it.each([
      [OperatorTxState.CONFIRMED, true],
      [OperatorTxState.FAILED, true],
      [OperatorTxState.PENDING_NONCE, false],
      [OperatorTxState.SIGNED, false],
      [OperatorTxState.BROADCAST, false],
      [OperatorTxState.MINING, false],
    ])('%s: isTerminal=%s', (state, expected) => {
      expect(OperatorTxMachine.isTerminal(state)).toBe(expected);
    });
  });

  describe('no orphan states', () => {
    it('every state except PENDING_NONCE has at least one predecessor', () => {
      const allStates = Object.values(OperatorTxState);
      const reachable = new Set<string>();

      for (const from of allStates) {
        for (const to of OperatorTxMachine.allowed(from)) {
          reachable.add(to);
        }
      }

      const expectedReachable = new Set(allStates);
      expectedReachable.delete(OperatorTxState.PENDING_NONCE);

      for (const state of expectedReachable) {
        expect(reachable.has(state)).toBe(true);
      }
    });
  });
});
