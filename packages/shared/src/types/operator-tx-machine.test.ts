import { describe, it, expect } from 'vitest'
import {
  OperatorTxState,
  OperatorTxMachine,
  OPERATOR_TX_TRANSITIONS,
} from './operator-tx-machine.js'
import { InvalidTransitionError } from './duel-state-machine.js'

describe('OperatorTxMachine', () => {
  describe('valid transitions', () => {
    it('transitions PENDING_NONCE → SIGNED', () => {
      expect(() =>
        OperatorTxMachine.validate(
          OperatorTxState.PENDING_NONCE,
          OperatorTxState.SIGNED,
        ),
      ).not.toThrow()
    })

    it('transitions SIGNED → BROADCAST', () => {
      expect(() =>
        OperatorTxMachine.validate(
          OperatorTxState.SIGNED,
          OperatorTxState.BROADCAST,
        ),
      ).not.toThrow()
    })

    it('transitions BROADCAST → MINING', () => {
      expect(() =>
        OperatorTxMachine.validate(
          OperatorTxState.BROADCAST,
          OperatorTxState.MINING,
        ),
      ).not.toThrow()
    })

    it('transitions MINING → CONFIRMED (happy path)', () => {
      expect(() =>
        OperatorTxMachine.validate(
          OperatorTxState.MINING,
          OperatorTxState.CONFIRMED,
        ),
      ).not.toThrow()
    })

    it('transitions MINING → FAILED (revert or timeout)', () => {
      expect(() =>
        OperatorTxMachine.validate(
          OperatorTxState.MINING,
          OperatorTxState.FAILED,
        ),
      ).not.toThrow()
    })
  })

  describe('invalid transitions', () => {
    it('rejects PENDING_NONCE → CONFIRMED (skips states)', () => {
      expect(() =>
        OperatorTxMachine.validate(
          OperatorTxState.PENDING_NONCE,
          OperatorTxState.CONFIRMED,
        ),
      ).toThrow(InvalidTransitionError)
    })

    it('rejects PENDING_NONCE → MINING (skips SIGNED and BROADCAST)', () => {
      expect(() =>
        OperatorTxMachine.validate(
          OperatorTxState.PENDING_NONCE,
          OperatorTxState.MINING,
        ),
      ).toThrow(InvalidTransitionError)
    })

    it('rejects SIGNED → CONFIRMED (skips BROADCAST and MINING)', () => {
      expect(() =>
        OperatorTxMachine.validate(
          OperatorTxState.SIGNED,
          OperatorTxState.CONFIRMED,
        ),
      ).toThrow(InvalidTransitionError)
    })

    it('rejects CONFIRMED → any (terminal state)', () => {
      expect(() =>
        OperatorTxMachine.validate(
          OperatorTxState.CONFIRMED,
          OperatorTxState.PENDING_NONCE,
        ),
      ).toThrow(InvalidTransitionError)
    })

    it('rejects FAILED → any (terminal state)', () => {
      expect(() =>
        OperatorTxMachine.validate(
          OperatorTxState.FAILED,
          OperatorTxState.MINING,
        ),
      ).toThrow(InvalidTransitionError)
    })

    it('rejects BROADCAST → CONFIRMED (skips MINING)', () => {
      expect(() =>
        OperatorTxMachine.validate(
          OperatorTxState.BROADCAST,
          OperatorTxState.CONFIRMED,
        ),
      ).toThrow(InvalidTransitionError)
    })
  })

  describe('allowed transitions from each state', () => {
    it('allows SIGNED from PENDING_NONCE', () => {
      expect(OperatorTxMachine.allowed(OperatorTxState.PENDING_NONCE)).toEqual([
        OperatorTxState.SIGNED,
      ])
    })

    it('allows BROADCAST from SIGNED', () => {
      expect(OperatorTxMachine.allowed(OperatorTxState.SIGNED)).toEqual([
        OperatorTxState.BROADCAST,
      ])
    })

    it('allows MINING from BROADCAST', () => {
      expect(OperatorTxMachine.allowed(OperatorTxState.BROADCAST)).toEqual([
        OperatorTxState.MINING,
      ])
    })

    it('allows CONFIRMED and FAILED from MINING', () => {
      expect(OperatorTxMachine.allowed(OperatorTxState.MINING)).toEqual([
        OperatorTxState.CONFIRMED,
        OperatorTxState.FAILED,
      ])
    })
  })

  describe('terminal states', () => {
    it('CONFIRMED is terminal', () => {
      expect(OperatorTxMachine.isTerminal(OperatorTxState.CONFIRMED)).toBe(true)
    })

    it('FAILED is terminal', () => {
      expect(OperatorTxMachine.isTerminal(OperatorTxState.FAILED)).toBe(true)
    })

    it('PENDING_NONCE is not terminal', () => {
      expect(OperatorTxMachine.isTerminal(OperatorTxState.PENDING_NONCE)).toBe(false)
    })

    it('SIGNED is not terminal', () => {
      expect(OperatorTxMachine.isTerminal(OperatorTxState.SIGNED)).toBe(false)
    })

    it('BROADCAST is not terminal', () => {
      expect(OperatorTxMachine.isTerminal(OperatorTxState.BROADCAST)).toBe(false)
    })

    it('MINING is not terminal', () => {
      expect(OperatorTxMachine.isTerminal(OperatorTxState.MINING)).toBe(false)
    })
  })

  describe('transition map structure', () => {
    it('has exactly 6 states', () => {
      expect(Object.keys(OPERATOR_TX_TRANSITIONS)).toHaveLength(6)
    })

    it('CONFIRMED has no outgoing transitions', () => {
      expect(OPERATOR_TX_TRANSITIONS[OperatorTxState.CONFIRMED]).toEqual([])
    })

    it('FAILED has no outgoing transitions', () => {
      expect(OPERATOR_TX_TRANSITIONS[OperatorTxState.FAILED]).toEqual([])
    })
  })
})
