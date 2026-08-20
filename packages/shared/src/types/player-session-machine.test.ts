import { describe, expect, it } from 'vitest';
import { PlayerSessionMachine, PlayerSessionState } from './player-session-machine.js';

describe('PlayerSessionMachine', () => {
  describe('validate — valid transitions', () => {
    it.each([
      [PlayerSessionState.ANONYMOUS, PlayerSessionState.AUTHED],
      [PlayerSessionState.AUTHED, PlayerSessionState.IN_QUEUE],
      [PlayerSessionState.AUTHED, PlayerSessionState.DISCONNECTED],
      [PlayerSessionState.IN_QUEUE, PlayerSessionState.IN_DUEL],
      [PlayerSessionState.IN_QUEUE, PlayerSessionState.AUTHED],
      [PlayerSessionState.IN_QUEUE, PlayerSessionState.DISCONNECTED],
      [PlayerSessionState.IN_DUEL, PlayerSessionState.IDLE],
      [PlayerSessionState.IN_DUEL, PlayerSessionState.DISCONNECTED],
      [PlayerSessionState.IDLE, PlayerSessionState.IN_QUEUE],
      [PlayerSessionState.IDLE, PlayerSessionState.DISCONNECTED],
      [PlayerSessionState.DISCONNECTED, PlayerSessionState.AUTHED],
    ])('%s → %s is valid', (from, to) => {
      expect(() => PlayerSessionMachine.validate(from, to)).not.toThrow();
    });
  });

  describe('validate — invalid transitions', () => {
    it.each([
      [PlayerSessionState.ANONYMOUS, PlayerSessionState.IN_QUEUE],
      [PlayerSessionState.ANONYMOUS, PlayerSessionState.IN_DUEL],
      [PlayerSessionState.ANONYMOUS, PlayerSessionState.IDLE],
      [PlayerSessionState.ANONYMOUS, PlayerSessionState.DISCONNECTED],
      [PlayerSessionState.AUTHED, PlayerSessionState.IN_DUEL],
      [PlayerSessionState.AUTHED, PlayerSessionState.IDLE],
      [PlayerSessionState.IN_QUEUE, PlayerSessionState.IDLE],
      [PlayerSessionState.IN_DUEL, PlayerSessionState.IN_QUEUE],
      [PlayerSessionState.IN_DUEL, PlayerSessionState.AUTHED],
      [PlayerSessionState.IDLE, PlayerSessionState.IN_DUEL],
      [PlayerSessionState.IDLE, PlayerSessionState.AUTHED],
      [PlayerSessionState.DISCONNECTED, PlayerSessionState.IN_QUEUE],
      [PlayerSessionState.DISCONNECTED, PlayerSessionState.IN_DUEL],
      [PlayerSessionState.DISCONNECTED, PlayerSessionState.IDLE],
      [PlayerSessionState.DISCONNECTED, PlayerSessionState.DISCONNECTED],
    ])('%s → %s throws InvalidTransitionError', (from, to) => {
      expect(() => PlayerSessionMachine.validate(from, to)).toThrow();
    });
  });

  describe('allowed', () => {
    it('ANONYMOUS allows only AUTHED', () => {
      expect(PlayerSessionMachine.allowed(PlayerSessionState.ANONYMOUS)).toEqual([
        PlayerSessionState.AUTHED,
      ]);
    });

    it('IN_DUEL allows IDLE and DISCONNECTED', () => {
      expect(PlayerSessionMachine.allowed(PlayerSessionState.IN_DUEL)).toEqual([
        PlayerSessionState.IDLE,
        PlayerSessionState.DISCONNECTED,
      ]);
    });

    it('DISCONNECTED allows only AUTHED', () => {
      expect(PlayerSessionMachine.allowed(PlayerSessionState.DISCONNECTED)).toEqual([
        PlayerSessionState.AUTHED,
      ]);
    });
  });

  describe('isTerminal', () => {
    it.each([
      [PlayerSessionState.IN_QUEUE, false],
      [PlayerSessionState.AUTHED, false],
      [PlayerSessionState.IN_DUEL, false],
      [PlayerSessionState.IDLE, false],
      [PlayerSessionState.ANONYMOUS, false],
      [PlayerSessionState.DISCONNECTED, false],
    ])('%s is not terminal', (state, _expected) => {
      expect(PlayerSessionMachine.isTerminal(state)).toBe(false);
    });
  });

  describe('no orphan states', () => {
    it('every state except ANONYMOUS has at least one predecessor', () => {
      const allStates = Object.values(PlayerSessionState);
      const reachable = new Set<string>();

      for (const from of allStates) {
        for (const to of PlayerSessionMachine.allowed(from)) {
          reachable.add(to);
        }
      }

      // ANONYMOUS is the initial state — no predecessor needed
      const expectedReachable = new Set(allStates);
      expectedReachable.delete(PlayerSessionState.ANONYMOUS);

      for (const state of expectedReachable) {
        expect(reachable.has(state)).toBe(true);
      }
    });
  });
});
