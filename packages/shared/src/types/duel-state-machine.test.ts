import { describe, expect, it } from 'vitest';
import { DuelStatus } from './duel.js';
import { DuelStateMachine, InvalidTransitionError } from './duel-state-machine.js';

describe('InvalidTransitionError', () => {
  it('has from and to properties', () => {
    const error = new InvalidTransitionError(DuelStatus.ACTIVE, DuelStatus.PENDING);
    expect(error.from).toBe(DuelStatus.ACTIVE);
    expect(error.to).toBe(DuelStatus.PENDING);
  });

  it('has descriptive message', () => {
    const error = new InvalidTransitionError(DuelStatus.RESOLVED, DuelStatus.ACTIVE);
    expect(error.message).toBe('Invalid transition: 2 → 1');
  });

  it('is an instance of Error', () => {
    const error = new InvalidTransitionError(DuelStatus.PENDING, DuelStatus.ACTIVE);
    expect(error).toBeInstanceOf(Error);
  });
});

describe('DuelStateMachine', () => {
  describe('validate', () => {
    it.each([
      [DuelStatus.PENDING, DuelStatus.ACTIVE],
      [DuelStatus.PENDING, DuelStatus.CANCELLED],
      [DuelStatus.ACTIVE, DuelStatus.RESOLVED],
      [DuelStatus.ACTIVE, DuelStatus.CANCELLED],
    ])('%s → %s is valid', (from, to) => {
      expect(() => DuelStateMachine.validate(from, to)).not.toThrow();
    });

    it.each([
      [DuelStatus.PENDING, DuelStatus.RESOLVED],
      [DuelStatus.RESOLVED, DuelStatus.ACTIVE],
      [DuelStatus.RESOLVED, DuelStatus.PENDING],
      [DuelStatus.RESOLVED, DuelStatus.CANCELLED],
      [DuelStatus.CANCELLED, DuelStatus.ACTIVE],
      [DuelStatus.CANCELLED, DuelStatus.PENDING],
      [DuelStatus.CANCELLED, DuelStatus.RESOLVED],
      [DuelStatus.ACTIVE, DuelStatus.PENDING],
    ])('%s → %s throws InvalidTransitionError', (from, to) => {
      expect(() => DuelStateMachine.validate(from, to)).toThrow(InvalidTransitionError);
    });
  });

  describe('allowed', () => {
    it('PENDING allows ACTIVE and CANCELLED', () => {
      expect(DuelStateMachine.allowed(DuelStatus.PENDING)).toEqual([
        DuelStatus.ACTIVE,
        DuelStatus.CANCELLED,
      ]);
    });

    it('ACTIVE allows RESOLVED, CANCELLED and EXPIRED', () => {
      expect(DuelStateMachine.allowed(DuelStatus.ACTIVE)).toEqual([
        DuelStatus.RESOLVED,
        DuelStatus.CANCELLED,
        DuelStatus.EXPIRED,
      ]);
    });

    it('RESOLVED allows nothing (terminal)', () => {
      expect(DuelStateMachine.allowed(DuelStatus.RESOLVED)).toEqual([]);
    });

    it('CANCELLED allows nothing (terminal)', () => {
      expect(DuelStateMachine.allowed(DuelStatus.CANCELLED)).toEqual([]);
    });
  });

  describe('isTerminal', () => {
    it.each([
      [DuelStatus.RESOLVED, true],
      [DuelStatus.CANCELLED, true],
      [DuelStatus.PENDING, false],
      [DuelStatus.ACTIVE, false],
    ])('status %s: isTerminal=%s', (status, expected) => {
      expect(DuelStateMachine.isTerminal(status)).toBe(expected);
    });
  });
});
