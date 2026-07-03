import { describe, expect, it } from 'vitest'
import { InvalidTransitionError } from './duel-state-machine.js'
import {
  VRF_REQUEST_TRANSITIONS,
  VRF_TIMEOUT_MS,
  VrfRequestMachine,
  VrfRequestState,
} from './vrf-request-machine.js'

describe('VrfRequestState', () => {
  it('has 4 states', () => {
    const states = Object.values(VrfRequestState)
    expect(states).toHaveLength(4)
  })

  it('states are string literals', () => {
    expect(VrfRequestState.REQUESTED).toBe('REQUESTED')
    expect(VrfRequestState.FULFILLED).toBe('FULFILLED')
  })
})

describe('VrfRequestMachine', () => {
  describe('valid transitions', () => {
    it.each([
      ['REQUESTED', 'PENDING_CALLBACK'],
      ['PENDING_CALLBACK', 'FULFILLED'],
      ['PENDING_CALLBACK', 'TIMED_OUT'],
    ] as const)('%s -> %s is valid', (from, to) => {
      expect(() => VrfRequestMachine.validate(from, to)).not.toThrow()
    })
  })

  describe('invalid transitions', () => {
    it.each([
      ['REQUESTED', 'FULFILLED'],
      ['REQUESTED', 'TIMED_OUT'],
      ['FULFILLED', 'REQUESTED'],
      ['FULFILLED', 'PENDING_CALLBACK'],
      ['TIMED_OUT', 'REQUESTED'],
      ['TIMED_OUT', 'PENDING_CALLBACK'],
      ['PENDING_CALLBACK', 'REQUESTED'],
    ] as const)('%s -> %s throws InvalidTransitionError', (from, to) => {
      expect(() => VrfRequestMachine.validate(from, to)).toThrow(InvalidTransitionError)
    })
  })

  describe('allowed', () => {
    it('REQUESTED allows only PENDING_CALLBACK', () => {
      expect(VrfRequestMachine.allowed(VrfRequestState.REQUESTED)).toEqual([
        VrfRequestState.PENDING_CALLBACK,
      ])
    })

    it('PENDING_CALLBACK allows FULFILLED and TIMED_OUT', () => {
      expect(VrfRequestMachine.allowed(VrfRequestState.PENDING_CALLBACK)).toEqual([
        VrfRequestState.FULFILLED,
        VrfRequestState.TIMED_OUT,
      ])
    })
  })

  describe('isTerminal', () => {
    it('FULFILLED is terminal', () => {
      expect(VrfRequestMachine.isTerminal(VrfRequestState.FULFILLED)).toBe(true)
    })

    it('TIMED_OUT is terminal', () => {
      expect(VrfRequestMachine.isTerminal(VrfRequestState.TIMED_OUT)).toBe(true)
    })

    it('REQUESTED is not terminal', () => {
      expect(VrfRequestMachine.isTerminal(VrfRequestState.REQUESTED)).toBe(false)
    })

    it('PENDING_CALLBACK is not terminal', () => {
      expect(VrfRequestMachine.isTerminal(VrfRequestState.PENDING_CALLBACK)).toBe(false)
    })
  })

  describe('VRF_TIMEOUT_MS', () => {
    it('is 30000ms (30s)', () => {
      expect(VRF_TIMEOUT_MS).toBe(30_000)
    })
  })

  describe('transition map completeness', () => {
    it('every state has an entry in transitions', () => {
      const states = Object.values(VrfRequestState)
      for (const state of states) {
        expect(VRF_REQUEST_TRANSITIONS[state]).toBeDefined()
      }
    })
  })
})
