import { describe, expect, it } from 'vitest';
import { VrfRequestMachine, VrfRequestState } from './vrf-request-machine.js';

describe('VrfRequestMachine', () => {
  describe('validate — valid transitions', () => {
    it.each([
      [VrfRequestState.REQUESTED, VrfRequestState.PENDING_CALLBACK],
      [VrfRequestState.PENDING_CALLBACK, VrfRequestState.FULFILLED],
      [VrfRequestState.PENDING_CALLBACK, VrfRequestState.TIMED_OUT],
    ])('%s → %s is valid', (from, to) => {
      expect(() => VrfRequestMachine.validate(from, to)).not.toThrow();
    });
  });

  describe('validate — invalid transitions', () => {
    it.each([
      [VrfRequestState.REQUESTED, VrfRequestState.FULFILLED],
      [VrfRequestState.REQUESTED, VrfRequestState.TIMED_OUT],
      [VrfRequestState.PENDING_CALLBACK, VrfRequestState.REQUESTED],
      [VrfRequestState.FULFILLED, VrfRequestState.PENDING_CALLBACK],
      [VrfRequestState.FULFILLED, VrfRequestState.REQUESTED],
      [VrfRequestState.TIMED_OUT, VrfRequestState.PENDING_CALLBACK],
      [VrfRequestState.FULFILLED, VrfRequestState.FULFILLED],
      [VrfRequestState.TIMED_OUT, VrfRequestState.TIMED_OUT],
    ])('%s → %s throws InvalidTransitionError', (from, to) => {
      expect(() => VrfRequestMachine.validate(from, to)).toThrow();
    });
  });

  describe('allowed', () => {
    it('REQUESTED allows only PENDING_CALLBACK', () => {
      expect(VrfRequestMachine.allowed(VrfRequestState.REQUESTED)).toEqual([
        VrfRequestState.PENDING_CALLBACK,
      ]);
    });

    it('PENDING_CALLBACK allows FULFILLED and TIMED_OUT', () => {
      expect(VrfRequestMachine.allowed(VrfRequestState.PENDING_CALLBACK)).toEqual([
        VrfRequestState.FULFILLED,
        VrfRequestState.TIMED_OUT,
      ]);
    });
  });

  describe('isTerminal', () => {
    it.each([
      [VrfRequestState.FULFILLED, true],
      [VrfRequestState.TIMED_OUT, true],
      [VrfRequestState.REQUESTED, false],
      [VrfRequestState.PENDING_CALLBACK, false],
    ])('%s: isTerminal=%s', (state, expected) => {
      expect(VrfRequestMachine.isTerminal(state)).toBe(expected);
    });
  });

  describe('no orphan states', () => {
    it('every state except REQUESTED has at least one predecessor', () => {
      const allStates = Object.values(VrfRequestState);
      const reachable = new Set<string>();

      for (const from of allStates) {
        for (const to of VrfRequestMachine.allowed(from)) {
          reachable.add(to);
        }
      }

      const expectedReachable = new Set(allStates);
      expectedReachable.delete(VrfRequestState.REQUESTED);

      for (const state of expectedReachable) {
        expect(reachable.has(state)).toBe(true);
      }
    });
  });
});
