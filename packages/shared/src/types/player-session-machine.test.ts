import { describe, expect, it } from 'vitest'
import { InvalidTransitionError } from './duel-state-machine.js'
import {
  PLAYER_SESSION_TRANSITIONS,
  PlayerSessionMachine,
  PlayerSessionState,
} from './player-session-machine.js'

describe('PlayerSessionState', () => {
  it('has 6 states', () => {
    const states = Object.values(PlayerSessionState)
    expect(states).toHaveLength(6)
  })

  it('states are string literals', () => {
    expect(PlayerSessionState.ANONYMOUS).toBe('ANONYMOUS')
    expect(PlayerSessionState.IN_DUEL).toBe('IN_DUEL')
  })
})

describe('PlayerSessionMachine', () => {
  describe('valid transitions', () => {
    it.each([
      ['ANONYMOUS', 'AUTHED'],
      ['AUTHED', 'IN_LOBBY'],
      ['AUTHED', 'DISCONNECTED'],
      ['IN_LOBBY', 'IN_QUEUE'],
      ['IN_LOBBY', 'AUTHED'],
      ['IN_LOBBY', 'DISCONNECTED'],
      ['IN_QUEUE', 'IN_DUEL'],
      ['IN_QUEUE', 'IN_LOBBY'],
      ['IN_QUEUE', 'DISCONNECTED'],
      ['IN_DUEL', 'IN_LOBBY'],
      ['IN_DUEL', 'DISCONNECTED'],
      ['DISCONNECTED', 'ANONYMOUS'],
    ] as const)('%s -> %s is valid', (from, to) => {
      expect(() => PlayerSessionMachine.validate(from, to)).not.toThrow()
    })
  })

  describe('invalid transitions', () => {
    it.each([
      ['ANONYMOUS', 'IN_LOBBY'],
      ['ANONYMOUS', 'IN_DUEL'],
      ['AUTHED', 'IN_DUEL'],
      ['AUTHED', 'IN_QUEUE'],
      ['IN_QUEUE', 'AUTHED'],
      ['IN_DUEL', 'IN_QUEUE'],
      ['IN_DUEL', 'AUTHED'],
    ] as const)('%s -> %s throws InvalidTransitionError', (from, to) => {
      expect(() => PlayerSessionMachine.validate(from, to)).toThrow(InvalidTransitionError)
    })
  })

  describe('allowed', () => {
    it('ANONYMOUS allows only AUTHED', () => {
      expect(PlayerSessionMachine.allowed(PlayerSessionState.ANONYMOUS)).toEqual([
        PlayerSessionState.AUTHED,
      ])
    })

    it('IN_DUEL allows IN_LOBBY and DISCONNECTED', () => {
      expect(PlayerSessionMachine.allowed(PlayerSessionState.IN_DUEL)).toEqual([
        PlayerSessionState.IN_LOBBY,
        PlayerSessionState.DISCONNECTED,
      ])
    })
  })

  describe('isTerminal', () => {
    it('no state is terminal (all can transition)', () => {
      const states = Object.values(PlayerSessionState)
      for (const state of states) {
        expect(PlayerSessionMachine.isTerminal(state)).toBe(false)
      }
    })
  })

  describe('transition map completeness', () => {
    it('every state has an entry in transitions', () => {
      const states = Object.values(PlayerSessionState)
      for (const state of states) {
        expect(PLAYER_SESSION_TRANSITIONS[state]).toBeDefined()
      }
    })
  })
})
